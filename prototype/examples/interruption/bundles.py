"""Generate two versions differing only in the group failure policy."""
from pathlib import Path
import json
import sys

here = Path(__file__).resolve().parent
for folder, name, version in [("child", "revision-check", 1),
                              ("first", "revision-order", 1),
                              ("second", "revision-order", 2)]:
    target = Path(sys.argv[1]) / folder
    target.mkdir()
    bundle = json.loads((here.parent / "live/root/bundle.json").read_text())
    bundle.update(name=name, version=version)
    child = folder == "child"
    if child:
        bundle["input_contract"]["required"]["name"] = "string"
    code = (here / ("child.lua" if child else "root.lua")).read_text()
    if version == 2:
        code = code.replace("collect_all", "fail_fast")
    (target / "main.lua").write_text(code)
    (target / "bundle.json").write_text(json.dumps(bundle, indent=2))
