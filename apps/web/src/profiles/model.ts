import { SCRATCH_PROJECT_TITLE } from "@t3tools/client-runtime/state/project-grouping";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  resolveThreadListStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ProjectIconColor, ScopedProjectRef } from "@t3tools/contracts";

export interface Profile {
  readonly id: string;
  readonly name: string;
  readonly color: ProjectIconColor;
  /** Project group keys, or group display names (case-insensitive). */
  readonly projects: readonly string[];
  /** Title products: `cafe` matches `↳ cafe · embed deploy 2`. */
  readonly titles: readonly string[];
}

export interface ProfileProjectGroup {
  readonly projectKey: string;
  readonly displayName: string;
  readonly isScratch?: boolean | undefined;
  readonly memberProjectRefs: readonly ScopedProjectRef[];
  /** A repository group has the repository's name, so its members' own titles also name it. */
  readonly memberProjects?: readonly { readonly title: string }[] | undefined;
}

export type ProfileThread = Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "title">;

const TITLE_MARKERS = /^[\s◆↳⟳]+/u;
const PRODUCT_SEPARATOR = "·";

/** Lower case, accents removed, so `Café` and `cafe` are one product. */
export function foldProfileText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

/** The product of `◆ shotlex · CTO` is `shotlex`; a title without `·` has none. */
export function titleProduct(title: string): string | null {
  const body = title.replace(TITLE_MARKERS, "");
  const separator = body.indexOf(PRODUCT_SEPARATOR);
  if (separator < 0) return null;
  const product = foldProfileText(body.slice(0, separator));
  return product.length === 0 ? null : product;
}

export function parseTitleProducts(text: string): string[] {
  return [
    ...new Set(
      text
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  ];
}

function foldedTitles(profile: Profile): ReadonlySet<string> {
  return new Set(profile.titles.map(foldProfileText));
}

function projectRefKey(ref: { readonly environmentId: string; readonly projectId: string }) {
  return `${ref.environmentId}:${ref.projectId}`;
}

/** Keys of the groups a profile lists, by group key or by display name. */
export function resolveProfileProjectKeys(
  profile: Profile,
  groups: readonly ProfileProjectGroup[],
): string[] {
  const wanted = new Set(profile.projects.map(foldProfileText));
  return groups.flatMap((group) => {
    const named =
      wanted.has(foldProfileText(group.displayName)) ||
      (group.memberProjects?.some((member) => wanted.has(foldProfileText(member.title))) ??
        false) ||
      (group.isScratch === true && wanted.has(foldProfileText(SCRATCH_PROJECT_TITLE)));
    return named || profile.projects.includes(group.projectKey) ? [group.projectKey] : [];
  });
}

/** Entries that match no group yet, such as a project not added on this machine. */
export function unresolvedProjectEntries(
  profile: Profile,
  groups: readonly ProfileProjectGroup[],
): string[] {
  return profile.projects.filter(
    (entry) => resolveProfileProjectKeys({ ...profile, projects: [entry] }, groups).length === 0,
  );
}

export interface ProfileMembership {
  readonly projectKeys: ReadonlySet<string>;
  /** The key of the project group a thread lives in, if the groups list it. */
  readonly groupKeyOf: (thread: ProfileThread) => string | undefined;
  readonly belongs: (thread: ProfileThread) => boolean;
  /** Whether the thread's own title product puts it in this profile. */
  readonly matchesTitle: (thread: ProfileThread) => boolean;
}

/**
 * A thread belongs to a profile when its title product is one of the profile's titles, or when its
 * project is listed and no other profile claims its title product.
 */
export function createProfileMembership(
  profile: Profile,
  profiles: readonly Profile[],
  groups: readonly ProfileProjectGroup[],
): ProfileMembership {
  const projectKeys = new Set(resolveProfileProjectKeys(profile, groups));
  const groupKeyByProject = new Map(
    groups.flatMap((group) =>
      group.memberProjectRefs.map((ref) => [projectRefKey(ref), group.projectKey] as const),
    ),
  );
  const own = foldedTitles(profile);
  const claimedElsewhere = new Set(
    profiles.flatMap((other) => (other.id === profile.id ? [] : [...foldedTitles(other)])),
  );
  const matchesTitle = (thread: ProfileThread) => {
    const product = titleProduct(thread.title);
    return product !== null && own.has(product);
  };
  const groupKeyOf = (thread: ProfileThread) => groupKeyByProject.get(projectRefKey(thread));
  return {
    projectKeys,
    groupKeyOf,
    matchesTitle,
    belongs: (thread) => {
      if (matchesTitle(thread)) return true;
      const groupKey = groupKeyOf(thread);
      if (groupKey === undefined || !projectKeys.has(groupKey)) return false;
      const product = titleProduct(thread.title);
      return product === null || !claimedElsewhere.has(product);
    },
  };
}

export type ProfileLineageThread = ProfileThread & Pick<EnvironmentThreadShell, "id" | "lineage">;

/**
 * The thread that decides where a thread is listed. A title whose product a profile claims speaks
 * for itself: `◆ shotlex · CTO` forked from an older thread is still Shotlex. Any other fork or
 * subagent follows the thread it descends from, so a worker claimed by title keeps its children.
 * A thread whose root is not loaded stands for itself.
 */
export function createPlacementResolver<T extends ProfileLineageThread>(
  threads: readonly T[],
  profiles: readonly Profile[],
): (thread: T) => T {
  const byId = new Map(threads.map((thread) => [`${thread.environmentId}:${thread.id}`, thread]));
  const claimed = new Set(profiles.flatMap((profile) => [...foldedTitles(profile)]));
  return (thread) => {
    const product = titleProduct(thread.title);
    if (product !== null && claimed.has(product)) return thread;
    return byId.get(`${thread.environmentId}:${thread.lineage.rootThreadId}`) ?? thread;
  };
}

/** The group keys a profile shows: its own projects plus the projects of threads it claims by title. */
export function resolveProfileScopeKeys(
  membership: ProfileMembership,
  threads: readonly ProfileThread[],
): string[] {
  const keys = new Set(membership.projectKeys);
  for (const thread of threads) {
    if (!membership.matchesTitle(thread)) continue;
    const groupKey = membership.groupKeyOf(thread);
    if (groupKey !== undefined) keys.add(groupKey);
  }
  return [...keys];
}

const WAITING_STATUSES: ReadonlySet<ThreadListStatus> = new Set([
  "input",
  "action",
  "approval",
  "request",
  "failed",
]);

/** An unsettled, unsnoozed, unarchived thread that waits on the user. */
export function threadNeedsAttention(
  thread: Parameters<typeof resolveThreadListStatus>[0] &
    Parameters<typeof effectiveSnoozed>[0] &
    Pick<EnvironmentThreadShell, "archivedAt" | "settledOverride">,
  now: string,
): boolean {
  return (
    thread.archivedAt === null &&
    thread.settledOverride !== "settled" &&
    !effectiveSnoozed(thread, { now }) &&
    WAITING_STATUSES.has(resolveThreadListStatus(thread))
  );
}

/** Ids of the profiles with an attention thread, and whether any thread at all has one. */
export function resolveProfileAttention<
  T extends ProfileLineageThread & Parameters<typeof threadNeedsAttention>[0],
>(input: {
  readonly profiles: readonly Profile[];
  readonly groups: readonly ProfileProjectGroup[];
  readonly threads: readonly T[];
  readonly now: string;
}): { readonly profileIds: ReadonlySet<string>; readonly any: boolean } {
  const placeOf = createPlacementResolver(input.threads, input.profiles);
  const waiting = input.threads
    .filter((thread) => threadNeedsAttention(thread, input.now))
    .map(placeOf);
  const profileIds = new Set<string>();
  if (waiting.length > 0) {
    for (const profile of input.profiles) {
      const { belongs } = createProfileMembership(profile, input.profiles, input.groups);
      if (waiting.some(belongs)) profileIds.add(profile.id);
    }
  }
  return { profileIds, any: waiting.length > 0 };
}
