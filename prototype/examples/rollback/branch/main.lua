local job = json.decode(workflow.input())
local fail = job.mode == "partial" and job.name == "pricing"
local result = workflow.try_activity("reserve", "centurion.check@1",
  json.encode({name=job.name,argv={"check-line",fail and "timeout" or "reserve",job.token,job.name},deadline_ms=5000}),
  {attempt_timeout_ms=1500,retry={max_attempts=1}})
if not result or not json.decode(result).passed then
  return workflow.fail(json.encode({code="reservation_failed",message=job.name}))
end
return workflow.complete(json.encode({reserved=job.name}))
