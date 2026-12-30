import bcrypt from 'bcrypt'
import { requireRole } from '../middleware/auth.js'

export default async function usersRoutes(fastify) {
  const adminOnly = requireRole('admin')

  // GET /api/users — list all users (exclude passwords)
  fastify.get('/users', { preHandler: adminOnly }, async (request, reply) => {
    const users = await fastify.prisma.user.findMany({
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    })
    return users
  })

  // POST /api/users — create user
  fastify.post('/users', { preHandler: adminOnly }, async (request, reply) => {
    const { username, password, name, role } = request.body

    if (!username || !password || !name || !role) {
      return reply.status(400).send({ error: 'Username, password, name, and role are required' })
    }

    if (username.trim().length < 2 || username.trim().length > 30) {
      return reply.status(400).send({ error: 'Username must be 2-30 characters' })
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(username.trim())) {
      return reply.status(400).send({ error: 'Username can only contain letters, numbers, underscores, dots, and hyphens' })
    }

    if (password.length < 6) {
      return reply.status(400).send({ error: 'Password must be at least 6 characters' })
    }

    if (name.trim().length > 50) {
      return reply.status(400).send({ error: 'Name must be 50 characters or less' })
    }

    if (!['admin', 'editor', 'viewer'].includes(role)) {
      return reply.status(400).send({ error: 'Role must be admin, editor, or viewer' })
    }

    // Check username uniqueness
    const existing = await fastify.prisma.user.findUnique({
      where: { username: username.trim().toLowerCase() },
    })
    if (existing) {
      return reply.status(409).send({ error: 'Username already exists' })
    }

    // Copy settings from the admin creating the user
    const adminUser = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true },
    })

    const hashedPassword = await bcrypt.hash(password, 10)

    const user = await fastify.prisma.user.create({
      data: {
        username: username.trim().toLowerCase(),
        password: hashedPassword,
        name: name.trim(),
        role,
        mustChangePassword: true,
        settings: adminUser?.settings || '{}',
      },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        createdAt: true,
      },
    })

    return reply.status(201).send(user)
  })

  // PUT /api/users/:id — update user (name, role)
  fastify.put('/users/:id', { preHandler: adminOnly }, async (request, reply) => {
    const { id } = request.params
    const { name, role } = request.body

    const data = {}

    if (name !== undefined) {
      if (!name.trim()) {
        return reply.status(400).send({ error: 'Name cannot be empty' })
      }
      if (name.trim().length > 50) {
        return reply.status(400).send({ error: 'Name must be 50 characters or less' })
      }
      data.name = name.trim()
    }

    if (role !== undefined) {
      if (!['admin', 'editor', 'viewer'].includes(role)) {
        return reply.status(400).send({ error: 'Role must be admin, editor, or viewer' })
      }

      // Prevent demoting yourself from admin
      if (id === request.user.id && role !== 'admin') {
        return reply.status(400).send({ error: 'Cannot change your own role' })
      }

      // Prevent removing the last admin
      if (role !== 'admin') {
        const targetUser = await fastify.prisma.user.findUnique({ where: { id } })
        if (targetUser?.role === 'admin') {
          const adminCount = await fastify.prisma.user.count({ where: { role: 'admin' } })
          if (adminCount <= 1) {
            return reply.status(400).send({ error: 'Cannot remove the last admin' })
          }
        }
      }

      data.role = role
    }

    if (Object.keys(data).length === 0) {
      return reply.status(400).send({ error: 'Nothing to update' })
    }

    const user = await fastify.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        createdAt: true,
      },
    })

    return user
  })

  // DELETE /api/users/:id — delete user
  fastify.delete('/users/:id', { preHandler: adminOnly }, async (request, reply) => {
    const { id } = request.params

    // Prevent self-delete
    if (id === request.user.id) {
      return reply.status(400).send({ error: 'Cannot delete yourself' })
    }

    // Prevent deleting the last admin
    const targetUser = await fastify.prisma.user.findUnique({ where: { id } })
    if (!targetUser) {
      return reply.status(404).send({ error: 'User not found' })
    }

    if (targetUser.role === 'admin') {
      const adminCount = await fastify.prisma.user.count({ where: { role: 'admin' } })
      if (adminCount <= 1) {
        return reply.status(400).send({ error: 'Cannot delete the last admin' })
      }
    }

    // Reassign created reports, finding templates, and report templates to the deleting admin
    const adminId = request.user.id
    await fastify.prisma.report.updateMany({ where: { createdBy: id }, data: { createdBy: adminId } })
    await fastify.prisma.findingTemplate.updateMany({ where: { createdBy: id }, data: { createdBy: adminId } })
    await fastify.prisma.reportTemplate.updateMany({ where: { createdBy: id }, data: { createdBy: adminId } })

    // Remove from report assignees
    const assignedReports = await fastify.prisma.report.findMany({
      where: { assignees: { some: { id } } },
      select: { id: true }
    })
    for (const report of assignedReports) {
      await fastify.prisma.report.update({
        where: { id: report.id },
        data: { assignees: { disconnect: { id } } }
      })
    }

    await fastify.prisma.user.delete({ where: { id } })

    return { success: true }
  })
}
