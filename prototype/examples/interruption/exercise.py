"""Exercise only freshly started example roots in a dedicated store."""
from pathlib import Path
import json
import os
import subprocess
import sys
import time

here = Path(__file__).resolve().parent
work = Path(sys.argv[1])
command = [os.environ.get("CENTURION_BIN", "centurion"), "--database",
           str(work / "demo.db"), "--daemon", "join", "--json", "run"]


def run(*args):
    return json.loads(subprocess.check_output(command + list(args)))


def wait_for(predicate):
    for _ in range(100):
        rows = run("list", "--all")
        if predicate(rows):
            return rows
        time.sleep(0.1)
    raise TimeoutError("Unexpected demo execution state")


if run("list", "--all"):
    raise SystemExit("Use an empty demo store")
pins = []
children = set()
for revision in (1, 2):
    for mode, status in [("normal", "completed"), ("failure", "failed"), ("cancel", "cancelled")]:
        root = run("start", f"revision-order@{revision}", "--input", json.dumps(dict(mode=mode)))["id"]

        def family(rows):
            return [r for r in rows if r["root_run_id"] == root]

        if mode == "cancel":
            wait_for(lambda rows: sorted(r["status"] for r in family(rows) if r["id"] != root)
                     == ["completed", "waiting_timer"])
            run("cancel", root, "--reason", "Isolated interruption test")
        rows = family(wait_for(lambda rows: len(family(rows)) == 3 and all(
            r["status"] in ("failed", "completed", "cancelled") for r in family(rows))))
        for row in rows:
            if run("replay", row["id"])["verdict"] != "consistent":
                raise ValueError("Replay failed")
            if row["id"] != root:
                children.add(row["definition_id"])
            elif row["status"] != status:
                raise ValueError("Unexpected root outcome")
        if mode == "normal":
            first = subprocess.check_output(command + ["history", root]).splitlines()[0]
            pins.append(json.loads(first)["payload"]["workflow"]["source_sha256"])
        print(revision, mode, root)
if len(children) != 1:
    raise ValueError("Inconsistent child definition")
subprocess.run([sys.executable, str(here / "prepare.py"), str(work / "project"),
                *children, *pins], check=True)
