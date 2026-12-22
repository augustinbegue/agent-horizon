#!/bin/sh
# Dev server for the desktop app's View > Use Custom Frontend, on a private address.
# Plain http on the bare IP: the desktop only accepts private-network hosts there, and the
# shared dev certificate does not cover the IP. The desktop bridge supplies the backend.
set -eu
# The response signing key is ML-DSA, which the Node 22 that nvm puts first on PATH cannot make.
for d in "$HOME"/.local/share/vite-plus/js_runtime/node/*/bin; do NODE_BIN=$d; done
export PATH="$NODE_BIN:$HOME/.local/share/vite-plus/bin:$PATH"
unset T3CODE_PORT T3CODE_HOST T3CODE_SINGLE_ORIGIN_DEV T3CODE_DEV_WEB_HOST VITE_HTTP_URL VITE_WS_URL
unset PROFILES_PREVIEW PROFILES_TLS_KEY PROFILES_TLS_CERT PROFILES_OUT_DIR
cd "$(dirname "$0")"
. ./local.env
export HOST="$PROFILES_HOST" PORT=5745
cd ../apps/web
exec vp dev --config vite.profiles.config.ts
