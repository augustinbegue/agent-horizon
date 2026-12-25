import { ProjectIconColor } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import { randomUUID } from "../lib/utils";

import { foldProfileText, type Profile } from "./model";
import { SEED_PROFILES, type SeedProfile } from "./seed";

// Defined only by the profiles build's Vite config.
declare const __PROFILES_BUILD__: string | undefined;
declare const __PROFILES_PREVIEW__: boolean | undefined;

export const PROFILES_STORAGE_KEY = "t3code:profiles:v1";

export interface ProfilesState {
  readonly profiles: readonly Profile[];
  readonly activeId: string | null;
}

interface StoredProfiles extends ProfilesState {
  readonly build: string;
  /** The seed version this browser already received; absent before version 2. */
  readonly seedVersion: number;
}

export const profilesBuildLabel: string =
  typeof __PROFILES_BUILD__ === "undefined" ? "dev" : __PROFILES_BUILD__;
const isPreviewBuild = typeof __PROFILES_PREVIEW__ !== "undefined" && __PROFILES_PREVIEW__ === true;

const decodeColor = Schema.decodeUnknownOption(ProjectIconColor);

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function sanitizeProfile(value: unknown): Profile | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, name, color, projects, titles } = value as Record<string, unknown>;
  if (typeof id !== "string" || id.length === 0 || typeof name !== "string") return null;
  const decoded = decodeColor(color);
  return {
    id,
    name,
    color: decoded._tag === "Some" ? decoded.value : "gray",
    projects: stringList(projects),
    titles: stringList(titles),
  };
}

const seedVersionOf = (seed: readonly SeedProfile[]) =>
  Math.max(1, ...seed.map((profile) => profile.since ?? 1));

const seedState = (): ProfilesState => ({ profiles: SEED_PROFILES, activeId: null });

/**
 * What a load should start from: the stored state, or the seed on first load and on a new preview
 * build. A stored state also receives, once, the profiles added to the seed since it was written, so
 * one deleted by the user does not come back.
 */
export function resolveInitialProfilesState(input: {
  readonly stored: unknown;
  readonly build: string;
  readonly preview: boolean;
  readonly seed?: readonly SeedProfile[];
}): { readonly state: ProfilesState; readonly persist: boolean } {
  const stored =
    typeof input.stored === "object" ? (input.stored as Record<string, unknown>) : null;
  const profiles =
    stored !== null && Array.isArray(stored.profiles)
      ? stored.profiles.flatMap((entry) => sanitizeProfile(entry) ?? [])
      : null;
  if (stored === null || profiles === null) {
    return { state: seedState(), persist: input.preview };
  }
  if (input.preview && stored.build !== input.build) {
    return { state: seedState(), persist: true };
  }
  const seed = input.seed ?? SEED_PROFILES;
  const received = typeof stored.seedVersion === "number" ? stored.seedVersion : 1;
  const added = seed.filter(
    (candidate) =>
      (candidate.since ?? 1) > received &&
      !profiles.some(
        (profile) =>
          profile.id === candidate.id ||
          foldProfileText(profile.name) === foldProfileText(candidate.name),
      ),
  );
  const activeId = typeof stored.activeId === "string" ? stored.activeId : null;
  return {
    state: {
      profiles: [...profiles, ...added],
      activeId: profiles.some((profile) => profile.id === activeId) ? activeId : null,
    },
    persist: seedVersionOf(seed) > received,
  };
}

function readStored(): unknown {
  try {
    const raw = globalThis.localStorage?.getItem(PROFILES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeStored(state: ProfilesState) {
  const stored: StoredProfiles = {
    ...state,
    build: profilesBuildLabel,
    seedVersion: seedVersionOf(SEED_PROFILES),
  };
  try {
    globalThis.localStorage?.setItem(PROFILES_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // A full or blocked storage keeps this session's profiles in memory.
  }
}

let current: ProfilesState | null = null;
const listeners = new Set<() => void>();

function getSnapshot(): ProfilesState {
  if (current === null) {
    const initial = resolveInitialProfilesState({
      stored: readStored(),
      build: profilesBuildLabel,
      preview: isPreviewBuild,
    });
    current = initial.state;
    if (initial.persist) writeStored(current);
  }
  return current;
}

function publish(next: ProfilesState) {
  current = next;
  writeStored(next);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useProfilesState(): ProfilesState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function readProfilesState(): ProfilesState {
  return getSnapshot();
}

export function setActiveProfile(id: string | null) {
  const state = getSnapshot();
  if (state.activeId === id) return;
  publish({ ...state, activeId: id });
}

export function saveProfile(profile: Profile) {
  const state = getSnapshot();
  const exists = state.profiles.some((candidate) => candidate.id === profile.id);
  publish({
    ...state,
    profiles: exists
      ? state.profiles.map((candidate) => (candidate.id === profile.id ? profile : candidate))
      : [...state.profiles, profile],
  });
}

export function deleteProfile(id: string) {
  const state = getSnapshot();
  publish({
    profiles: state.profiles.filter((profile) => profile.id !== id),
    activeId: state.activeId === id ? null : state.activeId,
  });
}

export function newProfileId(): string {
  return `profile-${randomUUID()}`;
}

export function __setProfilesStateForTests(state: ProfilesState | null) {
  current = state;
  try {
    globalThis.localStorage?.removeItem(PROFILES_STORAGE_KEY);
  } catch {
    // Nothing stored to clear.
  }
  for (const listener of listeners) listener();
}
