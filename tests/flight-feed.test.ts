import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Replace only the Cloudflare base class in this isolated Node test process.
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers")
      return {
        shortCircuit: true,
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}",
          ),
      };
    if (spec === "./adsb") return next("./adsb.ts", ctx);
    return next(spec, ctx);
  },
});
const { FlightFeed } = await import("../worker/src/flight-feed.ts");
hooks.deregister();

function fixture() {
  const data = new Map<string, unknown>();
  let reads = 0;
  const storage = {
    get: async (k: string) => {
      if (k === "snapshot") reads++;
      return data.get(k);
    },
    put: async (k: string, v: unknown) => {
      data.set(k, v);
    },
  };
  return { feed: new FlightFeed({ storage }, {}), data, reads: () => reads };
}

test("simultaneous clients share one snapshot read and one pair of region requests", async (t) => {
  const { feed, reads } = fixture();
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ states: null }),
  );
  const responses = await Promise.all(
    Array.from({ length: 12 }, () => feed.fetch()),
  );
  assert.equal(reads(), 1);
  assert.equal(fetch.mock.callCount(), 2);
  for (const r of responses) {
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), []);
  }
});

test("a stale fallback keeps only valid positions and signals an outage after the last one expires", async (t) => {
  const { feed, data } = fixture();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  data.set("snapshot", {
    body: JSON.stringify([
      { time: now / 1000 - 601 },
      { time: now / 1000 - 590 },
    ]),
    source: "OpenSky",
    fetched: now - 75000,
  });
  const delayed = await feed.fetch();
  assert.equal(delayed.headers.get("X-Flight-Delayed"), "true");
  assert.equal((await delayed.json()).length, 1);
  const calls = fetch.mock.callCount();
  now += 11000;
  const expired = await feed.fetch();
  assert.equal(expired.status, 503);
  assert.equal(expired.headers.get("Retry-After"), "30");
  assert.equal(fetch.mock.callCount(), calls);
});
