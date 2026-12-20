#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
base=${1:?Pass a fresh scratch directory}
mkdir -p "$base"
base=$(cd "$base" && pwd)
mkdir "$base/checks"
cp check-line "$base/checks/"
chmod 700 "$base/checks/check-line"
cp -R root branch "$base/"
cd "$base"
python3 - <<'PY'
from pathlib import Path
import json
work=Path("checks").resolve()
for name in ("root","branch"):
 p=Path(name)/"bundle.json"
 m=json.loads(p.read_text())
 m["grants"]=[dict(capability="process.exec",limits=dict(worktree=str(work),programs=[str(work/"check-line")],max_deadline_ms=5000,max_output_bytes=4096))]
 p.write_text(json.dumps(m))
PY
function runct { "${CENTURION_BIN:-centurion}" --database "$base/run.db" --daemon never "$@"; }
runct script check root/main.lua --engine-version lua-5.5-v8 --input '{"mode":"partial","token":"test"}'
for name in pricing catalog;do
  runct script check branch/main.lua --engine-version lua-5.5-v8 --input "{\"mode\":\"partial\",\"name\":\"$name\",\"token\":\"test\"}"
done
runct db migrate
runct bundle install branch
runct bundle install root
