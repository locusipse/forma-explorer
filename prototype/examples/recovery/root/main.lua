local job = json.decode(workflow.input())
local modes = { normal=true, recover=true, exhaust=true, cancel=true }
if not modes[job.mode] then
  return workflow.fail(json.encode({code="invalid_mode", message="Unknown mode"}))
end
for i, route in ipairs({"verify","direct","verify"}) do
  local prefix = "lines/" .. i .. "/"
  if route == "direct" then
    local function approve(key, behavior, attempts)
      local result = workflow.try_activity(prefix .. "route/direct/" .. key, "centurion.check@1",
        json.encode({name=key, argv={"check-line", behavior, job.token}, deadline_ms=5000}),
        {attempt_timeout_ms=1000, retry={max_attempts=attempts, initial_ms=300, max_ms=300, backoff=1}})
      return result and json.decode(result).passed
    end
    if not approve("approve", job.mode == "normal" and "pass" or "timeout", 2)
      and not approve("approve-backup", "pass", 1) then
      return workflow.fail(json.encode({code="approval_failed", message="Approval failed"}))
    end
  else
    local items = {}
    local mode = job.mode
    if i == 1 and mode ~= "normal" and mode ~= "cancel" then mode = "retry" end
    for _, name in ipairs({"catalog","pricing"}) do
      table.insert(items,{key=name,input=json.encode({name=name,mode=mode,token=job.token})})
    end
    local group = workflow.children(prefix .. "route/verify/checks", {
      workflow="recovery-check",items=items,concurrency=2,on_failure="collect_all"
    })
    if group.succeeded ~= 2 then
      return workflow.fail(json.encode({code="line_failed", message="Both checks must pass"}))
    end
  end
  workflow.sleep(prefix .. "record", 400)
end
workflow.sleep("finalize", 800)
return workflow.complete(json.encode({lines=3}))
