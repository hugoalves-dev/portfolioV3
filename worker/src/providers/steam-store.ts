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

export function createSteamAppLookup(
  store: MonitorStateStore | undefined,
  deps: ProviderDependencies,
): SteamAppLookup {
  const lookups = new Map<string, Promise<SteamApp | undefined>>();

  async function lookup(appId: string): Promise<SteamApp | undefined> {
    const key = `steam-app:v1:${appId}`;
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

    let app: SteamApp | undefined;
    try {
      const url = new URL("https://store.steampowered.com/api/appdetails");
      url.searchParams.set("appids", appId);
      const payload = record(await fetchProviderJson(url, {}, deps));
      const entry = record(payload[appId]);
      if (entry.success !== true) return undefined;
      const details = record(entry.data);
      app = parseApp(details.type, details.header_image);
    } catch {
      return undefined;
    }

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
    if (!/^\d{1,10}$/.test(appId)) return Promise.resolve(undefined);
    const existing = lookups.get(appId);
    if (existing) return existing;
    const result = lookup(appId);
    lookups.set(appId, result);
    return result;
  };
}
