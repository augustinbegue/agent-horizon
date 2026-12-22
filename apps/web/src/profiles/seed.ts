import type { Profile } from "./model";

// Defined only by the profiles build's Vite config, from `.profiles/seed.local.json`.
declare const __PROFILES_SEED__: readonly Profile[] | undefined;

/** The profiles a browser starts with before anyone edits them; none without a local seed. */
export const SEED_PROFILES: readonly Profile[] =
  typeof __PROFILES_SEED__ === "undefined" ? [] : __PROFILES_SEED__;
