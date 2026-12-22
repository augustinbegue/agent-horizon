#!/bin/sh
# Build folder for the desktop app: View > Use Custom Frontend..., then choose .profiles/desktop-dist.
set -eu
export PATH="$HOME/.local/share/vite-plus/bin:$PATH"
export PROFILES_OUT_DIR=../../.profiles/desktop-dist
cd "$(dirname "$0")/../apps/web"
exec vp build --config vite.profiles.config.ts "$@"
