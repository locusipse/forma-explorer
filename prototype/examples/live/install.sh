#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
function runct { "${CENTURION_BIN:-centurion}" --database "${1:?Use a new demo database}" --daemon never "${@:2}"; }
runct "$1" script check root/main.lua --engine-version lua-5.5-v8 --input '{"mode":"fail"}'
runct "$1" script check branch/main.lua --engine-version lua-5.5-v8 --input '{"mode":"fail","name":"pricing"}'
runct "$1" script check leaf/main.lua --engine-version lua-5.5-v8 --input '{"mode":"fail","name":"tax"}'
runct "$1" db migrate
for bundle in leaf branch root; do runct "$1" bundle install "$bundle"; done
