// Fail-fast checks for the two secrets the app cannot safely run without.
// JWT_SECRET signs session tokens; ENCRYPTION_KEY (AES-256-GCM) protects stored
// AI provider keys. A weak or missing value here silently undermines auth and
// encryption, so we surface every problem at startup rather than at first use.

const MIN_JWT_SECRET_LENGTH = 32
const HEX_64 = /^[0-9a-fA-F]{64}$/

export function validateSecrets(env = process.env) {
  const errors = []

  const jwtSecret = env.JWT_SECRET || ''
  if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(
      `JWT_SECRET must be set and at least ${MIN_JWT_SECRET_LENGTH} characters long ` +
      `(generate one with: openssl rand -hex 32)`
    )
  }

  const encryptionKey = env.ENCRYPTION_KEY || ''
  if (!HEX_64.test(encryptionKey)) {
    errors.push(
      'ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes) ' +
      '(generate one with: openssl rand -hex 32)'
    )
  }

  return errors
}

// Throws a single aggregated error if anything is wrong. Call before listen().
export function assertSecrets(env = process.env) {
  const errors = validateSecrets(env)
  if (errors.length > 0) {
    throw new Error(
      'Refusing to start because of invalid secret configuration:\n' +
      errors.map(e => `  - ${e}`).join('\n')
    )
  }
}
