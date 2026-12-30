// Reports the running app version and whether a newer release exists.
//
// Public on purpose: the navbar shows the version footer to any logged-in
// user and there's nothing sensitive here.
//
// "latest" is looked up from the project's public GitHub Releases API, cached
// in-memory so one process makes at most one upstream call per TTL regardless
// of how many users are online. The lookup FAILS SOFT: offline / air-gapped /
// rate-limited installs simply report no update info rather than erroring.
// Pentest networks frequently block outbound traffic, and that must never
// break the app.

const GITHUB_LATEST = 'https://api.github.com/repos/izzysec/nullreport/releases/latest'
const TTL_OK_MS = 6 * 60 * 60 * 1000   // re-check at most every 6h on success
const TTL_FAIL_MS = 15 * 60 * 1000     // retry sooner (15m) after a failed check
const FETCH_TIMEOUT_MS = 4000

let cache = { at: 0, ttl: 0, latest: null, releaseUrl: null }
let inflight = null

function parseSemver(v) {
  const m = String(v).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

// True only when `latest` is a strictly higher semver than `current`.
// Non-semver versions (dev / edge) never report an update.
function isNewer(latest, current) {
  const a = parseSemver(latest)
  const b = parseSemver(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true
    if (a[i] < b[i]) return false
  }
  return false
}

async function fetchLatest() {
  const now = Date.now()
  if (now - cache.at < cache.ttl) return cache
  if (inflight) return inflight

  inflight = (async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const res = await fetch(GITHUB_LATEST, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'nullreport' },
        signal: controller.signal,
      })
      if (res.ok) {
        const data = await res.json()
        cache = { at: now, ttl: TTL_OK_MS, latest: data.tag_name || null, releaseUrl: data.html_url || null }
      } else {
        // 404 = no releases published yet; other codes = transient. Keep any
        // previously-known value and retry on the shorter window.
        cache = { ...cache, at: now, ttl: TTL_FAIL_MS }
      }
    } catch {
      // offline / air-gapped / timeout — keep last known, retry soon.
      cache = { ...cache, at: now, ttl: TTL_FAIL_MS }
    } finally {
      clearTimeout(timer)
      inflight = null
    }
    return cache
  })()

  return inflight
}

export default async function versionRoutes(fastify) {
  fastify.get('/version', async () => {
    const version = process.env.APP_VERSION || 'dev'
    const { latest, releaseUrl } = await fetchLatest()
    return {
      version,
      latest,
      updateAvailable: latest ? isNewer(latest, version) : false,
      releaseUrl,
    }
  })
}
