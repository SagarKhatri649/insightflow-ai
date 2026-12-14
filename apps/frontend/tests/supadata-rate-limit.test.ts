// Deterministic tests for the pure Supadata request spacer. A fake clock and a
// fake sleep keep every assertion about request-start spacing immediate and
// independent of real timers, network access or the provider.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequestSpacer } from "../lib/supadata-rate-limit";

const INTERVAL_MS = 1_000;

type FakeClock = {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  sleeps: number[];
  advance: (ms: number) => void;
};

/** A clock whose `sleep` resolves immediately and moves time forward. */
function createFakeClock(startAt = 0): FakeClock {
  let time = startAt;
  const sleeps: number[] = [];

  return {
    now: () => time,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
    sleeps,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

function createSpacer(clock: FakeClock, minIntervalMs = INTERVAL_MS) {
  return createRequestSpacer({
    minIntervalMs,
    now: clock.now,
    sleep: clock.sleep,
  });
}

describe("createRequestSpacer", () => {
  it("starts the very first request immediately", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    assert.equal(await spacer.reserve(60_000), true);
    assert.equal(clock.now(), 0);
    assert.deepEqual(clock.sleeps, []);
  });

  it("spaces two concurrent reservations by the minimum interval", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    const first = spacer.reserve(60_000);
    const second = spacer.reserve(60_000);

    assert.equal(await first, true);
    assert.equal(await second, true);
    assert.deepEqual(clock.sleeps, [INTERVAL_MS]);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("spaces three concurrent reservations into distinct slots", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    const first = spacer.reserve(60_000);
    const second = spacer.reserve(60_000);
    const third = spacer.reserve(60_000);

    assert.equal(await first, true);
    assert.equal(await second, true);
    assert.equal(await third, true);
    assert.deepEqual(clock.sleeps, [INTERVAL_MS, INTERVAL_MS]);
    assert.equal(clock.now(), 2 * INTERVAL_MS);
  });

  it("reserves slots atomically before awaiting, so callers never share one", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    // Both reservations are requested synchronously; the second must already
    // be committed to a later slot before either promise resolves.
    const first = spacer.reserve(60_000);
    const second = spacer.reserve(60_000);

    assert.deepEqual(clock.sleeps, [INTERVAL_MS]);

    await Promise.all([first, second]);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("does not delay a request after an idle period", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    assert.equal(await spacer.reserve(60_000), true);
    clock.advance(5 * INTERVAL_MS);

    assert.equal(await spacer.reserve(60_000), true);
    assert.deepEqual(clock.sleeps, []);
    assert.equal(clock.now(), 5 * INTERVAL_MS);
  });

  it("refuses a slot that cannot start before the deadline", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    // First request claims the t=0 slot and moves the next slot to t=1s.
    assert.equal(await spacer.reserve(60_000), true);

    // A deadline inside the already-reserved second is unusable.
    assert.equal(await spacer.reserve(500), false);
    assert.equal(clock.now(), 0);
    assert.deepEqual(clock.sleeps, []);

    // Nothing was consumed: the next caller still starts at t=1s.
    assert.equal(await spacer.reserve(60_000), true);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("refuses immediately when the deadline has already passed", async () => {
    const clock = createFakeClock(5_000);
    const spacer = createSpacer(clock);

    assert.equal(await spacer.reserve(5_000), false);
    assert.equal(await spacer.reserve(4_999), false);
    assert.deepEqual(clock.sleeps, []);
    assert.equal(clock.now(), 5_000);
  });

  it("accepts a slot exactly at the deadline boundary only if it starts earlier", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    assert.equal(await spacer.reserve(INTERVAL_MS), true);
    assert.equal(await spacer.reserve(INTERVAL_MS), false);
    assert.equal(await spacer.reserve(INTERVAL_MS + 1), true);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("serialises callers sharing one spacer, like the cue and transcript requests", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    const cue = spacer.reserve(120_000);
    const transcript = spacer.reserve(240_000);

    assert.equal(await cue, true);
    assert.equal(await transcript, true);
    assert.deepEqual(clock.sleeps, [INTERVAL_MS]);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("does not double-delay a poll that already slept for one second", async () => {
    const clock = createFakeClock();
    const spacer = createSpacer(clock);

    // Initial request at t=0, next slot reserved for t=1s.
    assert.equal(await spacer.reserve(240_000), true);

    // Poll loops sleep for the poll interval before each request.
    await clock.sleep(INTERVAL_MS);
    assert.deepEqual(clock.sleeps, [INTERVAL_MS]);

    // The poll's own sleep already reached the reserved slot: no extra wait.
    assert.equal(await spacer.reserve(240_000), true);
    assert.deepEqual(clock.sleeps, [INTERVAL_MS]);
    assert.equal(clock.now(), INTERVAL_MS);
  });

  it("clamps a zero or negative interval to no spacing", async () => {
    for (const minIntervalMs of [0, -100, Number.NaN]) {
      const clock = createFakeClock();
      const spacer = createSpacer(clock, minIntervalMs);

      assert.equal(await spacer.reserve(60_000), true);
      assert.equal(await spacer.reserve(60_000), true);
      assert.deepEqual(clock.sleeps, []);
      assert.equal(clock.now(), 0);
    }
  });

  it("keeps spacers independent of each other", async () => {
    const firstClock = createFakeClock();
    const secondClock = createFakeClock();
    const first = createSpacer(firstClock);
    const second = createSpacer(secondClock);

    assert.equal(await first.reserve(60_000), true);
    assert.equal(await first.reserve(60_000), true);
    assert.equal(await second.reserve(60_000), true);

    assert.deepEqual(firstClock.sleeps, [INTERVAL_MS]);
    assert.deepEqual(secondClock.sleeps, []);
  });
});
