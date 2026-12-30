// Authentication middleware - verifies JWT token from cookie

const COOKIE_MAX_AGE = 60 * 60 * 24 * 7  // 7 days

// Whether the session cookie carries the Secure attribute. A Secure cookie is
// only ever sent over HTTPS — correct for a real domain, but fatal over plain
// HTTP: the browser silently refuses to store it, so login "succeeds" yet never
// sticks. We therefore derive it from FRONTEND_URL's scheme when that's set (the
// installer always sets it), so reaching the app over http://<LAN-IP> works AND
// https://your-domain stays Secure. Without FRONTEND_URL we fall back to the
// NODE_ENV check so existing behavior (and http://localhost in dev) is unchanged.
function cookieSecure(nodeEnv = process.env.NODE_ENV) {
  const url = process.env.FRONTEND_URL
  if (url) return /^https:\/\//i.test(url.trim())
  return nodeEnv === 'production'
}

// Shared options for the session cookie. Used by both login (auth routes) and
// the sliding-window refresh below so the two never drift apart.
export function tokenCookieOptions(nodeEnv = process.env.NODE_ENV) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: cookieSecure(nodeEnv),
    maxAge: COOKIE_MAX_AGE
  }
}

// Helper to refresh the cookie (sliding window)
function refreshCookie(request, reply) {
  const token = request.cookies.token
  if (token) {
    reply.setCookie('token', token, tokenCookieOptions())
  }
}

// Verify JWT + check session version hasn't been invalidated by a newer login.
// Two token kinds: web (cookie, carries `sv`/sessionVersion) and MCP
// (Authorization: Bearer, carries type:'mcp' + `mtv`/mcpTokenVersion).
async function verifyAndCheckSession(request, reply) {
  await request.jwtVerify()

  // MCP token path: long-lived per-user token used by the local MCP server.
  // Validated by mcpTokenVersion (rotation = revocation); never touches sessionVersion.
  if (request.user.type === 'mcp') {
    const user = await request.server.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { mcpTokenVersion: true },
    })
    if (!user || request.user.mtv !== user.mcpTokenVersion) {
      return reply.status(401).send({ error: 'MCP token was revoked or rotated — generate a new one in Settings' })
    }
    return
  }

  // A non-mcp token presented via the Authorization header is not allowed:
  // web sessions live in the cookie. (A web token has no `type`.)
  if (request.headers.authorization) {
    return reply.status(401).send({ error: 'Unauthorized' })
  }

  // Web session path: check session version — if another login happened, this session is stale.
  if (request.user.sv !== undefined) {
    const user = await request.server.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { sessionVersion: true }
    })
    if (!user || request.user.sv !== user.sessionVersion) {
      return reply.status(401).send({ error: 'Session expired — someone logged in from another device' })
    }
  }
}

export async function authenticate(request, reply) {
  try {
    await verifyAndCheckSession(request, reply)
    if (reply.sent) return
    refreshCookie(request, reply)
  } catch (err) {
    return reply.status(401).send({ error: 'Unauthorized' })
  }
}

// Role-based middleware - checks if user has required role
export function requireRole(...allowedRoles) {
  return async (request, reply) => {
    try {
      await verifyAndCheckSession(request, reply)
      if (reply.sent) return
    } catch (err) {
      return reply.status(401).send({ error: 'Unauthorized' })
    }

    refreshCookie(request, reply)

    if (!allowedRoles.includes(request.user.role)) {
      return reply.status(403).send({ error: 'Forbidden - insufficient permissions' })
    }
  }
}

// Assignment-based middleware - checks if editor is assigned to the report
export function requireReportAssignment(fastify) {
  return async (request, reply) => {
    try {
      await verifyAndCheckSession(request, reply)
      if (reply.sent) return
    } catch (err) {
      return reply.status(401).send({ error: 'Unauthorized' })
    }

    refreshCookie(request, reply)

    // Must be admin or editor
    if (!['admin', 'editor'].includes(request.user.role)) {
      return reply.status(403).send({ error: 'Forbidden - insufficient permissions' })
    }

    // Admins bypass assignment check
    if (request.user.role === 'admin') return

    // For editors, check assignment
    const reportId = request.params.reportId || request.params.id
    if (!reportId) return // No report ID to check

    const report = await fastify.prisma.report.findUnique({
      where: { id: reportId },
      select: { assignees: { select: { id: true } } }
    })

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    const isAssigned = report.assignees.some(a => a.id === request.user.id)
    if (!isAssigned) {
      return reply.status(403).send({ error: 'Forbidden - you are not assigned to this report' })
    }
  }
}

// Export the constant for use in auth routes
export { COOKIE_MAX_AGE }
