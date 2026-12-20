#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
db=${1:?Use a disposable database}
function runct { "${CENTURION_BIN:-centurion}" --database "$db" --daemon never "$@"; }
for mode in standard review; do
  runct script check root/main.lua --engine-version lua-5.5-v8 --input "{\"mode\":\"$mode\"}"
done
runct db migrate
runct bundle install root
