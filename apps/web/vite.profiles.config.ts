// oxlint-disable effecttsgo/node-builtin-import -- build-time config for the profiles fork, run by Node.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import { mergeConfig, type UserConfig, type UserConfigFnObject } from "vite-plus";
import baseConfig from "./vite.config";

function buildLabel(): string {
  const run = (command: string) => NodeChildProcess.execSync(command).toString().trim();
  return run("git rev-parse --short HEAD") + (run("git status --porcelain") ? "+wip" : "");
}

/** The profiles to start with, in the shape of `Profile[]`; the file is not in Git. */
function localSeed(): string {
  const file = new URL("../../.profiles/seed.local.json", import.meta.url);
  return NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : "[]";
}

/**
 * The profiles fork's build: upstream's config plus the build label the profile editor shows.
 * PROFILES_PREVIEW=1 marks the review preview, whose stored profiles reset to the seed on a new build.
 * PROFILES_TLS_KEY / PROFILES_TLS_CERT turn on https for `vp preview`; the key is read in place.
 */
export default ((env) => {
  const base = typeof baseConfig === "function" ? baseConfig(env) : baseConfig;
  const key = process.env.PROFILES_TLS_KEY;
  const cert = process.env.PROFILES_TLS_CERT;
  const https =
    key && cert ? { key: NodeFS.readFileSync(key), cert: NodeFS.readFileSync(cert) } : undefined;
  const outDir = process.env.PROFILES_OUT_DIR;
  return mergeConfig(base as UserConfig, {
    define: {
      __PROFILES_BUILD__: JSON.stringify(buildLabel()),
      __PROFILES_SEED__: localSeed(),
      __PROFILES_PREVIEW__: JSON.stringify(process.env.PROFILES_PREVIEW === "1"),
    },
    ...(outDir ? { build: { outDir } } : {}),
    ...(https
      ? {
          preview: {
            https,
            port: Number(process.env.PORT),
            strictPort: true,
          },
        }
      : {}),
  });
}) satisfies UserConfigFnObject;
