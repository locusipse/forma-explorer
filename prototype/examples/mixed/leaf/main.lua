local job = json.decode(workflow.input())
workflow.sleep(job.name, job.name == "tax" and 3000 or 6000)
if job.mode == "fail" and job.name == "tax" then
  return workflow.fail(json.encode({code = "tax_failed", message = "Intentional failure"}))
end
return workflow.complete(json.encode({passed = true}))
