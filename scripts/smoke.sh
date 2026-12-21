#!/usr/bin/env bash
set -euo pipefail
base=${API_ORIGIN:-http://127.0.0.1:8080}/api/v1
curl -fsS "$base/health" | jq -e '.status=="UP"'
request() { curl -fsS -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' "$@"; }
id=smoke-$(date +%s)
request -d "$(jq -c --arg id "$id" '{id:$id,source:.reference,family:$id}' scenarios/0.json)" "$base/policies" >/dev/null
request -d '{}' "$base/policies/$id/validate" >/dev/null
job=$(request -d "$(jq -c '{initial,seed:73,limit:100,ceiling:5000}' scenarios/0.json)" "$base/policies/$id/verify" | jq -r .id)
waitjob() {
  for i in {1..90}; do
    state=$(request "$base/jobs/$1" | jq -r .state)
    if [[ "$state" == SUCCEEDED ]]; then return 0; fi
    if [[ "$state" == DEAD ]]; then return 1; fi
    sleep 1
  done
  return 1
}
waitjob "$job"
request -d '{}' "$base/policies/$id/publish" | jq -e '.state=="PUBLISHED"'
receipt=$(jq -cn --arg id "$id" '{id:$id,store:"BOM",at:"2027-01-01T00:00:00Z",member:false,items:"MANGO:2",observed:24900,book:"v1",policy:$id}')
job=$(request -d "$receipt" "$base/receipts" | jq -r '.[0].jobId')
waitjob "$job"
request -d "$receipt" "$base/receipts" | jq -e '.[0].duplicate'
request "$base/reconciliation/cases" | jq -e --arg id "$id" 'any(.[]; .id==$id and .expected==25000)'
