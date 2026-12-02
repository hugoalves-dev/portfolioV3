import { fetchProviderJson, record, safeHttpsUrl } from "../provider-http.ts";
import type { MonitorStateStore, ProviderDependencies } from "../types.ts";

interface SteamApp {
  type: string;
  coverUrl?: string;
}

export type SteamAppLookup = (appId: string) => Promise<SteamApp | undefined>;

const TTL_SECONDS = 24 * 60 * 60;
const COVER_HOSTS = [
  "shared.akamai.steamstatic.com",
  "cdn.akamai.steamstatic.com",
];
// Steam Store genre IDs, not localized names or user-generated tags.
const SOFTWARE_GENRES = new Set([
  "50",
  "51",
  "52",
  "53",
  "54",
  "55",
  "56",
  "57",
  "58",
  "59",
  "60",
]);
const GAME_GENRES = new Set([
  "1",
  "2",
  "3",
  "4",
  "9",
  "18",
  "23",
  "25",
  "28",
  "29",
]);

export function isPlayableSteamApp(app: SteamApp | undefined): app is SteamApp {
  return app?.type === "game" || app?.type === "dlc" || app?.type === "demo";
}

function parseApp(type: unknown, cover: unknown): SteamApp | undefined {
  if (typeof type !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(type))
    return undefined;
  const app: SteamApp = { type };
  if (isPlayableSteamApp(app)) app.coverUrl = safeHttpsUrl(cover, COVER_HOSTS);
  return app;
}

function genreIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const id = (entry as Record<string, unknown>).id;
    return typeof id === "string" || typeof id === "number" ? [String(id)] : [];
  });
}

function parentId(value: unknown): string | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const id = (value as Record<string, unknown>).appid;
  if (typeof id !== "string" && typeof id !== "number") return undefined;
  const normalized = String(id);
  return /^[1-9]\d{0,9}$/.test(normalized) ? normalized : undefined;
}

function classifyBase(details: Record<string, unknown>): SteamApp | undefined {
  const app = parseApp(details.type, details.header_image);
  if (!app || !isPlayableSteamApp(app)) return app;
  const genres = genreIds(details.genres);
  if (genres.some((id) => SOFTWARE_GENRES.has(id))) return { type: "software" };
  return genres.some((id) => GAME_GENRES.has(id)) ? app : undefined;
}

export function createSteamAppLookup(
  store: MonitorStateStore | undefined,
  deps: ProviderDependencies,
): SteamAppLookup {
  const lookups = new Map<string, Promise<SteamApp | undefined>>();
  const metadata = new Map<
    string,
    Promise<Record<string, unknown> | undefined>
  >();

  async function fetchDetails(
    appId: string,
  ): Promise<Record<string, unknown> | undefined> {
    try {
      const url = new URL("https://store.steampowered.com/api/appdetails");
      url.searchParams.set("appids", appId);
      const payload = record(await fetchProviderJson(url, {}, deps));
      const entry = record(payload[appId]);
      return entry.success === true ? record(entry.data) : undefined;
    } catch {
      return undefined;
    }
  }

  function detailsFor(appId: string) {
    const existing = metadata.get(appId);
    if (existing) return existing;
    const result = fetchDetails(appId);
    metadata.set(appId, result);
    return result;
  }

  async function classify(appId: string): Promise<SteamApp | undefined> {
    const details = await detailsFor(appId);
    if (!details) return undefined;
    const own = classifyBase(details);
    const app = parseApp(details.type, details.header_image);
    if (!app || !isPlayableSteamApp(app)) return app;
    if (own && !isPlayableSteamApp(own)) return own;

    if (app.type === "demo" || app.type === "dlc") {
      if (details.fullgame != null) {
        const parent = parentId(details.fullgame);
        if (!parent || parent === appId) return undefined;
        const parentDetails = await detailsFor(parent);
        if (!parentDetails) return undefined;
        // Inspect at most one parent; never follow another child or a cycle.
        const base = classifyBase(parentDetails);
        if (!base) return undefined;
        return base.type === "game" ? app : { type: "software" };
      }
    }
    // Without a verified parent, require positive game-genre evidence.
    return own;
  }

  async function lookup(appId: string): Promise<SteamApp | undefined> {
    const key = `steam-app:v2:${appId}`;
    if (store) {
      try {
        const raw = await store.get(key);
        if (raw) {
          const cached = record(JSON.parse(raw));
          if (
            typeof cached.expiresAt === "number" &&
            cached.expiresAt > deps.now()
          ) {
            const app = parseApp(cached.type, cached.coverUrl);
            if (app) return app;
          }
        }
      } catch {
        // Fetch from the Store when the cache cannot be read.
      }
    }

    const app = await classify(appId);
    if (app && store) {
      try {
        await store.put(
          key,
          JSON.stringify({
            ...app,
            expiresAt: deps.now() + TTL_SECONDS * 1000,
          }),
          { expirationTtl: TTL_SECONDS },
        );
      } catch {
        // The Store result is still valid if the cache write fails.
      }
    }
    return app;
  }

  return (appId) => {
    if (!/^[1-9]\d{0,9}$/.test(appId)) return Promise.resolve(undefined);
    const existing = lookups.get(appId);
    if (existing) return existing;
    const result = lookup(appId);
    lookups.set(appId, result);
    return result;
  };
}
