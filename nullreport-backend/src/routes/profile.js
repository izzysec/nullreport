import { authenticate } from '../middleware/auth.js'

// Per-user MCP access token. There is no token table: each issue/revoke bumps
// the user's mcpTokenVersion, and the auth middleware rejects any token whose
// `mtv` no longer matches. The token is shown to the user exactly once.
export default async function profileRoutes(fastify) {
  // Generate (or regenerate) the MCP token. Bumps the version (invalidating any
  // prior token), signs a fresh one, returns it once.
  fastify.post('/mcp-token', { preHandler: authenticate }, async (request) => {
    const updated = await fastify.prisma.user.update({
      where: { id: request.user.id },
      data: { mcpTokenVersion: { increment: 1 } },
      select: { mcpTokenVersion: true },
    })
    const token = fastify.jwt.sign(
      { id: request.user.id, username: request.user.username, role: request.user.role, type: 'mcp', mtv: updated.mcpTokenVersion },
      { expiresIn: '365d' }
    )
    return { token }
  })

  // Revoke: bump the version so the current token stops verifying. No new token.
  fastify.delete('/mcp-token', { preHandler: authenticate }, async (request) => {
    await fastify.prisma.user.update({
      where: { id: request.user.id },
      data: { mcpTokenVersion: { increment: 1 } },
    })
    return { success: true }
  })
}
