import { DurableObject } from "cloudflare:workers";
import { flights } from "./adsb";
import type { Env } from "./env";
interface Snapshot {
  body: string;
  source: string;
  fetched: number;
}
export class FlightFeed extends DurableObject<Env> {
  private pending?: Promise<{
    snapshot: Snapshot | undefined;
    delayed: boolean;
  }>;
  private async refresh(): Promise<Snapshot> {
    const r = await flights(this.env, this.ctx.storage);
    const snapshot = {
      body: await r.text(),
      source: r.headers.get("X-Flight-Source")!,
      fetched: Date.now(),
    };
    await this.ctx.storage.put("snapshot", snapshot);
    return snapshot;
  }
  private async readSnapshot() {
    let snapshot = await this.ctx.storage.get<Snapshot>("snapshot");
    const ttl = snapshot?.source === "OpenSky" ? 60000 : 180000;
    let delayed = false;
    if (!snapshot || Date.now() - snapshot.fetched >= ttl) {
      try {
        if (((await this.ctx.storage.get<number>("retry")) ?? 0) > Date.now())
          throw Error("Retry pending");
        snapshot = await this.refresh().catch(async (e) => {
          console.warn(
            "Regional flight refresh failed",
            e instanceof Error ? e.name : "unknown",
          );
          await this.ctx.storage.put("retry", Date.now() + 30000);
          throw e;
        });
      } catch {
        delayed = true;
      }
    }
    return { snapshot, delayed };
  }

  async fetch() {
    // Share the storage read too. A slower caller must not refresh an old copy.
    this.pending ??= this.readSnapshot().finally(() => {
      this.pending = undefined;
    });
    const { snapshot, delayed } = await this.pending;
    const now = Date.now();
    const unavailable = () =>
      new Response("Flight providers unavailable", {
        status: 503,
        headers: { "Retry-After": "30", "Cache-Control": "no-store" },
      });
    if (!snapshot || now - snapshot.fetched > 600000) return unavailable();
    const tracks = JSON.parse(snapshot.body) as { time: number }[];
    const fresh = tracks.filter((t) => now / 1000 - t.time <= 600);
    // A valid empty feed is different from having no usable positions left.
    if (tracks.length && !fresh.length) return unavailable();
    return Response.json(fresh, {
      headers: {
        "X-Flight-Source": snapshot.source,
        "X-Flight-Snapshot": new Date(snapshot.fetched).toISOString(),
        "X-Flight-Delayed": String(delayed),
        "Access-Control-Expose-Headers":
          "X-Flight-Source,X-Flight-Snapshot,X-Flight-Delayed",
        "Cache-Control": "no-store",
      },
    });
  }
}
