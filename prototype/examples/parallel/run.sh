#!/usr/bin/env bash
set -eu
CT=${CENTURION_BIN:-centurion}
tmp=$(mktemp -d)
echo "Temporary database: $tmp/run.db"
cd "$(dirname "$0")"
cp -R root worker worktree "$tmp/"
cd "$tmp"
db=$PWD/run.db
function runct { "$CT" --database "$db" --daemon never "$@"; }
python3 - <<'PY'
import json,os
for folder,name in [('worker','verify-item'),('root','verify-order')]:
 grant=dict(capability="process.exec",limits=dict(worktree=os.path.abspath("worktree"),programs=["/bin/sh"],max_deadline_ms=5000,max_output_bytes=4096))
 d=dict(schema_version=1,name=name,version=1,entry="main.lua",lua_version="5.5",engine_version="lua-5.5-v7",input_contract=dict(schema_version=1,additional_properties=False,required={"name":"string"} if folder=="worker" else {}),authorized_principals=["local"],grants=[grant])
 json.dump(d,open(folder+'/bundle.json','w'))
PY
runct script check root/main.lua --engine-version lua-5.5-v7
runct script check worker/main.lua --engine-version lua-5.5-v7 --input '{"name":"pricing"}'
runct db migrate
runct bundle install worker
runct bundle install root
runct run start verify-order@1 --wait --local --timeout 15 --json
