local task = json.decode(workflow.input())
local slow = task.name == "pricing"
workflow.sleep("check", slow and (task.mode == "cancel" and 30000 or 1800) or 350)
if task.mode == "failure" and not slow then
  return workflow.fail(json.encode({code="declined", message="Catalog declined"}))
end
return workflow.complete(json.encode({verified=true}))
