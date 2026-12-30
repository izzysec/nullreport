import { useState, useEffect, useRef, useCallback } from 'react'

export function usePresence(reportId, currentUserId, { onActivity, onComment } = {}) {
  const [users, setUsers] = useState([])
  const [locks, setLocks] = useState({})
  const wsRef = useRef(null)
  const reconnectTimer = useRef(null)
  const pingTimer = useRef(null)
  const backoff = useRef(1000)
  const unmounted = useRef(false)
  const authFailed = useRef(false)
  const heldLocks = useRef(new Set()) // locks this client currently holds
  const onActivityRef = useRef(onActivity)
  onActivityRef.current = onActivity
  const onCommentRef = useRef(onComment)
  onCommentRef.current = onComment

  const connect = useCallback(() => {
    if (unmounted.current || authFailed.current || !reportId) return

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${proto}//${window.location.host}/api/ws`)
    wsRef.current = ws

    ws.onopen = () => {
      // Guard against stale socket (React StrictMode double-mount)
      if (wsRef.current !== ws) return
      backoff.current = 1000
      ws.send(JSON.stringify({ type: 'join', reportId }))

      // Keepalive ping + lock refresh every 30s
      clearInterval(pingTimer.current)
      pingTimer.current = setInterval(() => {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'ping' }))
          // Refresh held locks to prevent server-side TTL expiry
          for (const fieldKey of heldLocks.current) {
            ws.send(JSON.stringify({ type: 'lock', fieldKey }))
          }
        }
      }, 30000)
    }

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return
      let msg
      try { msg = JSON.parse(event.data) } catch { return }

      switch (msg.type) {
        case 'presence':
          setUsers(msg.users)
          break
        case 'locked':
          setLocks(prev => ({ ...prev, [msg.fieldKey]: msg.user }))
          break
        case 'unlocked':
          setLocks(prev => {
            const next = { ...prev }
            delete next[msg.fieldKey]
            return next
          })
          break
        case 'locks_snapshot':
          setLocks(msg.locks)
          break
        case 'activity':
          onActivityRef.current?.(msg.event)
          break
        case 'comment':
          onCommentRef.current?.(msg)
          break
      }
    }

    ws.onclose = (event) => {
      clearInterval(pingTimer.current)

      // Only clear wsRef if this is still the active socket —
      // prevents a stale WS1 onclose from nuking the live WS2 reference
      if (wsRef.current === ws) {
        wsRef.current = null
      }

      if (event.code === 4001) {
        authFailed.current = true
        return
      }

      // Only reconnect if we're still the active socket (wsRef was us)
      // and the component hasn't unmounted
      if (!unmounted.current && wsRef.current === null) {
        reconnectTimer.current = setTimeout(() => {
          backoff.current = Math.min(backoff.current * 2, 30000)
          connect()
        }, backoff.current)
      }
    }

    ws.onerror = () => {
      // onclose will fire after this
    }
  }, [reportId])

  useEffect(() => {
    unmounted.current = false
    authFailed.current = false
    setUsers([])
    setLocks({})
    connect()

    return () => {
      unmounted.current = true
      clearTimeout(reconnectTimer.current)
      clearInterval(pingTimer.current)
      heldLocks.current.clear()
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [connect])

  const acquireLock = useCallback((fieldKey) => {
    heldLocks.current.add(fieldKey)
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'lock', fieldKey }))
    }
  }, [])

  const releaseLock = useCallback((fieldKey) => {
    heldLocks.current.delete(fieldKey)
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'unlock', fieldKey }))
    }
  }, [])

  const isLockedByOther = useCallback((fieldKey) => {
    const lock = locks[fieldKey]
    if (!lock) return null
    if (lock.id === currentUserId) return null
    return lock
  }, [locks, currentUserId])

  return { users, locks, acquireLock, releaseLock, isLockedByOther }
}
