import { describe, it, expect, vi, afterAll } from 'vitest'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import fs from 'fs'
import os from 'os'
import path from 'path'

// Bypass auth for the route test.
vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async () => {},
  requireRole: () => async (request) => { request.user = { id: 'admin1', role: 'admin' } },
}))

// The route resolves its templates folder from DATA_DIR at import time, so
// point it at a throwaway folder before loading it.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nullreport-templates-test-'))
const prevDataDir = process.env.DATA_DIR
process.env.DATA_DIR = dataDir
const { default: reportTemplatesRoutes } = await import('../../src/routes/reportTemplates.js')

afterAll(() => {
  if (prevDataDir === undefined) delete process.env.DATA_DIR
  else process.env.DATA_DIR = prevDataDir
  fs.rmSync(dataDir, { recursive: true, force: true })
})

const fixture = [
  { id: 'a', title: 'Zebra',  description: '', createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), user: { name: 'A' } },
  { id: 'b', title: 'Alpha',  description: '', createdAt: new Date('2026-02-01'), updatedAt: new Date('2026-02-01'), user: { name: 'B' } },
  { id: 'c', title: 'Middle', description: '', createdAt: new Date('2026-03-01'), updatedAt: new Date('2026-03-01'), user: { name: 'C' } },
]

function buildApp(multipartOptions) {
  const calls = { created: [] }
  const app = Fastify()
  app.register(multipart, multipartOptions)
  app.decorate('prisma', {
    reportTemplate: {
      findMany: async (args) => { calls.findMany = args; return fixture },
      create: async ({ data }) => {
        const row = { id: `t${calls.created.length + 1}`, createdAt: new Date(), ...data }
        calls.created.push(row)
        return row
      },
    },
  })
  app.register(reportTemplatesRoutes, { prefix: '/api/templates/reports' })
  return { app, calls }
}

async function listTemplates(app) {
  const res = await app.inject({ method: 'GET', url: '/api/templates/reports' })
  return res.json()
}

// Minimal multipart/form-data body with a title field and one .docx file.
function docxUpload(title, fileBytes = Buffer.from('PK fake docx bytes')) {
  const boundary = '----nullreporttest'
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="title"\r\n\r\n' +
      `${title}\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${title}.docx"\r\n` +
      'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n'
    ),
    fileBytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  return {
    method: 'POST',
    url: '/api/templates/reports',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: body,
  }
}

describe('GET /templates/reports', () => {
  it('orders by createdAt (oldest first), not alphabetically, and never truncates', async () => {
    const { app, calls } = buildApp()
    const body = await listTemplates(app)
    expect(calls.findMany.orderBy).toEqual({ createdAt: 'asc' })
    expect(calls.findMany.take).toBeUndefined() // return all of them
    expect(body).toHaveLength(3)
    expect(body.map(t => t.id)).toEqual(['a', 'b', 'c'])
  })

  it('returns every template as usable (no inactive flag on any of them)', async () => {
    const body = await listTemplates(buildApp().app)
    for (const t of body) expect(t).not.toHaveProperty('active')
  })
})

describe('POST /templates/reports', () => {
  it('accepts more than one uploaded template', async () => {
    const { app, calls } = buildApp()
    for (const title of ['First', 'Second', 'Third']) {
      const res = await app.inject(docxUpload(title))
      expect(res.statusCode, title).toBe(200)
      expect(res.json().title).toBe(title)
    }
    expect(calls.created.map(t => t.title)).toEqual(['First', 'Second', 'Third'])
    const saved = fs.readdirSync(path.join(dataDir, 'templates')).filter(f => f.endsWith('.docx'))
    expect(saved).toHaveLength(3)
  })

  it('accepts a template above the 5MB global upload limit, up to 10MB', async () => {
    // Same global limit as src/index.js (sized for editor images).
    const { app, calls } = buildApp({ limits: { fileSize: 5 * 1024 * 1024 } })
    const sevenMb = Buffer.alloc(7 * 1024 * 1024, 0x41)
    const res = await app.inject(docxUpload('Big', sevenMb))
    expect(res.statusCode).toBe(200)
    expect(calls.created.map(t => t.title)).toEqual(['Big'])
  })

  it('still rejects a template over 10MB', async () => {
    const { app, calls } = buildApp({ limits: { fileSize: 5 * 1024 * 1024 } })
    const elevenMb = Buffer.alloc(11 * 1024 * 1024, 0x41)
    const res = await app.inject(docxUpload('Huge', elevenMb))
    expect(res.statusCode).toBeGreaterThanOrEqual(400)
    expect(calls.created).toHaveLength(0)
  })
})
