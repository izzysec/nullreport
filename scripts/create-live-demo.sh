#!/usr/bin/env bash
# Creates the showcase template + demo report in the RUNNING NullReport instance
# via the public API (through the nginx proxy on :3000), then exports it to
# verify. Idempotent-ish: skips creation if the named template/report exist.
set -euo pipefail

BASE="http://localhost:3000/api"
JAR="/tmp/nr_cookies.txt"
# Credentials come from the environment so no password is committed:
#   NR_USER=admin NR_PASS=yourpass bash scripts/create-live-demo.sh
USER="${NR_USER:-admin}"
PASS="${NR_PASS:?set NR_PASS to your admin password}"
SHOWCASE_DOCX="nullreport-backend/seed/templates/nullreport-templating-showcase.docx"
TEMPLATE_TITLE="Templating Showcase Template"
REPORT_TITLE="Example: Acme Corp Web App Pentest"
OUT_DOCX="scripts/.live-demo-export.docx"

jq_get() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }

echo "→ login as $USER"
curl -s -c "$JAR" -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"$USER\",\"password\":\"$PASS\"}" >/dev/null
# Extract the httpOnly token cookie (curl stores it as a #HttpOnly_ line).
TOKEN=$(awk -F'\t' '$6=="token"{print $7}' "$JAR")
[ -z "$TOKEN" ] && { echo "login failed (no token)"; exit 1; }

# --- showcase template (reuse if present) -----------------------------------
TPL_ID=$(curl -s -b "$JAR" "$BASE/templates/reports" | python3 -c "
import sys,json
d=json.load(sys.stdin)
print(next((t['id'] for t in d if t['title']=='$TEMPLATE_TITLE'),''))")

if [ -z "$TPL_ID" ]; then
  echo "→ uploading showcase template"
  TPL_ID=$(curl -s -b "$JAR" -X POST "$BASE/templates/reports" \
    -F "file=@$SHOWCASE_DOCX;type=application/vnd.openxmlformats-officedocument.wordprocessingml.document" \
    -F "title=$TEMPLATE_TITLE" \
    -F "description=Demonstrates every templating feature. Export the Acme demo report against it." \
    | jq_get "d['id']")
else
  echo "→ showcase template already exists ($TPL_ID)"
fi
echo "  template: $TPL_ID"

# --- demo report (skip if present) ------------------------------------------
RPT_ID=$(curl -s -b "$JAR" "$BASE/reports" | python3 -c "
import sys,json
d=json.load(sys.stdin).get('data',[])
print(next((r['id'] for r in d if r['title']=='$REPORT_TITLE'),''))")

if [ -n "$RPT_ID" ]; then
  echo "→ demo report already exists ($RPT_ID) - skipping create"
else
  echo "→ creating demo report"
  RPT_ID=$(curl -s -b "$JAR" -X POST "$BASE/reports" \
    -H 'Content-Type: application/json' \
    -d "{\"title\":\"$REPORT_TITLE\",\"client\":\"Acme Corporation\",\"templateId\":\"$TPL_ID\"}" \
    | jq_get "d['id']")
  echo "  report: $RPT_ID"

  echo "→ writing section content"
  python3 scripts/_demo_content.py "$BASE" "$TOKEN" "$RPT_ID" "$TPL_ID"
fi

echo "→ exporting demo report against showcase template"
curl -s -b "$JAR" "$BASE/reports/$RPT_ID/export?templateId=$TPL_ID" -o "$OUT_DOCX"
echo "  wrote $OUT_DOCX ($(wc -c < "$OUT_DOCX" | tr -d ' ') bytes)"
echo "DONE report=$RPT_ID template=$TPL_ID"
