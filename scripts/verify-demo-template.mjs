// Renders the templating-showcase.docx through the real templater with demo
// data shaped exactly like export.js builds it, then writes a rendered sample
// so we can confirm the template is valid and every feature resolves.
//
//   node scripts/verify-demo-template.mjs
//
// Output: scripts/.demo-rendered.docx  (open in Word to eyeball the result)
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { render } = await import(
  path.join(process.cwd(), 'nullreport-templater/index.js')
);

const TEMPLATE = 'nullreport-backend/seed/templates/nullreport-templating-showcase.docx';
const OUT = 'scripts/.demo-rendered.docx';

// Rich HTML as the editor would emit it.
const execSummary =
  '<h2>Engagement overview</h2>' +
  '<p>Acme Corp engaged NullReport to perform a <strong>black-box web application ' +
  'assessment</strong> of its customer portal. Testing ran over two weeks and ' +
  'focused on the authentication, session, and data-access layers.</p>' +
  '<p>We identified issues ranging from <span style="color:#C00000">critical</span> ' +
  'to informational. The most serious finding allows account takeover via an ' +
  'insecure password-reset flow.</p>' +
  '<ul><li>3 issues require immediate attention</li>' +
  '<li>Overall security posture: <em>needs improvement</em></li></ul>';

const scope =
  '<p>The following assets were in scope:</p>' +
  '<ol><li>https://portal.acme.example</li>' +
  '<li>https://api.acme.example</li>' +
  '<li>Acme mobile API (staging)</li></ol>' +
  '<p>Out of scope: production databases, social engineering, and physical security.</p>';

const methodology =
  '<p>Testing followed the <strong>OWASP Web Security Testing Guide</strong> and PTES.</p>';
const findingsSummary =
  '<p>Three findings were confirmed during the assessment.</p>';
const recommendations =
  '<p>We recommend, in priority order:</p><ol><li>Replace the password-reset token mechanism</li></ol>';

const findings = [
  {
    title: 'Account Takeover via Insecure Password Reset',
    severity: 'critical',
    cvss_score: '9.1',
    cvss_vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N',
    description:
      '<p>The password-reset token is generated from a predictable timestamp seed and ' +
      'is not bound to the requesting user. An attacker can request a reset for any ' +
      'account and derive a valid token.</p>',
    details:
      '<p>Steps to reproduce:</p><ol><li>Request a password reset for the victim.</li>' +
      '<li>Capture the server time from the HTTP <code>Date</code> header.</li>' +
      '<li>Brute-force the 4-digit token within the 60-second window.</li></ol>',
    impact:
      '<p>Full account takeover of any user, including administrators, leading to ' +
      'unauthorized access to customer PII.</p>',
    remediation:
      '<p>Use a cryptographically secure random token (≥128 bits), bind it to the user ' +
      'and a short expiry, and invalidate after a single use.</p>',
  },
  {
    title: 'Stored Cross-Site Scripting in Support Tickets',
    severity: 'high',
    cvss_score: '7.4',
    cvss_vector: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N',
    description:
      '<p>Ticket subject lines are rendered without output encoding in the agent ' +
      'dashboard, allowing stored XSS.</p>',
    details:
      '<p>Payload <code>&lt;img src=x onerror=alert(document.cookie)&gt;</code> in the ' +
      'subject executes in the support agent’s session.</p>',
    impact: '<p>Session theft and actions performed as a support agent.</p>',
    remediation: '<p>Context-aware output encoding; apply a strict CSP.</p>',
  },
  {
    title: 'Missing Rate Limiting on Login',
    severity: 'medium',
    cvss_score: '5.3',
    cvss_vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:N/A:N',
    description: '<p>The login endpoint does not throttle repeated attempts.</p>',
    details: '<p>Over 1,000 attempts/minute were accepted from a single IP.</p>',
    impact: '<p>Enables credential-stuffing and brute-force attacks.</p>',
    remediation: '<p>Add per-account and per-IP rate limiting with exponential backoff.</p>',
  },
];

// Mirror export.js: attach a colour-coded severity badge to each finding.
const SEV_COLORS = {
  critical: '#EF4444', high: '#F97316', medium: '#EAB308', low: '#22C55E', info: '#3B82F6',
};
for (const f of findings) {
  const color = SEV_COLORS[f.severity] || '';
  const label = f.severity.toUpperCase();
  f.severity_badge = color
    ? `<p><span style="color:${color}"><strong>${label}</strong></span></p>`
    : `<p><strong>${label}</strong></p>`;
}

const data = {
  title: 'Acme Corp Web Application Penetration Test',
  client: 'Acme Corporation',
  status: 'final',
  assessment_date: '2026-05-15',
  report_version: '1.0',
  assessor: 'John Doe',
  sections: {
    executive_summary: execSummary,
    scope: scope,
    methodology: methodology,
    findings_summary: findingsSummary,
    recommendations: recommendations,
  },
  section_executive_summary: execSummary,
  section_scope: scope,
  section_methodology: methodology,
  section_findings_summary: findingsSummary,
  section_recommendations: recommendations,
  findings,
  total_findings: findings.length,
  critical_count: findings.filter((f) => f.severity === 'critical').length,
  high_count: findings.filter((f) => f.severity === 'high').length,
  medium_count: findings.filter((f) => f.severity === 'medium').length,
  low_count: findings.filter((f) => f.severity === 'low').length,
  info_count: findings.filter((f) => f.severity === 'info').length,
};

const buf = readFileSync(TEMPLATE);
const out = await render(buf, data);
writeFileSync(OUT, out);
console.log('rendered', OUT, '(' + out.length + ' bytes)');
