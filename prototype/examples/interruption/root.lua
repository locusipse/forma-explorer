local mode = json.decode(workflow.input()).mode
if mode ~= "normal" and mode ~= "cancel" and mode ~= "failure" then
  return workflow.fail(json.encode({code="invalid_mode", message="Unknown check"}))
end
local items = {}
for _,name in ipairs({"catalog","pricing"}) do
  table.insert(items,{key=name,input=json.encode({name=name,mode=mode})})
end
local result = workflow.children("checks", {
  workflow="revision-check@1", items=items, concurrency=2, on_failure="collect_all"
})
if result.succeeded ~= 2 then
  return workflow.fail(json.encode({code="declined", message="Verification incomplete"}))
end
return workflow.complete(json.encode({verified=true}))
