"""Pin the mapping to the served diagram revision before collecting evidence."""
from pathlib import Path
import json
import sys

path = Path(sys.argv[1]) / "mapping.json"
graph = json.load(sys.stdin)
mapping = json.loads(path.read_text())
machine = graph["diagrams"][mapping["stateMachine"]["owner"]]["stateMachine"]
if machine != json.loads(Path(__file__).with_name("machine.json").read_text()):
    raise SystemExit("Served state machine differs from the example")
mapping["graph"] = graph["hash"]
path.write_text(json.dumps(mapping, indent=2) + "\n")
