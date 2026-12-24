import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { ProjectIconColor, ScopedThreadRef } from "@t3tools/contracts";

import {
  createPlacementResolver,
  createProfileMembership,
  foldProfileText,
  titleProduct,
  type Profile,
  type ProfileLineageThread,
  type ProfileProjectGroup,
} from "../model";
import { threadKind } from "../threadKind";

/** What a role's sun does. How high it stands is how much the role needs the user. */
export type SunPhase = "asleep" | "watching" | "working" | "done" | "failed" | "calling";

/** `altitude` is a share of the pane's height above the horizon; `energy` is the light it gives. */
export const SUN_PHASES: Readonly<
  Record<SunPhase, { readonly altitude: number; readonly energy: number }>
> = {
  asleep: { altitude: -0.018, energy: 0.16 },
  watching: { altitude: -0.004, energy: 0.42 },
  working: { altitude: 0.004, energy: 0.85 },
  done: { altitude: 0.022, energy: 0.5 },
  failed: { altitude: 0.065, energy: 0.6 },
  calling: { altitude: 0.11, energy: 1 },
};

const PHASE_BY_STATUS: Readonly<Record<ThreadListStatus, SunPhase>> = {
  approval: "calling",
  input: "calling",
  action: "calling",
  request: "calling",
  preparing: "working",
  working: "working",
  waiting: "watching",
  failed: "failed",
  limited: "failed",
  connecting: "asleep",
  reconnecting: "asleep",
  offline: "asleep",
  ready: "asleep",
};

export interface HorizonSun {
  readonly key: string;
  readonly threadRef: ScopedThreadRef;
  /** The title without its marker: `specced · CTO`. */
  readonly label: string;
  readonly phase: SunPhase;
  readonly status: ThreadListStatus;
  /** Where it stands across the pane, 0 to 1. */
  readonly x: number;
  readonly color: ProjectIconColor;
}

/** One face of the planet: every project, or one profile. */
export interface HorizonWorld {
  readonly id: string | null;
  readonly color: ProjectIconColor | null;
  /** The planet's radius in pane widths; every project is seen from further away. */
  readonly radius: number;
  readonly suns: readonly HorizonSun[];
}

export interface HorizonScene {
  /** In the order of the pills, so the planet turns the way the selection moves. */
  readonly worlds: readonly HorizonWorld[];
  readonly activeIndex: number;
}

export type HorizonThread = ProfileLineageThread &
  ThreadListRowStatusInput &
  Parameters<typeof effectiveSnoozed>[0] &
  Pick<EnvironmentThreadShell, "archivedAt" | "settledOverride" | "createdAt">;

/** The horizon's highest point, as a share of the pane's height. */
export const HORIZON_APEX = 0.76;
const PROFILE_RADIUS = 1.36;
const ALL_RADIUS = 1.02;
const MARKER = /^\s*◆\s*/u;

/** How far the horizon has dropped at `x`, in pane widths. */
export function horizonDrop(x: number, radius: number): number {
  const fromCenter = Math.min(Math.abs(x - 0.5), radius);
  return radius - Math.sqrt(radius * radius - fromCenter * fromCenter);
}

/** Evenly spread, a little uneven so it never reads as a row; a lone sun stands right of the composer. */
export function sunPosition(index: number, count: number): number {
  if (count === 1) return 0.79;
  const nudge = (((index * 0.618034) % 1) - 0.5) * 0.3;
  return 0.06 + (0.88 * (index + 0.5 + nudge)) / count;
}

export function sunPhase(
  thread: HorizonThread,
  now: string,
): { readonly phase: SunPhase; readonly status: ThreadListStatus } {
  const status = resolveThreadListRowStatus(thread);
  if (effectiveSnoozed(thread, { now })) return { phase: "asleep", status: "ready" };
  if (status === "ready" && hasUnseenCompletion(thread)) return { phase: "done", status };
  return { phase: PHASE_BY_STATUS[status], status };
}

export function buildHorizonScene(input: {
  readonly profiles: readonly Profile[];
  readonly activeId: string | null;
  readonly groups: readonly ProfileProjectGroup[];
  readonly threads: readonly HorizonThread[];
  readonly accents: ReadonlyMap<string, ProjectIconColor>;
  readonly now: string;
}): HorizonScene {
  const { profiles, activeId, groups, threads, accents, now } = input;
  const roles = threads
    .filter(
      (thread) =>
        threadKind(thread.title) === "role" &&
        thread.archivedAt === null &&
        thread.settledOverride !== "settled",
    )
    // Age never changes, so a sun keeps its place while threads move in the sidebar.
    .toSorted((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const placeOf = createPlacementResolver(threads, profiles);

  const world = (
    id: string | null,
    color: ProjectIconColor | null,
    radius: number,
    members: readonly HorizonThread[],
  ): HorizonWorld => ({
    id,
    color,
    radius,
    suns: members.map((thread, index) => {
      const threadRef = scopeThreadRef(thread.environmentId, thread.id);
      return {
        key: scopedThreadKey(threadRef),
        threadRef,
        label: thread.title.replace(MARKER, ""),
        ...sunPhase(thread, now),
        x: sunPosition(index, members.length),
        color: accents.get(titleProduct(thread.title) ?? "") ?? color ?? "gray",
      };
    }),
  });

  return {
    worlds: [
      world(null, null, ALL_RADIUS, roles),
      ...profiles.map((profile) => {
        const { belongs } = createProfileMembership(profile, profiles, groups);
        // The colour its pill shows: the first listed project's own, else the profile's.
        const color =
          profile.projects
            .map((project) => accents.get(foldProfileText(project)))
            .find((accent) => accent !== undefined) ?? profile.color;
        return world(
          profile.id,
          color,
          PROFILE_RADIUS,
          roles.filter((thread) => belongs(placeOf(thread))),
        );
      }),
    ],
    activeIndex: profiles.findIndex((profile) => profile.id === activeId) + 1,
  };
}

export interface SunLabelPlace {
  /** The label sits on its sun's left. */
  readonly left: boolean;
  /** Share of the pane's width up to what the label must not reach. */
  readonly room: number;
  /** Another label comes from the other side, so each has half the gap. */
  readonly shared: boolean;
}

/**
 * Places the labels of the suns that speak; the suns between them stand lower. A label sits on the
 * right, except near the right edge, and where the next one points back at it with no more room
 * there than on the left.
 */
export function placeSunLabels(suns: readonly HorizonSun[]): ReadonlyMap<string, SunLabelPlace> {
  const speaking = suns
    .filter((sun) => sun.phase === "calling" || sun.phase === "failed")
    .toSorted((a, b) => a.x - b.x);
  const left: boolean[] = [];
  const gapBefore = (index: number) =>
    (speaking[index]?.x ?? 1) - (index === 0 ? 0 : speaking[index - 1]!.x);
  for (let index = speaking.length - 1; index >= 0; index--) {
    left[index] =
      speaking[index]!.x > 0.88 ||
      (left[index + 1] === true && gapBefore(index) >= gapBefore(index + 1) * 0.9);
  }
  return new Map(
    speaking.map((sun, index) => {
      const pointsLeft = left[index]!;
      const facing = left[pointsLeft ? index - 1 : index + 1];
      const shared = facing !== undefined && facing !== pointsLeft;
      const gap = gapBefore(pointsLeft ? index : index + 1);
      return [sun.key, { left: pointsLeft, room: shared ? gap / 2 : gap, shared }];
    }),
  );
}
