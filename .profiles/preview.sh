#!/bin/sh
# Review preview: builds this checkout and serves it over https on a private address,
# as one more browser client of the T3 server already running on this Mac (port 3773).
set -eu
for d in "$HOME"/.local/share/vite-plus/js_runtime/node/*/bin; do NODE_BIN=$d; done
export PATH="$NODE_BIN:$HOME/.local/share/vite-plus/bin:$PATH"
cd "$(dirname "$0")"
. ./local.env
export PROFILES_TLS_KEY PROFILES_TLS_CERT
export PROFILES_PREVIEW=1 PORT=5744
export T3CODE_SINGLE_ORIGIN_DEV=1 T3CODE_PORT=3773 T3CODE_HOST=127.0.0.1
export T3CODE_DEV_WEB_HOST="$PROFILES_HOST" T3CODE_DEV_ALLOWED_HOSTS="$PROFILES_DOMAIN"
cd ../apps/web
vp build --config vite.profiles.config.ts
exec vp preview --config vite.profiles.config.ts
