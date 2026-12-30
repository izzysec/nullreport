#!/usr/bin/env python3
"""Fills the demo report's sections, findings and metadata via the API.

Usage: _demo_content.py BASE_URL TOKEN REPORT_ID TEMPLATE_ID

Content mirrors nullreport-backend/src/lib/seedDemoTemplate.js so the live demo
and the seeded demo are identical.
"""
import json
import sys
import time
import urllib.request

BASE, TOKEN, RPT, TPL = sys.argv[1:5]


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    req.add_header("Cookie", "token=" + TOKEN)
    with urllib.request.urlopen(req) as r:
        raw = r.read().decode()
    return json.loads(raw) if raw else None


SECTIONS = {
    "Executive Summary":
        '<h2>Engagement overview</h2>'
        '<p>Acme Corporation engaged NullReport to perform a <strong>black-box web '
        'application assessment</strong> of its customer portal. Testing ran over two '
        'weeks and focused on the authentication, session, and data-access layers.</p>'
        '<p>We identified issues ranging from <span style="color:#C00000">critical</span> '
        'to medium severity. The most serious finding allows full account takeover via '
        'an insecure password-reset flow.</p>'
        '<ul><li>Three issues require prompt attention</li>'
        '<li>Overall security posture: <em>needs improvement</em></li></ul>',
    "Scope":
        '<p>The following assets were in scope for this engagement:</p>'
        '<ol><li>https://portal.acme.example</li>'
        '<li>https://api.acme.example</li>'
        '<li>Acme mobile API (staging)</li></ol>'
        '<p>Out of scope: production databases, social engineering, and physical security.</p>',
    "Methodology":
        '<p>Testing followed the <strong>OWASP Web Security Testing Guide</strong> and '
        'PTES, combining automated scanning with manual verification:</p>'
        '<ul><li>Reconnaissance and mapping of the application surface</li>'
        '<li>Authentication, session management and access-control testing</li>'
        '<li>Input-validation and injection testing</li>'
        '<li>Business-logic review</li></ul>'
        '<p>Every automated result was manually confirmed to remove false positives.</p>',
    "Findings Summary":
        '<p>Three findings were confirmed during the assessment. The table in the '
        'exported report lists each by severity; full detail follows in the next '
        'section.</p>',
    "Recommendations":
        '<p>We recommend the following, in priority order:</p>'
        '<ol><li>Replace the password-reset token mechanism (addresses the critical finding)</li>'
        '<li>Apply context-aware output encoding and a strict Content-Security-Policy</li>'
        '<li>Add rate limiting to all authentication endpoints</li></ol>'
        '<p>A retest is advised once remediation is complete.</p>',
}

FINDINGS = [
    {
        "title": "Account Takeover via Insecure Password Reset",
        "severity": "critical", "score": "9.1",
        "cvssVector": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N",
        "description":
            "<p>The password-reset token is generated from a predictable timestamp seed "
            "and is not bound to the requesting user. An attacker can request a reset for "
            "any account and derive a valid token.</p>",
        "details":
            "<p>Steps to reproduce:</p><ol><li>Request a password reset for the victim.</li>"
            "<li>Read the server time from the HTTP <code>Date</code> header.</li>"
            "<li>Brute-force the 4-digit token within the 60-second window.</li></ol>",
        "impact":
            "<p>Full account takeover of any user, including administrators, leading to "
            "unauthorized access to customer PII.</p>",
        "remediation":
            "<p>Use a cryptographically secure random token (at least 128 bits), bind it "
            "to the user with a short expiry, and invalidate it after a single use.</p>",
    },
    {
        "title": "Stored Cross-Site Scripting in Support Tickets",
        "severity": "high", "score": "7.4",
        "cvssVector": "CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N",
        "description":
            "<p>Ticket subject lines are rendered without output encoding in the support "
            "agent dashboard, allowing stored cross-site scripting.</p>",
        "details":
            "<p>The payload <code>&lt;img src=x onerror=alert(document.cookie)&gt;</code> "
            "in a ticket subject executes in the support agent’s session.</p>",
        "impact": "<p>Session theft and actions performed as a support agent.</p>",
        "remediation": "<p>Apply context-aware output encoding and a strict Content-Security-Policy.</p>",
    },
    {
        "title": "Missing Rate Limiting on Login",
        "severity": "medium", "score": "5.3",
        "cvssVector": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:N/A:N",
        "description": "<p>The login endpoint does not throttle repeated attempts.</p>",
        "details": "<p>Over 1,000 attempts per minute were accepted from a single IP address.</p>",
        "impact": "<p>Enables credential-stuffing and brute-force attacks against user accounts.</p>",
        "remediation": "<p>Add per-account and per-IP rate limiting with exponential backoff.</p>",
    },
]

# 1. sections -----------------------------------------------------------------
report = call("GET", f"/reports/{RPT}")
by_title = {s["title"]: s for s in report.get("sections", [])}
for title, content in SECTIONS.items():
    sec = by_title.get(title)
    if not sec:
        print(f"  ! no section '{title}' to fill")
        continue
    call("PUT", f"/reports/{RPT}/sections/{sec['id']}", {"content": content})
    print(f"  section filled: {title}")

# 2. findings -----------------------------------------------------------------
for i, f in enumerate(FINDINGS):
    body = dict(f)
    body["customFields"] = []
    body["order"] = i
    call("POST", f"/reports/{RPT}/findings", body)
    print(f"  finding added:  {f['title']}")

# 3. metadata values + status -------------------------------------------------
base = int(time.time() * 1000)
fields = [
    {"id": base, "name": "Assessment Date", "type": "date", "value": "2026-05-15"},
    {"id": base + 1, "name": "Report Version", "type": "text", "value": "1.0"},
    {"id": base + 2, "name": "Assessor", "type": "text", "value": "John Doe"},
]
call("PUT", f"/reports/{RPT}", {"fields": fields, "status": "complete"})
print("  metadata + status set")
