GET {{base_url}}/api/v1/health
HTTP 200
[Asserts]
header "X-Request-Id" exists
jsonpath "$.data.status" == "ok"
jsonpath "$.data.database" == "ok"
jsonpath "$.data.cache" == "ok"
