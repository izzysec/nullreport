// Validation for the user-configured Ollama URL.
//
// Framing matters here. NullReport is single-tenant and self-hosted: whoever
// sets this URL is the admin of their own box and their own network. Pointing
// the tool at an internal/loopback/link-local address is a legitimate feature
// (they could curl it directly anyway), NOT an attack. So by DEFAULT we do not
// block any address — doing so would just break valid setups. This is the
// inverse of the XSS case: there we neutralised a real cross-user threat while
// preserving the feature; here the feature *is* "reach the address you typed",
// and the person typing it is the operator, so there's nothing to neutralise.
//
// What stays is plain INPUT validation: the URL must parse and be http(s).
// That catches typos (file://, gopher://, empty), not the user's intent.
//
// Opt-in only, for the narrow case of a CLOUD-hosted deployment with UNTRUSTED
// editors (e.g. an editor trying to read the host's instance metadata):
// OLLAMA_BLOCK_LINK_LOCAL=1 rejects link-local / metadata addresses. This is a
// BEST-EFFORT, string-level check — it stops a literal http://169.254.169.254
// but NOT a hostname that resolves to a link-local IP, nor alternate IP
// encodings (decimal/hex/octal, IPv4-mapped IPv6), nor DNS rebinding. Genuine
// egress isolation belongs at the network layer (firewall / security group)
// plus IMDSv2 on the host; this flag is only a coarse speed bump.

function isLinkLocalHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  // IPv4 link-local 169.254.0.0/16 (includes the cloud metadata IP).
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(h)) return true
  // IPv6 link-local fe80::/10, plus AWS's IPv6 metadata address.
  if (/^fe[89ab][0-9a-f]:/.test(h) || h === 'fd00:ec2::254') return true
  return false
}

export function assertSafeOllamaUrl(rawUrl, env = process.env) {
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error(`Invalid Ollama URL: ${rawUrl || '(empty)'}`)
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Ollama URL must use http or https, got "${url.protocol}"`)
  }

  // Off by default — only a hosted operator with untrusted editors opts in.
  if (env.OLLAMA_BLOCK_LINK_LOCAL === '1' && isLinkLocalHost(url.hostname)) {
    throw new Error(
      `Refusing to call a link-local/metadata address (${url.hostname}). ` +
      `This block is enabled by OLLAMA_BLOCK_LINK_LOCAL; it is best-effort — ` +
      `use network-level egress controls for real isolation.`
    )
  }
}
