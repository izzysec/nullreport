# Architecture

A short map of how NullReport fits together, for anyone working on the code.

## Runtime

NullReport runs as a small Docker Compose stack on the user's own machine:

```
                 browser
                    │  http://localhost:3000
                    ▼
┌──────────────────────────────────────────────────────────────┐
│ frontend   nginx: serves the React app, proxies /api and     │
│            /api/ws (WebSocket) to the backend                │
└───────────────────────────┬──────────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ backend    Node.js + Fastify on :4000 (internal only)        │
│            REST API, DOCX export, AI calls, WebSocket        │
└──────────────┬───────────────────────────────┬───────────────┘
               ▼                               ▼
┌──────────────────────────────┐ ┌─────────────────────────────┐
│ db   PostgreSQL 16           │ │ ollama (optional) :11434    │
│      volume: db-data         │ │ volume: ollama-data         │
└──────────────────────────────┘ └─────────────────────────────┘
```

- Only the frontend's port is published. The backend, database, and Ollama stay on the internal
  Docker network.
- `db-data` holds the database. `app-data` (mounted at `/data` in the backend) holds uploaded
  images and DOCX template files.
- On start, the backend applies Prisma migrations (`docker-entrypoint.sh`), then listens. First
  boot seeds the `admin` user, a demo report, the showcase DOCX template, and one example finding
  template.

Compose files at the repo root:

| File | Use |
|------|-----|
| `docker-compose.yml` | Builds both images from this checkout |
| `docker-compose.prod.yml` | Pulls the published images (`ghcr.io/izzysec/nullreport-backend`, `-frontend`) |
| `docker-compose.ollama.yml` | Optional override that adds an Ollama container |

## Code layout

| Folder | What it is |
|--------|------------|
| `nullreport-backend/` | Fastify API. Prisma schema and migrations in `prisma/`, the default DOCX templates in `seed/templates/`, first-run demo content in `src/lib/seedDemoTemplate.js`, Vitest tests in `test/` |
| `nullreport-frontend/` | React + Vite + Tailwind single-page app. The editor is built on TipTap. `nginx.conf` is the container's web server config |
| `nullreport-templater/` | The DOCX templating engine (JSZip + node-html-parser), with its own tests |
| `docs/` | User documentation (this folder) |
| `scripts/` | Helpers for building and checking the demo template and report |

The backend depends on the templater through `"nullreport-templater": "file:../nullreport-templater"`,
which is why the backend image is built with the repo root as its build context.

## Data model

The Prisma schema (`nullreport-backend/prisma/schema.prisma`) is the source of truth. The main
models are `User`, `Report`, `Section`, `Finding`, `FindingTemplate`, `ReportTemplate`, `Comment`,
and `ActivityEvent`. Report defaults (severities, statuses, finding fields, default sections,
metadata fields, clients) and the AI configuration are stored as JSON in the `settings` column on
`User`, with API keys encrypted.

## Auth

- Web sessions use a JWT in an httpOnly cookie, signed with `JWT_SECRET`. Passwords are hashed
  with bcrypt. Each user has one active session: a `sessionVersion` counter is bumped on login,
  which invalidates older cookies.
- Roles are `admin`, `editor`, and `viewer`; route handlers enforce them. See
  [Users & Roles](users-and-roles.md) for the permission table.
- MCP clients send `Authorization: Bearer <token>`, a JWT with `type: 'mcp'`. Each user has one
  MCP token at a time; generating or revoking bumps `mcpTokenVersion`, which invalidates the old
  one. The MCP server itself is the separate npm package `nullreport-mcp`, a thin client over the
  same REST API. See [AI client access (MCP)](mcp.md).

## Export

Export produces DOCX only. The backend loads the report with its metadata, sections, and
findings, builds a data object (placeholders, loops, summary counts, severity colors), and runs it
through `nullreport-templater` against the report's DOCX template. Rich text from the editor
(HTML) is converted to native Word XML, and images are embedded from `/data`. See
[Template Syntax](template-syntax.md) for the template language.

## AI

AI drafting is optional. The backend calls the configured provider directly (Ollama, OpenAI,
Anthropic, or Google Gemini) with the user's own API key; nothing is proxied through a third
party. Keys are encrypted at rest with `ENCRYPTION_KEY`. The Ollama URL must be a valid
`http` or `https` URL. Pointing it at a private or internal address is allowed by default,
because that is where Ollama usually runs. A hosted operator can set `OLLAMA_BLOCK_LINK_LOCAL=1`
to also reject literal link-local addresses such as the cloud metadata IP; this is a best-effort
check, so real isolation belongs in network egress rules.

## Real-time collaboration

The report editor opens a WebSocket at `/api/ws`. The backend keeps presence (who is viewing a
report) and per-field locks in memory. A lock belongs to the user editing that field and expires
after about 60 seconds without activity. Comments and the per-report activity feed are stored in
the database.

## Security notes

- Rich text is sanitized on the server before it is stored, and nginx sends a strict
  Content-Security-Policy as a second layer.
- `ENCRYPTION_KEY` and `JWT_SECRET` are generated once by `install.sh` and never rotated, because
  rotating `ENCRYPTION_KEY` makes stored API keys unreadable.

## Versions and updates

The backend image is stamped with `APP_VERSION` at build time and reports it at `GET /api/version`,
which also compares it with the latest release from the GitHub Releases API for
`izzysec/nullreport` so the UI can show when an update is available.

Pushing a `v*` tag runs `.github/workflows/publish.yml`: tests, then multi-arch (amd64 + arm64)
images pushed to GHCR as `:<version>` and `:latest`, then a GitHub Release for the tag. Users
update with `update.sh`, which refreshes the compose files, pulls the new images, and restarts.

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, Vite 7, Tailwind CSS 4, React Router |
| Editor | TipTap 3 |
| Backend | Node.js 22, Fastify 5 |
| Database | PostgreSQL 16 via Prisma 6 |
| DOCX | `nullreport-templater` (JSZip) |
| Real-time | `@fastify/websocket` |
| Tests | Vitest (backend, frontend), `node --test` (templater) |
| Packaging | Docker, Docker Compose, images on GHCR |
