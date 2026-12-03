import assert from "node:assert/strict";
import { test } from "node:test";
import { collectActivity } from "../worker/src/activity.ts";
import { withSteamHistory } from "../worker/src/activity-history.ts";
import { getSimkl } from "../worker/src/providers/simkl.ts";
import { getSpotify } from "../worker/src/providers/spotify.ts";
import { getSteam } from "../worker/src/providers/steam.ts";
import { createSteamAppLookup } from "../worker/src/providers/steam-store.ts";
import { getCoding } from "../worker/src/providers/wakatime.ts";
import {
  refreshSpotifyToken,
  SpotifyTokenError,
  spotifyAgeStage,
} from "../worker/src/spotify-token.ts";
import type {
  MonitorStateStore,
  ProviderDependencies,
} from "../worker/src/types.ts";

const now = Date.parse("2026-10-07T12:00:00Z");
function deps(
  handler: (url: URL, init?: RequestInit) => unknown,
): ProviderDependencies {
  return {
    now: () => now,
    fetch: async (url, init) => {
      const result = handler(new URL(String(url)), init);
      return result instanceof Response ? result : Response.json(result);
    },
  };
}

function wakaEnv(token = "wakatime-access") {
  return {
    WAKATIME_CLIENT_ID: "wakatime-client",
    WAKATIME_CLIENT_SECRET: "wakatime-client-secret",
    WAKATIME_REFRESH_TOKEN: "wakatime-refresh",
    WAKATIME_TOKEN_STORE: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async () => Response.json({ access_token: token }),
      }),
    },
  };
}
test("coding is active only for a recent nonfuture heartbeat and hides project paths", async () => {
  for (const [age, status] of [
    [899, "active"],
    [900, "idle"],
    [901, "idle"],
    [-10, "idle"],
  ] as const) {
    const d = deps((url) =>
      url.pathname.endsWith("heartbeats")
        ? {
            data: [
              {
                time: now / 1000 - age,
                language: "TypeScript",
                editor: "VS Code",
                project: "private",
                entity: "/secret/file",
              },
            ],
          }
        : {
            data: [
              {
                grand_total: { total_seconds: 1800 },
                languages: [{ name: "TypeScript" }],
                editors: [{ name: "VS Code" }],
              },
            ],
          },
    );
    const result = await getCoding(wakaEnv(), d);
    assert.equal(result.data?.status, status);
    assert.equal(result.data?.durationMinutes, 30);
    assert.equal(result.data?.project, undefined);
    assert.ok(!JSON.stringify(result).includes("/secret"));
  }
});
test("coding uses a 15-minute window, prioritizes useful languages, and masks filenames", async () => {
  const result = await getCoding(
    wakaEnv(),
    deps((url) =>
      url.pathname.endsWith("heartbeats")
        ? {
            data: [
              {
                time: now / 1000 - 60,
                language: "Text",
                entity: "/home/private/notes.txt",
              },
              {
                time: now / 1000 - 120,
                language: "Java",
                entity: "/home/private/portfolio/src/PortfolioEditor.java",
              },
            ],
          }
        : { data: [] },
    ),
  );
  assert.equal(result.data?.status, "active");
  assert.equal(result.data?.language, "Java");
  assert.equal(result.data?.file, "***folioEditor.java");
  assert.ok(!JSON.stringify(result).includes("/home/private"));
  assert.ok(!JSON.stringify(result).includes("notes.txt"));
});
test("coding is idle after 15 minutes and does not expose a full filename", async () => {
  const result = await getCoding(
    wakaEnv(),
    deps((url) =>
      url.pathname.endsWith("heartbeats")
        ? {
            data: [
              {
                time: now / 1000 - 901,
                language: "C#",
                entity: "/home/private/PortfolioEditor.cs",
              },
            ],
          }
        : { data: [] },
    ),
  );
  assert.equal(result.data?.status, "idle");
  assert.equal(result.data?.file, "***rtfolioEditor.cs");
});
test("coding without a heartbeat does not invent current activity", async () => {
  const result = await getCoding(
    wakaEnv(),
    deps((url) =>
      url.pathname.endsWith("heartbeats")
        ? { data: [] }
        : { data: [{ grand_total: { total_seconds: 60 } }] },
    ),
  );
  assert.equal(result.data?.status, "idle");
  assert.equal(result.data?.observedAt, undefined);
});
test("WakaTime uses OAuth bearer tokens and explicit summary dates", async () => {
  const authorizations: Array<string | null> = [];
  let summaryUrl: URL | undefined;
  await getCoding(
    wakaEnv(),
    deps((url, init) => {
      authorizations.push(new Headers(init?.headers).get("Authorization"));
      if (url.pathname.endsWith("summaries")) summaryUrl = url;
      return { data: [] };
    }),
  );
  assert.deepEqual(authorizations, [
    "Bearer wakatime-access",
    "Bearer wakatime-access",
  ]);
  assert.equal(summaryUrl?.searchParams.get("start"), "2026-10-07");
  assert.equal(summaryUrl?.searchParams.get("end"), "2026-10-07");
  assert.equal(summaryUrl?.searchParams.has("range"), false);
});

test("WakaTime refreshes once and retries an unauthorized API read", async () => {
  const requestedForce: boolean[] = [];
  const heartbeatAuthorizations: string[] = [];
  let unauthorizedHeartbeat = true;
  const env = {
    ...wakaEnv(),
    WAKATIME_TOKEN_STORE: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (request: Request) => {
          const body = await request.json();
          const force = Boolean((body as { force?: boolean }).force);
          requestedForce.push(force);
          return Response.json({
            access_token: force ? "refreshed-access" : "expired-access",
          });
        },
      }),
    },
  };
  const result = await getCoding(
    env,
    deps((url, init) => {
      if (url.pathname.endsWith("heartbeats")) {
        const authorization =
          new Headers(init?.headers).get("Authorization") ?? "";
        heartbeatAuthorizations.push(authorization);
        if (
          unauthorizedHeartbeat &&
          authorization === "Bearer expired-access"
        ) {
          unauthorizedHeartbeat = false;
          return new Response("unauthorized", { status: 401 });
        }
        return { data: [] };
      }
      return { data: [{ grand_total: { total_seconds: 60 } }] };
    }),
  );
  assert.equal(result.state, "available");
  assert.deepEqual(heartbeatAuthorizations, [
    "Bearer expired-access",
    "Bearer refreshed-access",
  ]);
  assert.equal(requestedForce.filter(Boolean).length, 1);
});

test("WakaTime does not retry a rejected refreshed bearer token more than once", async () => {
  const heartbeatAuthorizations: string[] = [];
  const result = await getCoding(
    {
      ...wakaEnv(),
      WAKATIME_TOKEN_STORE: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async (request: Request) => {
            const body = await request.json();
            return Response.json({
              access_token: (body as { force?: boolean }).force
                ? "refreshed-access"
                : "expired-access",
            });
          },
        }),
      },
    },
    deps((url, init) => {
      if (url.pathname.endsWith("heartbeats")) {
        heartbeatAuthorizations.push(
          new Headers(init?.headers).get("Authorization") ?? "",
        );
        return new Response("private-token sentinel", { status: 403 });
      }
      return { data: [] };
    }),
  );
  assert.equal(result.state, "unavailable");
  assert.deepEqual(heartbeatAuthorizations, [
    "Bearer expired-access",
    "Bearer refreshed-access",
  ]);
  assert.ok(!JSON.stringify(result).includes("private-token sentinel"));
});
const track = {
  name: "Track",
  artists: [{ name: "Artist" }],
  album: { name: "Album", images: [{ url: "https://i.scdn.co/image/abc" }] },
  external_urls: { spotify: "https://open.spotify.com/track/abc" },
};
test("Spotify refresh stays server-side and the token is reused", async () => {
  let refreshes = 0;
  const env = {
    SPOTIFY_CLIENT_ID: "reuse",
    SPOTIFY_CLIENT_SECRET: "secret",
    SPOTIFY_REFRESH_TOKEN: "refresh",
  };
  const d = deps((url) => {
    if (url.hostname === "accounts.spotify.com") {
      refreshes++;
      return { access_token: "private-token", expires_in: 3600 };
    }
    return { is_playing: true, item: track };
  });
  const result = await getSpotify(env, d);
  await getSpotify(env, d);
  assert.equal(refreshes, 1);
  assert.equal(result.data?.isPlaying, true);
  assert.equal(result.data?.track, "Track");
  assert.ok(!JSON.stringify(result).includes("private-token"));
});
test("Spotify renews expired tokens and uses recently played after 204", async () => {
  let refreshes = 0;
  const env = {
    SPOTIFY_CLIENT_ID: "expiration",
    SPOTIFY_CLIENT_SECRET: "secret",
    SPOTIFY_REFRESH_TOKEN: "refresh",
  };
  const d = deps((url) => {
    if (url.hostname === "accounts.spotify.com") {
      refreshes++;
      return { access_token: "token", expires_in: 60 };
    }
    if (url.pathname.endsWith("currently-playing"))
      return new Response(null, { status: 204 });
    return { items: [{ track, played_at: "2026-10-07T11:00:00Z" }] };
  });
  assert.equal((await getSpotify(env, d)).data?.isPlaying, false);
  await getSpotify(env, { ...d, now: () => now + 61000 });
  assert.equal(refreshes, 2);
});
test("Spotify retries 401 only once and degrades on the second failure", async () => {
  let refreshes = 0;
  const result = await getSpotify(
    {
      SPOTIFY_CLIENT_ID: "unauthorized",
      SPOTIFY_CLIENT_SECRET: "s",
      SPOTIFY_REFRESH_TOKEN: "r",
    },
    deps((url) => {
      if (url.hostname === "accounts.spotify.com") {
        refreshes++;
        return { access_token: "token", expires_in: 3600 };
      }
      return new Response(null, { status: 401 });
    }),
  );
  assert.equal(refreshes, 2);
  assert.equal(result.state, "unavailable");
});
test("Spotify refresh classifies invalid credentials without exposing provider bodies", async () => {
  const env = {
    SPOTIFY_CLIENT_ID: "client-sentinel",
    SPOTIFY_CLIENT_SECRET: "secret-sentinel",
    SPOTIFY_REFRESH_TOKEN: "refresh-sentinel",
  };
  for (const [response, code, status] of [
    [
      Response.json({ error: "invalid_grant" }, { status: 400 }),
      "invalid_grant",
      400,
    ],
    [
      Response.json({ error: "invalid_client" }, { status: 401 }),
      "invalid_client",
      401,
    ],
    [
      Response.json({ error: "unauthorized" }, { status: 401 }),
      "unauthorized",
      401,
    ],
    [Response.json({ error: "slow_down" }, { status: 429 }), "slow_down", 429],
  ] as const) {
    await assert.rejects(
      refreshSpotifyToken(
        env,
        deps(() => response),
      ),
      (error: unknown) => {
        assert.ok(error instanceof SpotifyTokenError);
        assert.equal(error.code, code);
        assert.equal(error.status, status);
        assert.ok(!error.message.includes("sentinel"));
        return true;
      },
    );
  }
});
test("Spotify refresh treats server, timeout and malformed success as non-auth errors", async () => {
  const env = {
    SPOTIFY_CLIENT_ID: "server-error",
    SPOTIFY_CLIENT_SECRET: "secret",
    SPOTIFY_REFRESH_TOKEN: "refresh",
  };
  for (const response of [
    new Response("unavailable", { status: 503 }),
    Response.json({ expires_in: 3600 }),
  ]) {
    await assert.rejects(
      refreshSpotifyToken(
        env,
        deps(() => response),
      ),
      (error: unknown) => {
        assert.ok(error instanceof SpotifyTokenError);
        assert.notEqual(error.code, "invalid_grant");
        assert.notEqual(error.code, "invalid_client");
        return true;
      },
    );
  }
  const timeoutDeps: ProviderDependencies = {
    now: () => now,
    fetch: async (_input, init) => {
      assert.ok(init?.signal);
      throw new DOMException("Aborted", "AbortError");
    },
  };
  await assert.rejects(
    refreshSpotifyToken(env, timeoutDeps),
    (error: unknown) => {
      assert.ok(error instanceof SpotifyTokenError);
      assert.equal(error.code, undefined);
      return true;
    },
  );
});
test("Spotify authorization age uses inclusive 173 and 180 day boundaries", () => {
  const day = 86400000;
  const hour = 3600000;
  for (const [age, expected] of [
    [172 * day + 23 * hour, undefined],
    [173 * day, "warning"],
    [179 * day + 23 * hour, "warning"],
    [180 * day, "expired"],
  ] as const) {
    assert.equal(
      spotifyAgeStage(new Date(now - age).toISOString(), now),
      expected,
    );
  }
  assert.equal(spotifyAgeStage(undefined, now), undefined);
  assert.equal(spotifyAgeStage("not-a-date", now), undefined);
  assert.equal(
    spotifyAgeStage(new Date(now + day).toISOString(), now),
    undefined,
  );
});
test("Simkl checks activities and reads only the recent item delta", async () => {
  const result = await getSimkl(
    { SIMKL_CLIENT_ID: "client", SIMKL_ACCESS_TOKEN: "simkl-secret" },
    deps((url, init) => {
      if (url.pathname.endsWith("activities")) {
        assert.equal(init?.method, undefined);
        assert.equal(url.searchParams.get("client_id"), "client");
        assert.equal(url.searchParams.get("app-name"), "portfolio-v3");
        assert.equal(url.searchParams.get("app-version"), "3.0.0");
        assert.equal(
          new Headers(init?.headers).get("User-Agent"),
          "portfolio-v3/3.0.0",
        );
        return {
          all: "2026-10-07T11:30:00Z",
          anime: { watching: "2026-10-07T11:30:00Z" },
        };
      }
      assert.equal(url.pathname, "/sync/all-items/anime/watching");
      assert.equal(init?.method, undefined);
      assert.equal(
        url.searchParams.get("date_from"),
        new Date(now - 40 * 60000).toISOString(),
      );
      assert.equal(url.searchParams.get("client_id"), "client");
      assert.equal(url.searchParams.get("app-name"), "portfolio-v3");
      assert.equal(url.searchParams.get("app-version"), "3.0.0");
      assert.equal(
        new Headers(init?.headers).get("User-Agent"),
        "portfolio-v3/3.0.0",
      );
      return {
        anime: [
          {
            last_watched_at: "2026-10-07T11:30:00Z",
            last_watched: "E12",
            show: {
              title: "Anime",
              poster: "83/83975f751784587",
              ids: { simkl: 40398 },
            },
          },
        ],
      };
    }),
  );
  assert.equal(result.data?.title, "Anime");
  assert.equal(result.data?.episode, 12);
  assert.equal(result.data?.mediaType, "anime");
  assert.equal(result.data?.isActive, true);
  assert.ok(!JSON.stringify(result).includes("simkl-secret"));
});
test("Simkl refreshes a rejected AUTH V2 access token once and retries the request", async () => {
  let currentAccessToken = "expired-access-token";
  const oauthRequests: boolean[] = [];
  let rejectedRequestCount = 0;
  const env = {
    SIMKL_CLIENT_ID: "client",
    SIMKL_CLIENT_SECRET: "secret",
    SIMKL_REFRESH_TOKEN: "refresh-token",
    SIMKL_TOKEN_STORE: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (input: RequestInfo | URL) => {
          const request = input instanceof Request ? input : new Request(input);
          const body = (await request.json()) as { force?: boolean };
          oauthRequests.push(body.force === true);
          if (body.force) currentAccessToken = "rotated-access-token";
          return Response.json({ access_token: currentAccessToken });
        },
      }),
    },
  };
  const result = await getSimkl(env, {
    now: () => now,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/sync/activities");
      assert.equal(url.searchParams.get("client_id"), "client");
      if (url.pathname.endsWith("activities") && rejectedRequestCount++ === 0)
        return Response.json({ error: "invalid_token" }, { status: 401 });
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer rotated-access-token",
      );
      return Response.json({ all: "2026-10-07T11:59:00Z" });
    },
  });
  assert.equal(result.state, "empty");
  assert.deepEqual(oauthRequests, [false, true]);
  assert.equal(rejectedRequestCount, 2);
});
test("Simkl marks history idle after 40 minutes and does not cache active status", async () => {
  const env = { SIMKL_CLIENT_ID: "aging", SIMKL_ACCESS_TOKEN: "token" };
  const d = deps((url) =>
    url.pathname.endsWith("activities")
      ? {
          all: "2026-10-07T11:20:01Z",
          movies: { completed: "2026-10-07T11:20:01Z" },
        }
      : url.pathname === "/sync/all-items/movies/completed"
        ? {
            movies: [
              {
                last_watched_at: "2026-10-07T11:20:01Z",
                movie: { title: "Recent until now", ids: { simkl: 123 } },
              },
            ],
          }
        : {},
  );
  assert.equal((await getSimkl(env, d)).data?.isActive, true);
  assert.equal(
    (await getSimkl(env, { ...d, now: () => now + 2000 })).data?.isActive,
    false,
  );
  assert.equal(
    (await getSimkl(env, { ...d, now: () => now + 1000 })).data?.isActive,
    false,
  );
});
test("Simkl handles null history and malformed payload independently", async () => {
  assert.equal(
    (
      await getSimkl(
        { SIMKL_CLIENT_ID: "empty", SIMKL_ACCESS_TOKEN: "token" },
        deps((url) => (url.pathname.endsWith("activities") ? {} : null)),
      )
    ).state,
    "empty",
  );
  assert.equal(
    (
      await getSimkl(
        { SIMKL_CLIENT_ID: "invalid", SIMKL_ACCESS_TOKEN: "token" },
        deps(() => "wrong"),
      )
    ).state,
    "unavailable",
  );
});
test("Steam detects current game and recent fallback without exposing Steam ID", async () => {
  for (const current of [true, false]) {
    const result = await getSteam(
      { STEAM_API_KEY: "steam-secret", STEAM_ID: "76561198000000000" },
      deps((url) =>
        url.pathname.includes("GetPlayerSummaries")
          ? {
              response: {
                players: [
                  {
                    ...(current
                      ? { gameid: "570", gameextrainfo: "Dota 2" }
                      : {}),
                  },
                ],
              },
            }
          : url.hostname === "store.steampowered.com"
            ? steamDetails(url.searchParams.get("appids"), "game")
            : {
                response: {
                  games: [
                    {
                      appid: 730,
                      name: "Counter-Strike",
                      playtime_2weeks: 20,
                      img_icon_url: "abc",
                    },
                  ],
                },
              },
      ),
    );
    assert.equal(result.data?.isPlaying, current);
    assert.equal(result.data?.appId, current ? "570" : "730");
    assert.ok(!JSON.stringify(result).includes("76561198000000000"));
    assert.ok(!JSON.stringify(result).includes("steam-secret"));
  }
});
const steamEnv = {
  STEAM_API_KEY: "steam-secret",
  STEAM_ID: "76561198000000000",
};
const steamCover = "https://shared.akamai.steamstatic.com/header.jpg";

function steamDetails(id: string | null, type?: string) {
  assert.ok(id);
  return {
    [id]: {
      success: true,
      data: { type, header_image: steamCover, genres: [{ id: "1" }] },
    },
  };
}

test("Steam exposes games, DLCs and demos with Store covers", async () => {
  for (const type of ["game", "dlc", "demo"]) {
    for (const current of [true, false]) {
      const result = await getSteam(
        steamEnv,
        deps((url) => {
          if (url.pathname.includes("GetPlayerSummaries"))
            return {
              response: {
                players: [current ? { gameid: "10", gameextrainfo: type } : {}],
              },
            };
          if (url.hostname === "store.steampowered.com")
            return steamDetails(url.searchParams.get("appids"), type);
          return { response: { games: [{ appid: 10, name: type }] } };
        }),
      );
      assert.equal(result.state, "available");
      assert.equal(result.data?.appId, "10");
      assert.equal(result.data?.isPlaying, current);
      assert.equal(result.data?.coverUrl, steamCover);
    }
  }
});

test("Steam skips excluded activity and selects the highest-ranked eligible recent app", async () => {
  const result = await getSteam(
    steamEnv,
    deps((url) => {
      if (url.pathname.includes("GetPlayerSummaries"))
        return {
          response: { players: [{ gameid: "10", gameextrainfo: "Editor" }] },
        };
      if (url.hostname === "store.steampowered.com") {
        const id = url.searchParams.get("appids");
        const types: Record<string, string> = {
          "10": "software",
          "20": "tool",
          "30": "music",
          "40": "demo",
          "50": "dlc",
        };
        return steamDetails(id, types[id ?? ""]);
      }
      return {
        response: {
          games: [50, 30, 20, 10, 40].map((appid) => ({
            appid,
            name: `App ${appid}`,
            playtime_2weeks: appid < 40 ? 100 : 20,
          })),
        },
      };
    }),
  );
  assert.equal(result.data?.appId, "40");
  assert.equal(result.data?.isPlaying, false);
  assert.ok(!JSON.stringify(result).includes("Editor"));
});

test("Steam fails closed when metadata is unknown, missing or unavailable", async () => {
  for (const metadata of [
    steamDetails("10", "future-type"),
    steamDetails("10"),
    { "10": { success: false } },
    new Response(null, { status: 503 }),
  ]) {
    const result = await getSteam(
      steamEnv,
      deps((url) => {
        if (url.pathname.includes("GetPlayerSummaries"))
          return {
            response: { players: [{ gameid: "10", gameextrainfo: "Hidden" }] },
          };
        if (url.hostname === "store.steampowered.com") return metadata;
        return { response: { games: [{ appid: 10, name: "Hidden" }] } };
      }),
    );
    assert.deepEqual(result, { state: "empty" });
  }
});

test("Steam bounds Store requests for recent candidates", async () => {
  const checked: string[] = [];
  const result = await getSteam(
    steamEnv,
    deps((url) => {
      if (url.pathname.includes("GetPlayerSummaries"))
        return { response: { players: [{}] } };
      if (url.hostname === "store.steampowered.com") {
        const id = url.searchParams.get("appids");
        assert.ok(id);
        checked.push(id);
        return steamDetails(id, "software");
      }
      return {
        response: {
          games: Array.from({ length: 50 }, (_, i) => ({
            appid: i + 1,
            name: "Excluded",
          })),
        },
      };
    }),
  );
  assert.deepEqual(checked, ["1", "2", "3", "4", "5"]);
  assert.deepEqual(result, { state: "empty" });
});

test("Steam retries transient Store failures and reuses a successful classification and cover", async () => {
  const entries = new Map<string, string>();
  const store: MonitorStateStore = {
    get: async (key) => entries.get(key) ?? null,
    put: async (key, value) => {
      entries.set(key, value);
    },
    delete: async (key) => {
      entries.delete(key);
    },
  };
  let lookups = 0;
  const dependencies = deps((url) => {
    if (url.pathname.includes("GetPlayerSummaries"))
      return {
        response: { players: [{ gameid: "10", gameextrainfo: "Game" }] },
      };
    if (url.hostname === "store.steampowered.com")
      return ++lookups === 1
        ? new Response(null, { status: 429 })
        : steamDetails("10", "game");
    return { response: { games: [{ appid: 10, name: "Game" }] } };
  });
  const env = { ...steamEnv, ACTIVITY_MONITOR_STATE: store };
  assert.deepEqual(await getSteam(env, dependencies), { state: "empty" });
  assert.equal((await getSteam(env, dependencies)).data?.coverUrl, steamCover);
  assert.equal((await getSteam(env, dependencies)).data?.coverUrl, steamCover);
  assert.equal(lookups, 2);
  await getSteam(env, {
    ...dependencies,
    now: () => now + 24 * 60 * 60 * 1000,
  });
  assert.equal(lookups, 3);
});

test("Steam excludes Soundpad and Soundpad Demo from live and recent activity", async () => {
  const soundpad = {
    type: "game",
    genres: [{ id: "52" }, { id: "57" }],
  };
  for (const appId of ["629520", "632810"]) {
    for (const current of [true, false]) {
      const result = await getSteam(
        steamEnv,
        deps((url) => {
          if (url.pathname.includes("GetPlayerSummaries"))
            return {
              response: {
                players: [
                  current ? { gameid: appId, gameextrainfo: "Soundpad" } : {},
                ],
              },
            };
          if (url.hostname === "store.steampowered.com") {
            const id = url.searchParams.get("appids");
            if (id === "730") return steamDetails(id, "game");
            const data =
              id === "629520"
                ? soundpad
                : {
                    type: "demo",
                    fullgame: { appid: "629520" },
                  };
            return { [String(id)]: { success: true, data } };
          }
          return {
            response: {
              games: [
                {
                  appid: Number(appId),
                  name: "Soundpad",
                  playtime_2weeks: 100,
                },
                { appid: 730, name: "Counter-Strike", playtime_2weeks: 10 },
              ],
            },
          };
        }),
      );
      assert.equal(result.data?.appId, "730");
      assert.equal(result.data?.isPlaying, false);
      assert.ok(!JSON.stringify(result).includes("Soundpad"));
    }
  }
});

test("Steam validates child apps, fails closed, and bounds parent lookups", async () => {
  for (const type of ["demo", "dlc"]) {
    const scenarios = [
      {
        child: { type, fullgame: { appid: 20 } },
        parent: { type: "game", genres: [{ id: 1 }] },
        expected: type,
      },
      {
        child: {
          type,
          genres: [{ id: "1" }],
          fullgame: { appid: "20" },
        },
        parent: { type: "game", genres: [{ id: "57" }] },
        expected: "software",
      },
      {
        child: { type, fullgame: { appid: "20" } },
        parent: undefined,
        expected: undefined,
      },
      {
        child: { type, fullgame: { appid: "10" } },
        parent: undefined,
        expected: undefined,
      },
      {
        child: { type, fullgame: { appid: "20" } },
        parent: { type, fullgame: { appid: "10" } },
        expected: undefined,
      },
      {
        child: { type },
        parent: undefined,
        expected: undefined,
      },
    ];
    for (const { child, parent, expected } of scenarios) {
      let calls = 0;
      const lookup = createSteamAppLookup(
        undefined,
        deps((url) => {
          calls++;
          const id = url.searchParams.get("appids");
          const data = id === "10" ? child : parent;
          return { [String(id)]: { success: Boolean(data), data } };
        }),
      );
      assert.equal((await lookup("10"))?.type, expected);
      await lookup("10");
      assert.ok(calls <= 2);
    }
  }
});

test("Steam rejects software genres even on otherwise game-like apps", async () => {
  for (const id of [50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60]) {
    const lookup = createSteamAppLookup(
      undefined,
      deps(() => ({
        "10": {
          success: true,
          data: { type: "game", genres: [{ id: "23" }, { id }] },
        },
      })),
    );
    assert.equal((await lookup("10"))?.type, "software");
  }
});

test("Steam ignores old type-only cache and rejects saved Soundpad activity", async () => {
  const entries = new Map<string, string>([
    [
      "steam-app:v1:632810",
      JSON.stringify({ type: "demo", expiresAt: now + 60000 }),
    ],
    [
      "activity-history:steam:v2",
      JSON.stringify({
        savedAt: now,
        data: {
          appId: "632810",
          game: "Soundpad Demo",
          isPlaying: true,
          observedAt: new Date(now).toISOString(),
        },
      }),
    ],
  ]);
  const store: MonitorStateStore = {
    get: async (key) => entries.get(key) ?? null,
    put: async (key, value) => {
      entries.set(key, value);
    },
    delete: async (key) => {
      entries.delete(key);
    },
  };
  let calls = 0;
  const dependencies = deps((url) => {
    calls++;
    const id = url.searchParams.get("appids");
    const data =
      id === "632810"
        ? { type: "demo", fullgame: { appid: 629520 } }
        : { type: "game", genres: [{ id: "52" }, { id: "57" }] };
    return { [String(id)]: { success: true, data } };
  });
  const lookup = createSteamAppLookup(store, dependencies);
  assert.deepEqual(
    await withSteamHistory({ state: "empty" }, store, now, lookup),
    { state: "empty" },
  );
  assert.equal(calls, 2);
  assert.equal(
    (await createSteamAppLookup(store, dependencies)("632810"))?.type,
    "software",
  );
  assert.equal(calls, 2);
});

test("Steam private and empty profiles do not break the section", async () => {
  assert.equal(
    (
      await getSteam(
        { STEAM_API_KEY: "k", STEAM_ID: "76561198000000000" },
        deps((url) =>
          url.pathname.includes("GetPlayerSummaries")
            ? { response: { players: [] } }
            : { response: {} },
        ),
      )
    ).state,
    "empty",
  );
  assert.equal(
    (
      await getSteam(
        { STEAM_API_KEY: "k", STEAM_ID: "76561198000000000" },
        deps(() => new Response(null, { status: 429 })),
      )
    ).state,
    "unavailable",
  );
});
test("missing credentials skip calls and provider failures remain isolated", async () => {
  const result = await collectActivity(
    { STEAM_API_KEY: "steam-secret", STEAM_ID: "76561198000000000" },
    deps(() => {
      throw Error("private response");
    }),
  );
  assert.deepEqual(result.providerStates, {
    coding: "unconfigured",
    spotify: "unconfigured",
    simkl: "unconfigured",
    steam: "unavailable",
  });
  assert.ok(!JSON.stringify(result).includes("private response"));
  assert.equal(
    (
      await getSpotify(
        {},
        deps(() => {
          throw Error("must not call");
        }),
      )
    ).state,
    "unconfigured",
  );
});

test("coding remains active across UTC and account-local midnight", async () => {
  for (const [time, timezone, heartbeatDay] of [
    ["2026-10-07T00:01:00Z", "UTC", "2026-10-06"],
    ["2026-10-07T03:01:00Z", "America/Fortaleza", "2026-10-06"],
    ["2026-10-07T00:01:00Z", "America/Fortaleza", "2026-10-06"],
  ]) {
    const clock = Date.parse(time);
    const d = deps((url) =>
      url.pathname.endsWith("heartbeats")
        ? {
            timezone,
            data:
              url.searchParams.get("date") === heartbeatDay
                ? [{ time: clock / 1000 - 120, language: "TypeScript" }]
                : [],
          }
        : { data: [{ grand_total: { total_seconds: 60 } }] },
    );
    const result = await getCoding(wakaEnv(), { ...d, now: () => clock });
    assert.equal(result.data?.status, "active", `${timezone} at ${time}`);
    assert.equal(
      result.data?.observedAt,
      new Date(clock - 120000).toISOString(),
    );
  }
});
test("Simkl excludes old watch dates even when recent activity was reported", async () => {
  const result = await getSimkl(
    { SIMKL_CLIENT_ID: "old-rating", SIMKL_ACCESS_TOKEN: "token" },
    deps((url) =>
      url.pathname.endsWith("activities")
        ? {
            all: "2026-10-07T11:00:00Z",
            movies: { completed: "2026-10-07T11:00:00Z" },
          }
        : url.pathname === "/sync/all-items/movies/completed"
          ? {
              movies: [
                {
                  last_watched_at: "2020-01-01T00:00:00Z",
                  user_rated_at: "2026-10-07T11:00:00Z",
                  movie: { title: "Old movie", ids: { simkl: 123 } },
                },
              ],
            }
          : {},
    ),
  );
  assert.equal(result.state, "empty");
  assert.equal(result.data, undefined);
});
test("Simkl cached observations turn idle after leaving the 40-minute window", async () => {
  const watchedAt = new Date(now - 39 * 60000).toISOString();
  const d = deps((url) =>
    url.pathname.endsWith("activities")
      ? {
          all: watchedAt,
          movies: { completed: watchedAt },
        }
      : url.pathname === "/sync/all-items/movies/completed"
        ? {
            movies: [
              {
                last_watched_at: watchedAt,
                movie: { title: "Recent until now", ids: { simkl: 123 } },
              },
            ],
          }
        : {},
  );
  const env = { SIMKL_CLIENT_ID: "boundary", SIMKL_ACCESS_TOKEN: "token" };
  assert.equal((await getSimkl(env, d)).state, "available");
  assert.equal(
    (await getSimkl(env, { ...d, now: () => now + 2 * 60000 })).data?.isActive,
    false,
  );
});
