import {
  fetchProviderJson,
  finiteNumber,
  record,
  safeText,
} from "../provider-http.ts";
import type { Env, ProviderDependencies, ProviderResult } from "../types.ts";

import { createSteamAppLookup, isPlayableSteamApp } from "./steam-store.ts";

const MAX_RECENT_APPS = 5;

export async function getSteam(
  env: Env,
  deps: ProviderDependencies,
  lookupApp = createSteamAppLookup(env.ACTIVITY_MONITOR_STATE, deps),
): Promise<ProviderResult<"steam">> {
  if (!env.STEAM_API_KEY || !env.STEAM_ID || !/^\d{17}$/.test(env.STEAM_ID))
    return { state: "unconfigured" };
  try {
    const call = async (path: string, idKey: string) => {
      const url = new URL(`https://api.steampowered.com/${path}`);
      url.searchParams.set("key", env.STEAM_API_KEY as string);
      url.searchParams.set(idKey, env.STEAM_ID as string);
      return record(record(await fetchProviderJson(url, {}, deps)).response);
    };
    const recentGames = async () => {
      const recent = await call(
        "IPlayerService/GetRecentlyPlayedGames/v1/",
        "steamid",
      );
      return Array.isArray(recent.games) ? recent.games.map(record) : [];
    };
    const summaries = await call(
      "ISteamUser/GetPlayerSummaries/v2/",
      "steamids",
    );
    if (!Array.isArray(summaries.players)) throw Error("Invalid Steam player");
    const player = summaries.players[0]
      ? record(summaries.players[0])
      : undefined;
    if (!player) return { state: "empty" };
    const appId = player.gameid;
    const currentName = safeText(player.gameextrainfo);
    let games: Awaited<ReturnType<typeof recentGames>>;
    if (typeof appId === "string" && /^\d{1,10}$/.test(appId) && currentName) {
      const [recent, app] = await Promise.allSettled([
        recentGames(),
        lookupApp(appId),
      ]);
      if (app.status === "fulfilled" && isPlayableSteamApp(app.value)) {
        const game =
          recent.status === "fulfilled"
            ? recent.value.find((item) => String(item.appid) === appId)
            : undefined;
        return {
          state: "available",
          data: {
            isPlaying: true,
            game: currentName,
            appId,
            totalPlaytimeMinutes: finiteNumber(game?.playtime_forever),
            coverUrl: app.value.coverUrl,
            externalUrl: `https://store.steampowered.com/app/${appId}/`,
          },
        };
      }
      if (recent.status === "rejected") return { state: "unavailable" };
      games = recent.value;
    } else {
      games = await recentGames();
    }

    const ranked = games
      .filter(
        (g) =>
          Number.isSafeInteger(g.appid) &&
          Number(g.appid) > 0 &&
          Number(g.appid) <= 9999999999 &&
          safeText(g.name),
      )
      .sort(
        (a, b) =>
          (finiteNumber(b.playtime_2weeks) ?? 0) -
            (finiteNumber(a.playtime_2weeks) ?? 0) ||
          Number(a.appid) - Number(b.appid),
      );
    const candidates = new Map<unknown, (typeof ranked)[number]>();
    for (const game of ranked) {
      if (!candidates.has(game.appid)) candidates.set(game.appid, game);
      if (candidates.size >= MAX_RECENT_APPS) break;
    }
    const checked = await Promise.all(
      Array.from(candidates.values(), async (game) => ({
        game,
        app: await lookupApp(String(game.appid)),
      })),
    );
    for (const { game, app } of checked) {
      if (!isPlayableSteamApp(app)) continue;
      const recentId = String(game.appid);
      return {
        state: "available",
        data: {
          isPlaying: false,
          game: safeText(game.name),
          appId: recentId,
          totalPlaytimeMinutes: finiteNumber(game.playtime_forever),
          coverUrl: app.coverUrl,
          externalUrl: `https://store.steampowered.com/app/${recentId}/`,
        },
      };
    }
    return { state: "empty" };
  } catch {
    return { state: "unavailable" };
  }
}
