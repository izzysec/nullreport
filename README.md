# NullReport

NullReport is a free and open-source (MIT), self-hosted, AI-assisted penetration test report
generator. It runs in Docker on your own machine, and your report data stays there. Every feature
is included.

- **Findings** with severities, a built-in CVSS v3.1 calculator, and custom fields
- **Finding library**: write a vulnerability up once, reuse it in any report
- **Report sections** in a rich-text editor (tables, code blocks, images)
- **DOCX export** from your own Word templates, with placeholders, loops, and conditionals
- **Optional AI drafting** with your own API key (OpenAI, Anthropic, Google Gemini) or a local
  Ollama model
- **Multi-user**: Admin, Editor, and Viewer roles, comments, activity history, live presence, and
  field locking
- **MCP server** so AI clients such as Claude Desktop, Cursor, or Claude Code can work with your
  reports, via the npm package [`nullreport-mcp`](https://www.npmjs.com/package/nullreport-mcp)

## Install

You need Docker with Compose v2, and `curl`.

```bash
curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/install.sh | sh
```

The installer creates a `nullreport/` folder, generates secrets into `nullreport/.env`, offers to
bundle Ollama for local AI, and starts the app. Open http://localhost:3000 and log in as `admin`
with the password the installer prints. Options (install folder, port, Ollama, pinned version) are
in [Getting Started](docs/getting-started.md#install).

**Windows:** install Docker Desktop, then run the same command from a WSL (Ubuntu) terminal or
Git Bash, not PowerShell.

## Update

```bash
curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/update.sh | sh
```

Your database and uploaded files are kept. See
[Data, backups, and updates](docs/getting-started.md#data-backups-and-updates).

## Run from source

Build and run the whole stack with Docker:

```bash
cp .env.docker.example .env   # then set JWT_SECRET and ENCRYPTION_KEY (see the file)
docker compose up --build     # visit http://localhost:3000
```

Or run each subproject on its own:

```bash
# Postgres for local development
docker run -d --name nullreport-db -p 5432:5432 \
  -e POSTGRES_USER=nullreport -e POSTGRES_PASSWORD=nullreport -e POSTGRES_DB=nullreport \
  postgres:16-alpine

# Templater dependencies (the backend loads it from ../nullreport-templater)
cd nullreport-templater && npm install && cd ..

# Backend API on port 4000. The first start logs the admin password.
cd nullreport-backend && cp .env.example .env   # set JWT_SECRET and ENCRYPTION_KEY
npm install && npx prisma migrate deploy && npm run dev

# Frontend on port 5173, proxies /api to the backend
cd nullreport-frontend && npm install && npm run dev
```

## Repo layout

```
nullreport-backend/     API: Node.js, Fastify, Prisma, PostgreSQL
nullreport-frontend/    Web app: React, Vite, Tailwind, TipTap
nullreport-templater/   DOCX templating engine used for exports
docs/                   User documentation
scripts/                Demo template and report helpers
install.sh, update.sh   One-line installer and updater
docker-compose*.yml     Build from source, prebuilt images, optional Ollama
```

## Documentation

Start at [docs/](docs/README.md). [Architecture](docs/ARCHITECTURE.md) explains how the pieces fit
together.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the
tests.

## License

[MIT](LICENSE)
