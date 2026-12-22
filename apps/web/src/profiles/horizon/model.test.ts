import { describe, expect, it } from "vite-plus/test";

import type { Profile } from "../model";
import {
  buildHorizonScene,
  horizonDrop,
  placeSunLabels,
  SUN_PHASES,
  sunPosition,
  type HorizonSun,
  type HorizonThread,
} from "./model";

const NOW = "2026-12-22T10:00:00.000Z";

const profile = (id: string, titles: readonly string[]): Profile => ({
  id,
  name: id,
  color: "violet",
  projects: [],
  titles,
});

const role = (title: string, extra: Record<string, unknown> = {}): HorizonThread =>
  ({
    environmentId: "env",
    projectId: "project",
    id: title,
    title,
    lineage: { rootThreadId: title },
    createdAt: "2026-12-01T00:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    runtime: null,
    latestRun: null,
    connectionPhase: "connected",
    ...extra,
  }) as unknown as HorizonThread;

const scene = (threads: readonly HorizonThread[], activeId: string | null = null) =>
  buildHorizonScene({
    profiles: [profile("specced", ["specced"]), profile("shotlex", ["shotlex"])],
    activeId,
    groups: [],
    threads,
    accents: new Map([["shotlex", "orange"]]),
    now: NOW,
  });

const phases = (threads: readonly HorizonThread[]) =>
  scene(threads).worlds[0]!.suns.map((sun) => sun.phase);

describe("buildHorizonScene", () => {
  it("gives each open role a sun in the full view and in its profile's", () => {
    const { worlds, activeIndex } = scene(
      [
        role("◆ specced · CTO"),
        role("◆ shotlex · CTO"),
        role("↳ shotlex · embed"),
        role("Fix the sidebar"),
        role("◆ shotlex · Old", { settledOverride: "settled" }),
      ],
      "shotlex",
    );
    expect(worlds.map((world) => world.suns.map((sun) => sun.label))).toEqual([
      ["specced · CTO", "shotlex · CTO"],
      ["specced · CTO"],
      ["shotlex · CTO"],
    ]);
    expect(activeIndex).toBe(2);
    expect(worlds[2]!.suns[0]!.color).toBe("orange");
  });

  it("reads the phase from the thread's status", () => {
    const completed = { status: "completed", completedAt: "2026-12-22T09:00:00.000Z" };
    expect(
      phases([
        role("◆ a · 1"),
        role("◆ a · 2", { runtime: { status: "running" } }),
        role("◆ a · 3", { hasPendingUserInput: true }),
        role("◆ a · 4", { runtime: { status: "failed" } }),
        role("◆ a · 5", { latestRun: completed, lastVisitedAt: "2026-12-22T08:00:00.000Z" }),
        role("◆ a · 6", { runtime: { status: "running" }, blockedOnThreadWait: true }),
      ]),
    ).toEqual(["asleep", "working", "calling", "failed", "done", "watching"]);
  });

  it("raises a sun the more its role needs the user", () => {
    const heights = (["asleep", "watching", "working", "done", "failed", "calling"] as const).map(
      (phase) => SUN_PHASES[phase].altitude,
    );
    expect(heights).toEqual(heights.toSorted((a, b) => a - b));
  });
});

describe("geometry", () => {
  it("keeps every sun inside the pane, in order", () => {
    for (const count of [1, 2, 5, 12]) {
      const xs = Array.from({ length: count }, (_, index) => sunPosition(index, count));
      expect(xs).toEqual(xs.toSorted((a, b) => a - b));
      expect(Math.min(...xs)).toBeGreaterThan(0);
      expect(Math.max(...xs)).toBeLessThan(1);
    }
  });

  it("drops evenly on both sides of the middle", () => {
    expect(horizonDrop(0.5, 1.36)).toBe(0);
    expect(horizonDrop(0.1, 1.36)).toBeCloseTo(horizonDrop(0.9, 1.36));
  });
});

describe("placeSunLabels", () => {
  const sun = (x: number, phase: HorizonSun["phase"] = "calling") =>
    ({ key: String(x), x, phase }) as HorizonSun;
  const reach = (suns: readonly HorizonSun[]) =>
    [...placeSunLabels(suns)].map(([key, { left, room }]) =>
      left ? [Number(key) - room, Number(key)] : [Number(key), Number(key) + room],
    );

  it("never lets two labels reach into each other", () => {
    for (const xs of [[0.5], [0.95], [0.3, 0.74, 0.92], [0.7, 0.8, 0.9], [0.1, 0.89, 0.97]]) {
      const spans = reach(xs.map((x) => sun(x)));
      for (const [index, span] of spans.entries()) {
        expect(span[1]!).toBeLessThanOrEqual((spans[index + 1]?.[0] ?? 1) + 1e-9);
      }
    }
  });

  it("turns a label away from the edge's when its other side has more room", () => {
    const places = placeSunLabels([sun(0.2), sun(0.5, "working"), sun(0.74, "failed"), sun(0.89)]);
    expect([...places].map(([key, { left, shared }]) => [key, left, shared])).toEqual([
      ["0.2", false, true],
      ["0.74", true, true],
      ["0.89", true, false],
    ]);
  });
});
