"""Build a separate comparison project without editing the resume example."""
from pathlib import Path
import json
import shutil
import sys

here = Path(__file__).resolve().parent
source = here.parent / "resume"
project = Path(sys.argv[1])
mapping = json.loads((source / "mapping.json").read_text())
owner = "SYS-01a294b6-0e73-733e-857d-341fe87d3802"
shutil.copytree(source / "graph", project / "graph")
path = project / "graph" / owner / "node.json"
node = json.loads(path.read_text())
node["stateMachine"] = json.loads((here / "machine.json").read_text())
path.write_text(json.dumps(node, indent=2) + "\n")
mapping["stateMachine"] = dict(owner=owner, events=json.loads((here / "events.json").read_text()))
del mapping["graph"]
(project / "mapping.json").write_text(json.dumps(mapping, indent=2) + "\n")
