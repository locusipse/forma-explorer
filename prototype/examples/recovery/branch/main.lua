local job = json.decode(workflow.input())
if job.name == "catalog" then
  workflow.sleep("catalog", 1600)
elseif job.name == "pricing" then
  local behavior = job.mode == "normal" and "pass" or (job.mode == "retry" and "transient" or "timeout")
  local function check(key, action, attempts)
    local delay = job.mode == "cancel" and 8000 or 300
    local result = workflow.try_activity(key, "centurion.check@1",
      json.encode({name=key, argv={"check-line", action, job.token}, deadline_ms=5000}),
      {attempt_timeout_ms=1000, retry={max_attempts=attempts, initial_ms=delay, max_ms=delay, backoff=1}})
    return result and json.decode(result).passed
  end
  if not check("pricing", behavior, 2) then
    local backup = job.mode == "exhaust" and "timeout" or "pass"
    if not check("pricing-backup", backup, 1) then
      return workflow.fail(json.encode({code="price_unavailable", message="Price checks failed"}))
    end
  end
else
  return workflow.fail(json.encode({code="invalid_item", message="Unknown check"}))
end
return workflow.complete(json.encode({passed=true}))
