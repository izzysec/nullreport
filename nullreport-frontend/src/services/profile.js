import api from './api'

// Generate (or regenerate) the MCP access token. Returns { token } once.
export async function generateMcpToken() {
  return api.post('/profile/mcp-token', {})
}

// Revoke the current MCP token.
export async function revokeMcpToken() {
  return api.delete('/profile/mcp-token')
}
