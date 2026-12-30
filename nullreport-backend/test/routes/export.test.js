import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import Fastify from 'fastify'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1', role: 'admin' } },
  requireReportAssignment: () => async (request) => { request.user = { id: 'u1', role: 'admin' } },
}))

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SEED_DOCX = path.join(__dirname, '../../seed/templates/nullreport-default.docx')

let exportRoutes
let DATA_DIR

beforeAll(async () => {
  // export.js reads DATA_DIR at module load, so point it at a temp dir holding
  // a real template file, then import.
  DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'nullreport-export-test-'))
  await fs.mkdir(path.join(DATA_DIR, 'templates'), { recursive: true })
  await fs.copyFile(SEED_DOCX, path.join(DATA_DIR, 'templates', 'tpl.docx'))
  process.env.DATA_DIR = DATA_DIR
  exportRoutes = (await import('../../src/routes/export.js')).default
})

afterAll(() => fs.rm(DATA_DIR, { recursive: true, force: true }))

const REPORT = {
  id: 'r1',
  title: 'Acme Assessment',
  clientName: 'Acme Corp',
  status: 'draft',
  templateId: 't1',
  createdBy: 'u1',
  metadata: JSON.stringify({ fields: [{ name: 'Assessment Date', value: '2026-06-01' }] }),
  sections: [{ title: 'Executive Summary', content: '<p>All clear.</p>', order: 1 }],
  findings: [{
    title: 'SQL Injection', severity: 'critical', cvssScore: '9.8',
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
    content: JSON.stringify({ description: '<p>Login form.</p>' }), order: 1,
  }],
}

function buildApp({ report = REPORT, template = { id: 't1', filePath: 'tpl.docx' }, calls = {} } = {}) {
  const app = Fastify()
  app.decorate('prisma', {
    report: { findUnique: async () => report },
    reportTemplate: {
      findUnique: async (args) => { calls.templateFindUnique = args; return template },
    },
    user: { findUnique: async () => ({ settings: '{}' }) },
  })
  app.register(exportRoutes, { prefix: '/api/reports' })
  return app
}

describe('GET /api/reports/:reportId/export', () => {
  it('renders the report through the real templater and returns a DOCX', async () => {
    const app = buildApp()
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('wordprocessingml')
    expect(res.headers['content-disposition']).toContain('Acme Assessment.docx')
    // A DOCX is a zip: first two bytes are "PK".
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK')
  })

  it('404s when the report does not exist', async () => {
    const app = buildApp({ report: null })
    const res = await app.inject({ method: 'GET', url: '/api/reports/nope/export' })
    expect(res.statusCode).toBe(404)
  })

  it('400s when the report has no template assigned', async () => {
    const app = buildApp({ report: { ...REPORT, templateId: null } })
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toContain('No template assigned')
  })

  it('400s when the template record was deleted', async () => {
    const app = buildApp({ template: null })
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toContain('Template not found')
  })

  it('404s when the template file is missing on disk', async () => {
    const app = buildApp({ template: { id: 't1', filePath: 'gone.docx' } })
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export' })
    expect(res.statusCode).toBe(404)
    expect(res.json().error).toContain('not found on disk')
  })

  it('lets ?templateId= override the report template', async () => {
    const calls = {}
    const app = buildApp({ calls })
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export?templateId=t2' })
    expect(res.statusCode).toBe(200)
    expect(calls.templateFindUnique.where.id).toBe('t2')
  })

  it('sanitizes weird characters out of the download filename', async () => {
    const app = buildApp({ report: { ...REPORT, title: 'Acme "Q2" <Report>!' } })
    const res = await app.inject({ method: 'GET', url: '/api/reports/r1/export' })
    expect(res.headers['content-disposition']).toBe('attachment; filename="Acme Q2 Report.docx"')
  })
})
