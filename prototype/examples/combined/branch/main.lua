local check = json.decode(workflow.input())
workflow.sleep(check.name, check.name == "catalog" and 1600 or 3600)
if check.mode == "fail" then
  return workflow.fail(json.encode({code = "pricing_failed", message = "Intentional pricing failure"}))
end
return workflow.complete(json.encode({passed = true}))
