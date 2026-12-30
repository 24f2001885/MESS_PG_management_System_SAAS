GET {{base_url}}/api/v1/health
HTTP 200
[Asserts]
jsonpath "$.data.status" == "ok"

GET {{base_url}}/api/v1/users/me
HTTP 401
[Asserts]
jsonpath "$.error.code" == "UNAUTHORIZED"
jsonpath "$.error.request_id" exists
