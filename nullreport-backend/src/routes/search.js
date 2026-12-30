import { authenticate } from '../middleware/auth.js'

export default async function searchRoutes(fastify) {

  // GET /api/search?q=query - Search across reports, finding templates, report templates
  fastify.get('/', { preHandler: authenticate }, async (request) => {
    const q = (request.query.q || '').trim()

    if (!q) {
      // Return recent reports and findings only
      const [reports, findings] = await Promise.all([
        fastify.prisma.report.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 3,
          include: { findings: { select: { severity: true } } }
        }),
        fastify.prisma.finding.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 3,
          include: { report: { select: { id: true, title: true } } }
        }),
      ])

      return {
        reports: reports.map(transformReport),
        findings: findings.map(transformFinding),
        findingTemplates: [],
        reportTemplates: [],
      }
    }

    const [reports, findings, findingTemplates, reportTemplates] = await Promise.all([
      fastify.prisma.report.findMany({
        where: {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { clientName: { contains: q, mode: 'insensitive' } },
          ]
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        include: { findings: { select: { severity: true } } }
      }),
      fastify.prisma.finding.findMany({
        where: {
          title: { contains: q, mode: 'insensitive' },
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        include: { report: { select: { id: true, title: true } } }
      }),
      fastify.prisma.findingTemplate.findMany({
        where: {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { category: { contains: q, mode: 'insensitive' } },
          ]
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      fastify.prisma.reportTemplate.findMany({
        where: {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ]
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
    ])

    return {
      reports: reports.map(transformReport),
      findings: findings.map(transformFinding),
      findingTemplates: findingTemplates.map(transformFindingTemplate),
      reportTemplates: reportTemplates.map(transformReportTemplate),
    }
  })
}

function transformReport(r) {
  const counts = {}
  r.findings.forEach(f => {
    counts[f.severity] = (counts[f.severity] || 0) + 1
  })

  return {
    id: r.id,
    title: r.title,
    client: r.clientName,
    status: r.status,
    updatedAt: r.updatedAt,
    findingCount: r.findings.length,
    findings: counts,
  }
}

function transformFinding(f) {
  return {
    id: f.id,
    title: f.title,
    severity: f.severity,
    reportId: f.report.id,
    reportTitle: f.report.title,
  }
}

function transformFindingTemplate(t) {
  return {
    id: t.id,
    title: t.title,
    category: t.category,
  }
}

function transformReportTemplate(t) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
  }
}
