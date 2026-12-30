import { authenticate } from '../middleware/auth.js'

export default async function usersSelfRoutes(fastify) {
  // GET /api/users/assignable: every user eligible for report assignment
  // (admins and editors)
  fastify.get('/assignable', { preHandler: authenticate }, async () => {
    const users = await fastify.prisma.user.findMany({
      where: { role: { in: ['admin', 'editor'] } },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' }
    })
    return users
  })
}
