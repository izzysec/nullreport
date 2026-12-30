// Seeds starter content on first install so customers can create reports
// immediately and learn the templating system by example:
//
//   1. "Templating Showcase Template" - a DOCX that exercises every templating
//      feature, with grey notes explaining each one. Also fully usable as a
//      real template.
//   2. "Example: Acme Corp Web App Pentest" - a fully written demo report
//      (rich sections + three findings) wired to the showcase template, so a
//      new user can open it, see how a report is structured, and export it to
//      watch every feature fill in.
//
// Triggered once per install - from the auth route's register endpoint when the
// first user signs up. A marker file at ${DATA_DIR}/.seed-applied prevents
// re-runs, even if the customer later deletes the content (intentional deletion
// should stick).

import fs from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'
import { fileURLToPath } from 'url'
import { DEFAULT_FINDING_FIELDS } from '../defaults.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// In dev, DATA_DIR is unset and we fall back to <backend>/data. In Docker
// it's set to /data via the volume mount.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data')
const TEMPLATES_DIR = path.join(DATA_DIR, 'templates')
const MARKER_FILE = path.join(DATA_DIR, '.seed-applied')

const SEED_DIR = path.join(__dirname, '../../seed/templates')

// Tracked seed file inside the image.
const SHOWCASE_SOURCE = path.join(SEED_DIR, 'nullreport-templating-showcase.docx')

const SHOWCASE_TITLE = 'Templating Showcase Template'
const SHOWCASE_DESCRIPTION =
  'Demonstrates every templating feature: placeholders, filters, conditionals, ' +
  'rich sections, loops, tables, cross-references and bookmarks. Export the ' +
  '"Example: Acme Corp Web App Pentest" report against it to see them fill in.'

const DEMO_REPORT_TITLE = 'Example: Acme Corp Web App Pentest'
const DEMO_CLIENT = 'Acme Corporation'

async function exists(p) {
  try { await fs.access(p); return true } catch { return false }
}

// Copies a seed DOCX into the data dir and creates its ReportTemplate row.
async function seedTemplate(prisma, userId, source, title, description) {
  const filename = `${randomUUID()}.docx`
  await fs.copyFile(source, path.join(TEMPLATES_DIR, filename))
  return prisma.reportTemplate.create({
    data: { title, description, filePath: filename, createdBy: userId },
  })
}

// ---- demo report content ----------------------------------------------------
// Rich HTML is exactly what the editor emits. This pairs with the showcase
// template: exporting this report against it exercises every feature.

const execSummary =
  '<h2>Engagement overview</h2>' +
  '<p>Acme Corporation engaged NullReport to perform a <strong>black-box web ' +
  'application assessment</strong> of its customer portal. Testing ran over two ' +
  'weeks and focused on the authentication, session, and data-access layers.</p>' +
  '<p>We identified issues ranging from <span style="color:#C00000">critical</span> ' +
  'to medium severity. The most serious finding allows full account takeover via ' +
  'an insecure password-reset flow.</p>' +
  '<ul><li>Three issues require prompt attention</li>' +
  '<li>Overall security posture: <em>needs improvement</em></li></ul>'

const scope =
  '<p>The following assets were in scope for this engagement:</p>' +
  '<ol><li>https://portal.acme.example</li>' +
  '<li>https://api.acme.example</li>' +
  '<li>Acme mobile API (staging)</li></ol>' +
  '<p>Out of scope: production databases, social engineering, and physical security.</p>'

const methodology =
  '<p>Testing followed the <strong>OWASP Web Security Testing Guide</strong> and ' +
  'PTES, combining automated scanning with manual verification:</p>' +
  '<ul><li>Reconnaissance and mapping of the application surface</li>' +
  '<li>Authentication, session management and access-control testing</li>' +
  '<li>Input-validation and injection testing</li>' +
  '<li>Business-logic review</li></ul>' +
  '<p>Every automated result was manually confirmed to remove false positives.</p>'

const findingsSummary =
  '<p>Three findings were confirmed during the assessment. The table in the ' +
  'exported report lists each by severity; full detail follows in the next ' +
  'section.</p>'

const recommendations =
  '<p>We recommend the following, in priority order:</p>' +
  '<ol><li>Replace the password-reset token mechanism (addresses the critical finding)</li>' +
  '<li>Apply context-aware output encoding and a strict Content-Security-Policy</li>' +
  '<li>Add rate limiting to all authentication endpoints</li></ol>' +
  '<p>A retest is advised once remediation is complete.</p>'

const SECTIONS = [
  { title: 'Executive Summary', content: execSummary, order: 0 },
  { title: 'Scope', content: scope, order: 1 },
  { title: 'Methodology', content: methodology, order: 2 },
  { title: 'Findings Summary', content: findingsSummary, order: 3 },
  { title: 'Recommendations', content: recommendations, order: 4 },
]

const FINDINGS = [
  {
    title: 'Account Takeover via Insecure Password Reset',
    severity: 'critical',
    cvssScore: '9.1',
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N',
    order: 0,
    content: {
      description:
        '<p>The password-reset token is generated from a predictable timestamp seed ' +
        'and is not bound to the requesting user. An attacker can request a reset for ' +
        'any account and derive a valid token.</p>',
      details:
        '<p>Steps to reproduce:</p><ol><li>Request a password reset for the victim.</li>' +
        '<li>Read the server time from the HTTP <code>Date</code> header.</li>' +
        '<li>Brute-force the 4-digit token within the 60-second window.</li></ol>',
      impact:
        '<p>Full account takeover of any user, including administrators, leading to ' +
        'unauthorized access to customer PII.</p>',
      remediation:
        '<p>Use a cryptographically secure random token (at least 128 bits), bind it ' +
        'to the user with a short expiry, and invalidate it after a single use.</p>',
      customFields: [],
    },
  },
  {
    title: 'Stored Cross-Site Scripting in Support Tickets',
    severity: 'high',
    cvssScore: '7.4',
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:C/C:L/I:L/A:N',
    order: 1,
    content: {
      description:
        '<p>Ticket subject lines are rendered without output encoding in the support ' +
        'agent dashboard, allowing stored cross-site scripting.</p>',
      details:
        '<p>The payload <code>&lt;img src=x onerror=alert(document.cookie)&gt;</code> ' +
        'in a ticket subject executes in the support agent’s session.</p>',
      impact: '<p>Session theft and actions performed as a support agent.</p>',
      remediation: '<p>Apply context-aware output encoding and a strict Content-Security-Policy.</p>',
      customFields: [],
    },
  },
  {
    title: 'Missing Rate Limiting on Login',
    severity: 'medium',
    cvssScore: '5.3',
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:N/A:N',
    order: 2,
    content: {
      description: '<p>The login endpoint does not throttle repeated attempts.</p>',
      details: '<p>Over 1,000 attempts per minute were accepted from a single IP address.</p>',
      impact: '<p>Enables credential-stuffing and brute-force attacks against user accounts.</p>',
      remediation: '<p>Add per-account and per-IP rate limiting with exponential backoff.</p>',
      customFields: [],
    },
  },
]

async function seedDemoReport(prisma, userId, templateId) {
  const baseId = Date.now()
  const metadataFields = [
    { id: baseId, name: 'Assessment Date', type: 'date', value: '2026-05-15' },
    { id: baseId + 1, name: 'Report Version', type: 'text', value: '1.0' },
    { id: baseId + 2, name: 'Assessor', type: 'text', value: 'John Doe' },
  ]

  const report = await prisma.report.create({
    data: {
      title: DEMO_REPORT_TITLE,
      clientName: DEMO_CLIENT,
      status: 'complete',
      metadata: JSON.stringify({ fields: metadataFields, findingFields: DEFAULT_FINDING_FIELDS }),
      createdBy: userId,
      templateId,
      assignees: { connect: { id: userId } },
    },
  })

  await prisma.section.createMany({
    data: SECTIONS.map((s) => ({
      reportId: report.id,
      title: s.title,
      content: s.content,
      order: s.order,
    })),
  })

  await prisma.finding.createMany({
    data: FINDINGS.map((f) => ({
      reportId: report.id,
      title: f.title,
      severity: f.severity,
      cvssScore: f.cvssScore,
      cvssVector: f.cvssVector,
      order: f.order,
      content: JSON.stringify(f.content),
    })),
  })

  return report
}

export async function seedDemoTemplateForUser(prisma, userId, logger = console) {
  if (await exists(MARKER_FILE)) {
    return { seeded: false, reason: 'already-applied' }
  }

  if (!(await exists(SHOWCASE_SOURCE))) {
    logger.warn?.('[seed] no showcase template at ' + SHOWCASE_SOURCE + ', skipping')
    return { seeded: false, reason: 'no-source' }
  }

  try {
    await fs.mkdir(TEMPLATES_DIR, { recursive: true })

    // Seed one template (the showcase, which is also fully usable) and one
    // matched demo report. No separate blank starter template.
    const showcase = await seedTemplate(
      prisma, userId, SHOWCASE_SOURCE, SHOWCASE_TITLE, SHOWCASE_DESCRIPTION
    )
    await seedDemoReport(prisma, userId, showcase.id)

    // Write marker LAST so a partial failure above leaves the seed
    // re-runnable on next register attempt.
    await fs.writeFile(MARKER_FILE, new Date().toISOString())

    logger.info?.(`[seed] showcase template and demo report seeded for user ${userId}`)
    return { seeded: true }
  } catch (err) {
    logger.error?.(`[seed] failed to seed starter content: ${err.message}`)
    return { seeded: false, reason: 'error', error: err.message }
  }
}
