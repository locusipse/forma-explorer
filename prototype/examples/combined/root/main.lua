local mode = json.decode(workflow.input()).mode
local routes = {
  empty = {},
  direct = {"direct"},
  mixed = {"verify", "direct", "verify"},
  fail = {"verify", "direct", "verify"},
  cancel = {"verify", "direct", "verify"}
}
local lines = routes[mode]
if not lines then
  return workflow.fail(json.encode({code = "bad_mode", message = "Unsupported route"}))
end
for i, route in ipairs(lines) do
  local prefix = "lines/" .. i .. "/"
  if route == "direct" then
    workflow.sleep(prefix .. "route/direct/approve", 1000)
  else
    local items = {}
    for _, key in ipairs({"catalog", "pricing"}) do
      local outcome = mode == "fail" and i == 3 and key == "pricing" and "fail" or "pass"
      table.insert(items, {key = key, input = json.encode({name = key, mode = outcome})})
    end
    local checks = workflow.children(prefix .. "route/verify/checks", {
      workflow = "line-check", items = items, concurrency = 2, on_failure = "collect_all"
    })
    if checks.succeeded ~= 2 then
      return workflow.fail(json.encode({code = "line_failed", message = "Both checks must pass"}))
    end
  end
  workflow.sleep(prefix .. "record", 700)
end
workflow.sleep("finalize", 1500)
return workflow.complete(json.encode({lines = #lines}))
