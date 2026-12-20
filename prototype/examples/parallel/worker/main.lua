local name=json.decode(workflow.input()).name
if name ~= "catalog" and name ~= "pricing" then return workflow.fail(json.encode({ code="unknown_item" })) end
local result,err=workflow.try_activity("check-"..name,"centurion.check@1",
 json.encode({name=name,argv={"sh","check.sh",name},deadline_ms=5000}),
 {attempt_timeout_ms=1000,retry={max_attempts=3,initial_ms=150,backoff=2,max_ms=1000}})
if not result then return workflow.fail(err) end
if not json.decode(result).passed then return workflow.fail(json.encode({code="bad_check"})) end
return workflow.complete(json.encode({passed=true}))
