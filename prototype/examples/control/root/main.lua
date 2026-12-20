local mode = json.decode(workflow.input()).mode
local counts = { standard = 0, single = 1, review = 3, fail = 3, cancel = 3 }
local count = counts[mode]
if not count then
  return workflow.fail(json.encode({ code = "bad_mode", message = "Unsupported order mode" }))
end
if mode == "standard" then
  workflow.sleep("route/standard/approve", 1200)
else
  workflow.sleep("route/review/assess", 1200)
end
for i = 1, count do
  local key = "lines/" .. i .. "/"
  workflow.sleep(key .. "inspect", 1200)
  if mode == "fail" and i == 2 then
    return workflow.fail(json.encode({ code = "line_failed", message = "Line check failed" }))
  end
  workflow.sleep(key .. "record", 900)
end
workflow.sleep("finalize", 1200)
return workflow.complete(json.encode({ verified = true, lines = count }))
