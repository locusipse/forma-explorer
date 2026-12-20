local job = json.decode(workflow.input())
if job.name == "catalog" then
  workflow.sleep("catalog-check", 4000)
else
  local items = {}
  for _, key in ipairs({"tax", "discount"}) do
    table.insert(items, {key = key, input = json.encode({name = key, mode = job.mode})})
  end
  local result = workflow.children("quote", {
    workflow = "order-leaf", items = items, concurrency = 2, on_failure = "collect_all"
  })
  if result.succeeded ~= 2 then
    return workflow.fail(json.encode({code = "quote_failed", message = "Price check failed"}))
  end
end
return workflow.complete(json.encode({passed = true}))
