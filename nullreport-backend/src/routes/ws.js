
// In-memory state (no DB persistence — fresh on restart)
const rooms = new Map()  // reportId → Map<socketId, { ws, user }>
const locks = new Map()  // reportId → Map<fieldKey, { userId, userName, socketId, lockedAt }>

const LOCK_TTL = 60000 // 60s — locks expire if not refreshed

let nextSocketId = 1

function broadcast(reportId, msg, excludeSocketId) {
  const room = rooms.get(reportId)
  if (!room) return
  const data = JSON.stringify(msg)
  for (const [sid, { ws }] of room) {
    if (sid === excludeSocketId) continue
    if (ws.readyState === 1) ws.send(data)
  }
}

function sendPresence(reportId) {
  const room = rooms.get(reportId)
  if (!room) return
  const users = []
  const seen = new Set()
  for (const { user } of room.values()) {
    if (!seen.has(user.id)) {
      seen.add(user.id)
      users.push({ id: user.id, name: user.name })
    }
  }
  broadcast(reportId, { type: 'presence', users })
}

function sendLocksSnapshot(reportId, ws) {
  const reportLocks = locks.get(reportId)
  const snapshot = {}
  if (reportLocks) {
    for (const [fieldKey, lock] of reportLocks) {
      snapshot[fieldKey] = { id: lock.userId, name: lock.userName }
    }
  }
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'locks_snapshot', locks: snapshot }))
  }
}

function releaseLocks(reportId, socketId) {
  const reportLocks = locks.get(reportId)
  if (!reportLocks) return
  for (const [fieldKey, lock] of reportLocks) {
    if (lock.socketId === socketId) {
      reportLocks.delete(fieldKey)
      broadcast(reportId, { type: 'unlocked', fieldKey })
    }
  }
  if (reportLocks.size === 0) locks.delete(reportId)
}

function leaveRoom(reportId, socketId) {
  const room = rooms.get(reportId)
  if (!room) return
  room.delete(socketId)
  releaseLocks(reportId, socketId)
  if (room.size === 0) {
    rooms.delete(reportId)
    locks.delete(reportId)
  } else {
    sendPresence(reportId)
  }
}

export { broadcast }

// Needs @fastify/websocket registered on the server first (src/index.js does
// this at the root so every route context can accept WebSocket connections).
export default async function wsRoutes(fastify) {
  // Lock TTL cleanup — expire locks not refreshed within LOCK_TTL
  const cleanupInterval = setInterval(() => {
    const now = Date.now()
    for (const [reportId, reportLocks] of locks) {
      for (const [fieldKey, lock] of reportLocks) {
        if (now - lock.lockedAt > LOCK_TTL) {
          reportLocks.delete(fieldKey)
          broadcast(reportId, { type: 'unlocked', fieldKey })
        }
      }
      if (reportLocks.size === 0) locks.delete(reportId)
    }
  }, 15000)

  fastify.addHook('onClose', () => clearInterval(cleanupInterval))

  fastify.get('/ws', { websocket: true }, async (socket, request) => {
    const socketId = nextSocketId++
    let currentReportId = null

    // Auth: verify JWT from cookie + session version check
    let user
    try {
      const token = request.cookies?.token
      if (!token) throw new Error('No token')
      const decoded = fastify.jwt.verify(token)
      // Verify session version (if present in JWT)
      if (decoded.sv !== undefined) {
        const dbUser = await fastify.prisma.user.findUnique({
          where: { id: decoded.id },
          select: { sessionVersion: true }
        })
        if (!dbUser || decoded.sv !== dbUser.sessionVersion) {
          throw new Error('Session expired')
        }
      }
      user = { id: decoded.id, role: decoded.role }
    } catch {
      socket.close(4001, 'Unauthorized')
      return
    }

    // Look up user name from DB
    const initUser = async () => {
      try {
        const dbUser = await fastify.prisma.user.findUnique({
          where: { id: user.id },
          select: { name: true }
        })
        user.name = dbUser?.name || 'Unknown'
      } catch {
        user.name = 'Unknown'
      }
    }

    const userReady = initUser()

    socket.on('message', async (raw) => {
      await userReady

      let msg
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }

      switch (msg.type) {
        case 'join': {
          const reportId = msg.reportId
          if (!reportId) return

          // Leave previous room
          if (currentReportId) {
            leaveRoom(currentReportId, socketId)
          }

          currentReportId = reportId

          // Join new room
          if (!rooms.has(reportId)) rooms.set(reportId, new Map())
          rooms.get(reportId).set(socketId, { ws: socket, user })

          sendPresence(reportId)
          sendLocksSnapshot(reportId, socket)
          break
        }

        case 'lock': {
          const { fieldKey } = msg
          if (!fieldKey || !currentReportId) return

          // Viewers cannot lock
          if (user.role === 'viewer') return

          if (!locks.has(currentReportId)) locks.set(currentReportId, new Map())
          const reportLocks = locks.get(currentReportId)

          // Reject if already locked by another socket
          const existing = reportLocks.get(fieldKey)
          if (existing && existing.socketId !== socketId) return

          // Fresh lock or refresh — update lockedAt either way
          const isRefresh = existing && existing.socketId === socketId
          reportLocks.set(fieldKey, { userId: user.id, userName: user.name, socketId, lockedAt: Date.now() })

          // Only broadcast on fresh lock (not refresh — avoids noise)
          if (!isRefresh) {
            broadcast(currentReportId, {
              type: 'locked',
              fieldKey,
              user: { id: user.id, name: user.name },
            })
          }
          break
        }

        case 'unlock': {
          const { fieldKey } = msg
          if (!fieldKey || !currentReportId) return

          const reportLocks = locks.get(currentReportId)
          if (!reportLocks) return

          const existing = reportLocks.get(fieldKey)
          if (!existing || existing.socketId !== socketId) return

          reportLocks.delete(fieldKey)
          if (reportLocks.size === 0) locks.delete(currentReportId)

          broadcast(currentReportId, { type: 'unlocked', fieldKey })
          break
        }

        case 'ping': {
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({ type: 'pong' }))
          }
          break
        }
      }
    })

    socket.on('close', () => {
      if (currentReportId) {
        leaveRoom(currentReportId, socketId)
      }
    })
  })
}
