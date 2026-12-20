"""Prepare the two authored machines, using definition pins from the demo store."""
import json
from pathlib import Path
import shutil
import sys

project = Path(sys.argv[1])
here = Path(__file__).resolve().parent
graph = project / "graph"
shutil.copytree(here.parent / "resume/graph", graph)
root = next(graph.glob("SYS-*"))
child = graph / (root.name[:-2] + "10")
child.mkdir()
node = json.loads((root / "node.json").read_text())


def machine(folder, name, edges):
    states = {}
    rules = []
    for source, dest, event, kind, *outcome in edges:
        states.setdefault(source, []).append(dict(event=event, to=dest))
        states.setdefault(dest, [])
        rules.append(dict(type=kind, event=event, to=dest,
                          **(dict(outcome=outcome[0]) if outcome else {})))
    steps = [dict(id=k, title=k.capitalize(), **(dict(next=v) if v else dict(kind="final")))
             for k, v in states.items()]
    node.update(id=folder.name, name=name, intent="Verify parallel checks and cancellation.",
                invariants=["Complete only after successful checks."],
                stateMachine=dict(initial=edges[0][0], steps=steps))
    (folder / "node.json").write_text(json.dumps(node, indent=2))
    return dict(owner=folder.name, events=rules)


parent = machine(root, "verification", [
    ("new", "checking", "start", "children.requested"),
    ("checking", "ready", "verified", "children.resolved", "success"),
    ("checking", "declined", "rejected", "children.resolved", "failure"),
    ("ready", "done", "finish", "workflow.completed"),
    ("declined", "failed", "fail", "workflow.failed"),
    ("checking", "stopping", "cancel", "workflow.cancel_requested"),
    ("stopping", "cancelled", "stop", "workflow.cancelled"),
])
branch = machine(child, "check", [
    ("waiting", "checked", "check", "timer.fired"),
    ("checked", "done", "accept", "workflow.completed"),
    ("checked", "failed", "decline", "workflow.failed"),
    ("waiting", "stopping", "cancel", "workflow.cancel_requested", "cancel"),
    ("waiting", "stopping", "interrupt", "workflow.cancel_requested", "interrupt"),
    ("stopping", "cancelled", "stop", "workflow.cancelled"),
])
parent["groups"] = [dict(key="checks", parallel=True, branches=[
    dict(**branch, item=item, definitionId=sys.argv[2]) for item in ("catalog", "pricing")
])]
pins = [dict(name="revision-order", version=i, source_sha256=sys.argv[i+2]) for i in (1, 2)]
mapping = dict(product=node["parent"], workflow=pins[1], revisions=pins[:1], stateMachine=parent)
(project / "mapping.json").write_text(json.dumps(mapping, indent=2))
