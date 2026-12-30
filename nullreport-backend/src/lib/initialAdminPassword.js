import crypto from 'crypto'

// Decide the first-run admin password. A self-hosting operator can pin a known
// value via ADMIN_INITIAL_PASSWORD (handy for automated provisioning);
// otherwise we mint a strong random one and print it to the logs once. Either
// way the account is flagged mustChangePassword, so it is rotated on first login.
export function resolveInitialAdminPassword(env = process.env) {
  const override = (env.ADMIN_INITIAL_PASSWORD || '').trim()
  if (override) {
    return { password: override, generated: false }
  }
  // 18 random bytes → 24 url-safe base64 chars, no padding.
  const password = crypto.randomBytes(18).toString('base64url')
  return { password, generated: true }
}
