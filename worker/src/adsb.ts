import { fir, inFir, islands } from "../../shared/fiji.ts";
import { split, type Track } from "../../shared/geo.ts";
import type { Env } from "./env";
let auth: { token: string; expires: number } | undefined;
async function token(env: Env, signal: AbortSignal) {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) return;
  if (auth && auth.expires > Date.now()) return auth.token;
  const res = await fetch(
    "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token",
    {
      method: "POST",
      redirect: "manual",
      signal,
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: env.OPENSKY_CLIENT_ID || "",
        client_secret: env.OPENSKY_CLIENT_SECRET || "",
      }),
    },
  );
  if (!res.ok) throw Error("OpenSky authentication failed");
  const data = await res.json<{ access_token: string; expires_in: number }>();
  auth = {
    token: data.access_token,
    expires: Date.now() + (data.expires_in - 30) * 1000,
  };
  return auth.token;
}
export function normalize(rows: unknown[][], now: number) {
  const tracks = new Map<string, Track>();
  for (const row of rows) {
    const [id, label, , time, , lon, lat, baro] = row;
    if (
      typeof id !== "string" ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      time > now + 60 ||
      time < now - 600 ||
      typeof lat !== "number" ||
      typeof lon !== "number" ||
      !inFir(lon, lat)
    )
      continue;
    const height =
      typeof row[13] === "number"
        ? row[13]
        : typeof baro === "number"
          ? baro
          : 0;
    if ((tracks.get(id)?.time ?? 0) <= time)
      tracks.set(id, {
        id,
        label: String(label || id).trim(),
        lon,
        lat,
        height,
        time,
      });
  }
  return [...tracks.values()];
}
async function openSky(env: Env, signal: AbortSignal) {
  const bearer = await token(env, signal);
  const rows = await Promise.all(
    split(fir).map(async (b) => {
      const url = new URL("https://opensky-network.org/api/states/all");
      for (const [k, v] of Object.entries({
        lamin: b.south,
        lamax: b.north,
        lomin: b.west,
        lomax: b.east,
      }))
        url.searchParams.set(k, String(v));

      const res = await fetch(url, {
        redirect: "manual",
        headers: bearer ? { Authorization: "Bearer " + bearer } : {},
        signal,
      });
      if (!res.ok) throw Error("OpenSky HTTP " + res.status);
      const { states } = await res.json<{ states: unknown[][] | null }>();
      if (states !== null && !Array.isArray(states))
        throw Error("Invalid OpenSky snapshot");
      return states ?? [];
    }),
  );
  return normalize(rows.flat(), Date.now() / 1000);
}

interface Aircraft {
  hex: string;
  flight?: string;
  seen_pos?: number;
  lat?: number;
  lon?: number;
  alt_geom?: number;
  alt_baro?: number | "ground";
}

export interface Cooldown {
  get(key: string): Promise<number | undefined>;
  put(key: string, value: number): Promise<void>;
}
async function islandFlights(
  source: string,
  url: string,
  cooldown?: Cooldown,
  apiKey?: string,
) {
  const quota = apiKey ? source + ":app" : source;
  if (((await cooldown?.get(quota)) ?? 0) > Date.now())
    throw Error(source + " cooling down");
  const res = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: apiKey ? { "x-api-key": apiKey } : undefined,
  });
  if (res.status === 429) {
    const retry = res.headers.get("Retry-After");
    const seconds = retry === null ? NaN : Number(retry);
    const until = Number.isFinite(seconds)
      ? Date.now() + seconds * 1000
      : Date.parse(retry ?? "");
    await cooldown?.put(
      quota,
      Math.max(
        Date.now() + 60000,
        Number.isFinite(until) ? until : Date.now() + 900000,
      ),
    );
  }
  if (!res.ok) throw Error(source + " HTTP " + res.status);
  const data = await res.json<{ now: number; ac: Aircraft[] }>();
  const now = Date.now() / 1000;
  const stamp = data.now / 1000;
  if (
    !Number.isFinite(stamp) ||
    stamp < now - 600 ||
    stamp > now + 60 ||
    !Array.isArray(data.ac)
  ) {
    throw Error("Invalid or stale " + source + " snapshot");
  }
  const rows = data.ac
    .filter((a) => Number.isFinite(a.seen_pos) && a.seen_pos! >= 0)
    .map((a) => {
      const feet = typeof a.alt_geom === "number" ? a.alt_geom : a.alt_baro;
      return [
        a.hex,
        a.flight,
        null,
        stamp - a.seen_pos!,
        null,
        a.lon,
        a.lat,
        typeof feet === "number" ? feet * 0.3048 : 0,
      ];
    });
  return normalize(rows, now);
}

export async function flights(env: Env, cooldown?: Cooldown) {
  let tracks: Track[];
  let source = "OpenSky";
  if (
    env.AIRLABS_API_KEY &&
    Date.parse(env.AIRLABS_TRIAL_UNTIL ?? "") > Date.now()
  ) {
    const key = env.AIRLABS_API_KEY;
    try {
      const parts = await Promise.all(
        split(islands).map(async (b) => {
          const url = new URL("https://airlabs.co/api/v9/flights");
          url.searchParams.set("api_key", key);
          url.searchParams.set(
            "bbox",
            [b.south, b.west, b.north, b.east].join(","),
          );
          const res = await fetch(url, {
            signal: AbortSignal.timeout(7000),
            redirect: "manual",
          });
          if (!res.ok) {
            console.warn("AirLabs HTTP", res.status);
            throw Error("AirLabs unavailable");
          }
          if (!res.headers.get("content-type")?.includes("json")) {
            console.warn("AirLabs non-JSON response");
            throw Error("AirLabs response type");
          }
          const data = await res.json<{
            error?: { code?: string };
            response?: {
              hex?: string;
              flight_icao?: string;
              updated?: number;
              lng?: number;
              lat?: number;
              alt?: number;
            }[];
          }>();
          if (!Array.isArray(data.response)) {
            console.warn(
              "AirLabs provider error",
              String(data.error?.code ?? "schema")
                .replace(/[^a-z_]/gi, "")
                .slice(0, 40),
            );
            throw Error("Invalid AirLabs response");
          }
          return data.response
            .filter(
              (a) =>
                typeof a.updated === "number" &&
                a.updated <= Date.now() / 1000 + 60 &&
                typeof a.lng === "number" &&
                a.lng >= b.west &&
                a.lng <= b.east &&
                typeof a.lat === "number" &&
                a.lat >= b.south &&
                a.lat <= b.north,
            )
            .map((a) => [
              a.hex?.toLowerCase(),
              a.flight_icao,
              null,
              a.updated,
              null,
              a.lng,
              a.lat,
              a.alt,
            ]);
        }),
      );
      const observed = normalize(parts.flat(), Date.now() / 1000);
      if (observed.length)
        return Response.json(observed, {
          headers: {
            "X-Flight-Source": "AirLabs",
            "Cache-Control": "public,max-age=180",
          },
        });
    } catch (error) {
      console.warn(
        "AirLabs trial unavailable",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  try {
    tracks = await openSky(env, AbortSignal.timeout(4000));
  } catch (error) {
    console.warn(
      "OpenSky FIR request failed",
      error instanceof Error ? error.name : "Unknown failure",
    );
    try {
      tracks = await islandFlights(
        "adsb.lol",
        "https://api.adsb.lol/v2/point/-17.8/178/250",
        cooldown,
        env.ADSB_LOL_API_KEY,
      );
      source = "adsb.lol";
    } catch (error) {
      console.warn(
        "Fiji regional feed unavailable",
        error instanceof Error ? error.name : "unknown",
      );
      source = "adsb.fi";
      tracks = await islandFlights(
        source,
        "https://opendata.adsb.fi/api/v3/lat/-17.8/lon/178/dist/250",
        cooldown,
      );
    }
  }
  return Response.json(tracks, {
    headers: {
      "X-Flight-Source": source,
      "Access-Control-Expose-Headers": "X-Flight-Source",
      "Cache-Control":
        source === "OpenSky" ? "public,max-age=60" : "public,max-age=180",
    },
  });
}
