local mode = json.decode(workflow.input()).mode
workflow.sleep("prepare", 1500)
local items = {}
for _, key in ipairs({"catalog", "pricing"}) do
  table.insert(items, {key = key, input = json.encode({name = key, mode = mode})})
end
local result = workflow.children("verify", {
  workflow = "mixed-branch", items = items, concurrency = 2, on_failure = "collect_all"
})
if result.succeeded ~= 2 then
  return workflow.fail(json.encode({code = "verification_failed", message = "A branch failed"}))
end
workflow.sleep("finalize", 1500)
return workflow.complete(json.encode({verified = true}))
