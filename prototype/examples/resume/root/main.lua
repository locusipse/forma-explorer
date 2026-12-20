local job = json.decode(workflow.input())
local modes = {normal=true, partial=true, late=true, transient=true, manual=true, stuck=true}
if not modes[job.mode] then
  return workflow.fail(json.encode({code="invalid_mode", message="Unknown mode"}))
end
local function check(key, action, item, attempts)
  local result = workflow.try_activity(key, "centurion.check@1",
    json.encode({name=item,argv={"check-line",action,job.token,item},deadline_ms=5000}),
    {attempt_timeout_ms=1500,retry={max_attempts=attempts or 1, initial_ms=500, max_ms=500, backoff=1}})
  return result and json.decode(result).passed
end
local stack = {}
local function register(path, item)
  table.insert(stack,{path=path,item=item})
end
local function rollback(reason)
  local outstanding = {}
  for i=#stack,1,-1 do
    local step = stack[i]
    local key = "rollback/" .. step.path .. "/release"
    local action = "release"
    if step.item == "catalog" then
      if job.mode == "transient" then action = "transient"
      elseif job.mode == "manual" or job.mode == "stuck" then action = "timeout" end
    end
    if not check(key,action,step.item,2) then
      local request = json.encode({version=1,type="approval",
        prompt="Retry release of " .. step.item .. " once? Reject to leave this hold outstanding and continue cleanup."})
      local decision = json.decode(workflow.interact(key .. "/review",request))
      local retry = job.mode == "stuck" and "timeout" or "release"
      if decision ~= "approve" or not check(key .. "/resume",retry,step.item) then
        table.insert(outstanding,step.item)
      end
    end
  end
  return workflow.fail(json.encode({code=reason,message="Order failed",outstanding=outstanding}))
end
if not check("order","reserve","order") then return rollback("order_failed") end
register("order","order")
local names = {"catalog","pricing"}
local items = {}
for i,name in ipairs(names) do
  items[i]={key=name,input=json.encode({mode=job.mode,name=name,token=job.token})}
end
workflow.children("holds",{workflow="resume-check@1",items=items,concurrency=2,on_failure="collect_all"})
local failed = false
for _,name in ipairs(names) do
  local status = workflow.child_result("holds",name)
  if status == "completed" then register("holds/" .. name .. "/reserve",name)
  else failed = true end
end
if failed then return rollback("branch_failed") end
if not check("commit",job.mode == "normal" and "commit" or "timeout","commit") then
  return rollback("commit_failed")
end
return workflow.complete(json.encode({committed=true}))
