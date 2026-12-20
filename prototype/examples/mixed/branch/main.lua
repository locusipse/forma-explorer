local job = json.decode(workflow.input())
if job.name == "catalog" then
  workflow.sleep("catalog-check", 4000)
else
  workflow.sleep("load", 1000)
  local items = {}
  for _, key in ipairs({"tax", "discount"}) do
    table.insert(items, {key = key, input = json.encode({name = key, mode = job.mode})})
  end
  local result = workflow.children("quote", {
    workflow = "mixed-leaf", items = items, concurrency = 2, on_failure = "collect_all"
  })
  if result.succeeded ~= 2 then
    return workflow.fail(json.encode({code = "quote_failed", message = "Price check failed"}))
  end
  workflow.sleep("publish", 1000)
end
return workflow.complete(json.encode({passed = true}))
