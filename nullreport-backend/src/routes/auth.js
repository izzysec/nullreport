import bcrypt from 'bcrypt'
import { authenticate, tokenCookieOptions } from '../middleware/auth.js'

// A real bcrypt hash to compare against when the submitted username doesn't
// exist. Without this, a missing user answers before any hashing while a wrong
// password pays the bcrypt cost, and that timing gap leaks which usernames are
// valid. Comparing against a decoy keeps both paths the same shape.
const DECOY_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.6Vc1pXJ8b8nQz5jHun7pYpQXq7Iu'

export default async function authRoutes(fastify) {

  // POST /api/auth/login
  fastify.post('/login', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    const { username, password } = request.body

    // Validate input
    if (!username || !password) {
      return reply.status(400).send({ error: 'Username and password required' })
    }

    // Find user. Usernames are stored lowercased+trimmed at creation
    // (routes/users.js), and Postgres is case-sensitive by default, so normalize
    // the lookup identically — otherwise a user created as "Alice" can never
    // log in by typing "Alice".
    const user = await fastify.prisma.user.findUnique({
      where: { username: username.trim().toLowerCase() }
    })

    // Always run a bcrypt comparison — against the real hash if the user
    // exists, against a decoy otherwise — so an unknown username and a wrong
    // password take the same time and can't be told apart.
    const validPassword = await bcrypt.compare(password, user?.password || DECOY_HASH)

    if (!user || !validPassword) {
      return reply.status(401).send({ error: 'Invalid credentials' })
    }

    // Increment session version — invalidates any existing sessions
    const updated = await fastify.prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
      select: { sessionVersion: true }
    })

    // Create JWT (sv = session version, checked by auth middleware)
    const token = fastify.jwt.sign({
      id: user.id,
      username: user.username,
      role: user.role,
      sv: updated.sessionVersion
    }, { expiresIn: '7d' })

    // Set cookie
    reply.setCookie('token', token, tokenCookieOptions())

    // Return user (without password)
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      mustChangePassword: user.mustChangePassword
    }
  })

  // GET /api/auth/me - Get current logged-in user
  fastify.get('/me', { preHandler: authenticate }, async (request, reply) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        mustChangePassword: true
      }
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    return user
  })

  // POST /api/auth/logout - Clear cookie
  // TODO: For extra security, implement token blacklist:
  //   1. Create TokenBlacklist table (token, expiresAt)
  //   2. On logout, add token to blacklist
  //   3. In authenticate middleware, check if token is blacklisted
  //   4. Periodically clean up expired tokens from blacklist
  fastify.post('/logout', async (request, reply) => {
    reply.clearCookie('token', { path: '/' })
    return { success: true }
  })

  // PUT /api/auth/profile - Update user profile
  fastify.put('/profile', { preHandler: authenticate }, async (request, reply) => {
    const { name } = request.body

    if (!name || !name.trim()) {
      return reply.status(400).send({ error: 'Name is required' })
    }

    if (name.trim().length > 50) {
      return reply.status(400).send({ error: 'Name must be 50 characters or less' })
    }

    const user = await fastify.prisma.user.update({
      where: { id: request.user.id },
      data: { name: name.trim() },
      select: { id: true, username: true, name: true, role: true, mustChangePassword: true }
    })

    return user
  })

  // POST /api/auth/change-password - Change user password
  fastify.post('/change-password', { preHandler: authenticate }, async (request, reply) => {
    const { currentPassword, newPassword } = request.body

    // Validate input
    if (!currentPassword || !newPassword) {
      return reply.status(400).send({ error: 'Current and new password required' })
    }

    if (newPassword.length < 6) {
      return reply.status(400).send({ error: 'Password must be at least 6 characters' })
    }

    // Get user
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id }
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    // Verify current password
    const validPassword = await bcrypt.compare(currentPassword, user.password)
    if (!validPassword) {
      return reply.status(401).send({ error: 'Current password is incorrect' })
    }

    // Hash and save new password. Bumping sessionVersion invalidates every
    // existing session (e.g. a token stolen earlier), so a password change
    // actually locks attackers out.
    const hashedPassword = await bcrypt.hash(newPassword, 10)
    const updated = await fastify.prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        mustChangePassword: false,
        sessionVersion: { increment: 1 }
      },
      select: { sessionVersion: true }
    })

    // Re-issue this device's token with the new version so the user who just
    // changed their password stays logged in while other sessions are dropped.
    const token = fastify.jwt.sign({
      id: user.id,
      username: user.username,
      role: user.role,
      sv: updated.sessionVersion
    }, { expiresIn: '7d' })
    reply.setCookie('token', token, tokenCookieOptions())

    return { success: true }
  })
}
