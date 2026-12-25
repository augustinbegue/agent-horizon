import type { Profile } from "./model";

// Defined only by the profiles build's Vite config, from `.profiles/seed.local.json`.
declare const __PROFILES_SEED__: readonly SeedProfile[] | undefined;

/** `since` is the seed version that added the profile; without it, the profile is from version 1. */
export type SeedProfile = Profile & { readonly since?: number };

/** The profiles a browser starts with before anyone edits them; none without a local seed. */
export const SEED_PROFILES: readonly SeedProfile[] =
  typeof __PROFILES_SEED__ === "undefined" ? [] : __PROFILES_SEED__;
