import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { useStableCallback } from "../hooks/useStableCallback";
import { resolveSidebarProjectScope, type SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import {
  createPlacementResolver,
  createProfileMembership,
  resolveProfileScopeKeys,
  type Profile,
  type ProfileMembership,
} from "./model";
import { setActiveProfile, useProfilesState } from "./store";

/** The active profile as the sidebar sees it; null while no profile filters the list. */
export interface SidebarProfileView {
  readonly membership: ProfileMembership;
  readonly scopeKeys: readonly string[];
  readonly profiles: readonly Profile[];
}

// A scope that holds nothing; a null scope would list every project.
const EMPTY_SCOPE = new Set<string>();

export function useActive(
  groups: readonly SidebarProjectSnapshot[],
  threads: readonly EnvironmentThreadShell[],
): SidebarProfileView | null {
  const { profiles, activeId } = useProfilesState();
  const active = profiles.find((profile) => profile.id === activeId);
  if (active === undefined) return null;
  const membership = createProfileMembership(active, profiles, groups);
  return { membership, scopeKeys: resolveProfileScopeKeys(membership, threads), profiles };
}

/** The sidebar's project scope: the profile's projects while one is active, else the persisted scope. */
export function resolveScope(
  profile: SidebarProfileView | null,
  input: Parameters<typeof resolveSidebarProjectScope>[0],
): ReturnType<typeof resolveSidebarProjectScope> {
  if (profile === null) return resolveSidebarProjectScope(input);
  const scope = resolveSidebarProjectScope({ ...input, keys: profile.scopeKeys });
  return scope.projectGroups.length === 0 ? { ...scope, scopedProjectKeys: EMPTY_SCOPE } : scope;
}

/** The threads a profile lists; `skip` leaves a list whose scope a reveal is widening. */
export function filterThreads<T extends EnvironmentThreadShell>(
  profile: SidebarProfileView | null,
  threads: readonly T[],
  skip: boolean,
): readonly T[] {
  if (profile === null || skip) return threads;
  const placeOf = createPlacementResolver(threads, profile.profiles);
  return threads.filter((thread) => profile.membership.belongs(placeOf(thread)));
}

/** Lets a route reveal see an open thread the profile's title rule hides, as it sees a scope hiding it. */
export function revealScope(
  profile: SidebarProfileView | null,
  scopedProjectKeys: ReadonlySet<string> | null,
  threads: readonly EnvironmentThreadShell[],
  routeRowThreadKey: string | null,
): ReadonlySet<string> | null {
  if (profile === null || routeRowThreadKey === null) return scopedProjectKeys;
  const routeThread = threads.find(
    (thread) =>
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeRowThreadKey,
  );
  return routeThread !== undefined &&
    !profile.membership.belongs(createPlacementResolver(threads, profile.profiles)(routeThread))
    ? EMPTY_SCOPE
    : scopedProjectKeys;
}

/** Writing the native project scope ends the profile, so the scope the user picked is the one shown. */
export function useEndingScopeWrite(write: (keys: readonly string[]) => void) {
  return useStableCallback((keys: readonly string[]) => {
    setActiveProfile(null);
    write(keys);
  });
}
