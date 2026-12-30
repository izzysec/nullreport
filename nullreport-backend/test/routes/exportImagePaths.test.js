import { describe, it, expect, beforeAll } from 'vitest'
import path from 'path'
import os from 'os'

// resolveImageUrls reads DATA_DIR at module load, so set it before importing.
let resolveImageUrls
const DATA_DIR = path.join(os.tmpdir(), 'nullreport-export-paths-test')
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')

beforeAll(async () => {
  process.env.DATA_DIR = DATA_DIR
  ;({ resolveImageUrls } = await import('../../src/routes/export.js'))
})

describe('resolveImageUrls containment', () => {
  it('resolves a normal upload URL to a path inside UPLOADS_DIR', () => {
    const html = '<img src="/api/uploads/r1/shot.png">'
    const out = resolveImageUrls(html, 'r1')
    expect(out).toContain(path.join(UPLOADS_DIR, 'r1', 'shot.png'))
  })

  it('leaves a .. traversal URL unresolved so the templater drops it', () => {
    const html = '<img src="/api/uploads/../.seed-applied">'
    const out = resolveImageUrls(html, 'r1')
    expect(out).toBe(html) // unchanged: no disk path is produced
  })

  it('leaves a .. filename unresolved', () => {
    const html = '<img src="/api/uploads/r1/..">'
    expect(resolveImageUrls(html, 'r1')).toBe(html)
  })
})
