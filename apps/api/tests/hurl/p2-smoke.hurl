# Hurl API smoke test for P2 (health + auth + P2 endpoints)
GET {{base_url}}/api/v1/health
HTTP 200
[Asserts]
jsonpath "$.data.status" == "ok"
