local group = workflow.children("verify", {
  workflow = "verify-item",
  items = {
    { key = "catalog", input = json.encode({ name = "catalog" }) },
    { key = "pricing", input = json.encode({ name = "pricing" }) }
  },
  concurrency = 2, on_failure = "collect_all"
})
if group.failed ~= 0 then return workflow.fail(json.encode({ code="child_failed" })) end
for _,key in ipairs({"catalog","pricing"}) do
 local status, result = workflow.child_result("verify",key)
 if status ~= "completed" or not json.decode(result).passed then return workflow.fail(json.encode({ code="not_verified" })) end
end
return workflow.complete(json.encode({ verified=group.succeeded }))
