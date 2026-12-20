import { afterEach, describe, expect, it, vi } from "vitest";
import { RailCoreProvider } from "../src/providers/railcore.js";
import {
  REPLAY_SCENARIOS,
  ReplayProvider,
  replayTrainNumbers,
} from "../src/providers/replay.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("replay provider data coverage", () => {
  it("lists the synthetic trains and rejects unknown trains instead of assuming they are on time", async () => {
    const provider = new ReplayProvider();

    expect(replayTrainNumbers()).toContain("12303");
    expect(REPLAY_SCENARIOS).toEqual(["fog_buildup", "recovery", "cancellation"]);
    await expect(
      provider.getRunStatus("99999", "2026-12-21", Date.now())
    ).rejects.toThrow("No on-time status was assumed");
  });

  it("supports recovery scenario where fog delays improve over time", async () => {
    const provider = new ReplayProvider(60);
    const now = Date.now();
    const start = await provider.getRunStatus("12303", "2026-12-21", now, 60, "recovery");
    const cleared = await provider.getRunStatus(
      "12303",
      "2026-12-21",
      now - 80_000,
      60,
      "recovery"
    );
    expect(start.delayMinutes).toBeGreaterThan(80);
    expect(cleared.delayMinutes).toBe(0);
    expect(cleared.reportAgeMinutes).toBeLessThanOrEqual(5);
  });

  it("supports cancellation scenario cancelling leg 1 even with stale telemetry", async () => {
    const provider = new ReplayProvider(60);
    const now = Date.now();
    const initial = await provider.getRunStatus(
      "12303",
      "2026-12-21",
      now,
      60,
      "cancellation"
    );
    const cancelled = await provider.getRunStatus(
      "12303",
      "2026-12-21",
      now - 20_000,
      60,
      "cancellation"
    );
    const leg2 = await provider.getRunStatus(
      "12029",
      "2026-12-21",
      now - 20_000,
      60,
      "cancellation",
      "12303"
    );
    expect(initial.cancelled).toBeFalsy();
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.reportAgeMinutes).toBeGreaterThan(30);
    expect(leg2.cancelled).toBeFalsy();
  });

  it("cancels the selected trip's first leg rather than hard-coded presets", async () => {
    const provider = new ReplayProvider(60);
    const result = await provider.getRunStatus(
      "12005",
      "2026-12-21",
      Date.now() - 20_000,
      60,
      "cancellation",
      "12005"
    );

    expect(result.cancelled).toBe(true);
  });
});

describe("RailCore provider response validation", () => {
  it("normalizes a valid delay and preserves its freshness", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            delay_minutes: 12,
            freshness: { age_seconds: 90 },
            platform: "4",
          }),
          { status: 200 }
        )
      )
    );

    await expect(
      new RailCoreProvider("test-key").getRunStatus("12303", "2026-12-21")
    ).resolves.toMatchObject({
      delayMinutes: 12,
      reportAgeMinutes: 2,
      platform: "4",
    });
  });

  it("rejects a response without a reported delay", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ freshness: { age_seconds: 30 } }),
          { status: 200 }
        )
      )
    );

    await expect(
      new RailCoreProvider("test-key").getRunStatus("12303", "2026-12-21")
    ).rejects.toThrow("missing a valid train delay");
  });

  it("rejects a response without a valid freshness age", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ delay_minutes: 12 }), { status: 200 })
      )
    );

    await expect(
      new RailCoreProvider("test-key").getRunStatus("12303", "2026-12-21")
    ).rejects.toThrow("missing a valid freshness age");
  });

  it("accepts a cancellation without fabricating a delay value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "CANCELLED",
            freshness: { age_seconds: 60 },
          }),
          { status: 200 }
        )
      )
    );

    await expect(
      new RailCoreProvider("test-key").getRunStatus("12303", "2026-12-21")
    ).resolves.toMatchObject({
      cancelled: true,
      delayMinutes: 999,
      reportAgeMinutes: 1,
    });
  });
});
