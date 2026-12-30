# Getting Started

**NullReport** is a self-hosted, AI-assisted penetration test report generator. You write your
sections, track structured findings with CVSS, and export a polished, branded **DOCX**, all from
one Docker stack on your own infrastructure.

## Prerequisites

- **Docker** with **Compose v2**. It runs on Linux, macOS, and Windows. On Linux, install Docker
  Engine and the Compose plugin; on macOS or Windows, Docker Desktop includes both (use WSL on
  Windows to run the installer).
- `curl`.

## Install

Run the installer:

```bash
curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/install.sh | sh
```

> [!NOTE]
> **Installing on Windows.** The installer is a shell script, so run it from a Linux shell rather
> than PowerShell. Install **Docker Desktop** (it sets up **WSL2** automatically), then open the
> **WSL / Ubuntu** terminal, or **Git Bash**, and run the exact same command above. Nothing else is
> Windows-specific, and there's nothing extra to download beyond Docker Desktop. Afterwards open
> **http://localhost:3000** in your normal Windows browser.

The installer checks for Docker, creates a `nullreport/` folder, generates secrets into a `.env`
file, pulls the images, and starts three containers: the web app, the backend API, and Postgres.
Only the web app is published, on port **3000**; the backend and database stay on the internal
Docker network, and the web app proxies API calls to the backend. It also offers to bundle
**Ollama** for local AI (see [below](#optional-local-ai-with-ollama)). First boot runs the database
setup, so give it about twenty seconds, then open **http://localhost:3000**.

Optional settings go on the `sh` at the end of the command (a variable placed before `curl` is
handed to curl, not to the installer, so it is ignored):

| Variable | Does | Default |
|----------|------|---------|
| `NULLREPORT_DIR` | Install folder | `./nullreport` |
| `FRONTEND_PORT` | The port the app is served on | `3000` |
| `WITH_OLLAMA` | `1` bundles local AI without asking, `0` removes it | prompt |
| `NULLREPORT_VERSION` | Pin a release, for example `2.0.0`. `latest` follows releases | `latest` |

For example:

```bash
curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/install.sh | FRONTEND_PORT=8080 sh
```

> [!CAUTION]
> **Keep the generated .env file.** The installer writes `JWT_SECRET`, `ENCRYPTION_KEY`, and
> `POSTGRES_PASSWORD` into `nullreport/.env` on first run and never rotates them, because rotating
> `ENCRYPTION_KEY` would make already-encrypted data (like stored AI keys) unreadable. Back this
> file up with your data and never commit it anywhere.

### Changing settings later

To change a setting after installing, open `nullreport/.env` in the install folder, edit the
value, and run `docker compose up -d` to apply it.

- **Fine to change any time:** the port (`FRONTEND_PORT`) and the pinned version
  (`NULLREPORT_VERSION`). If you change the port, also set `FRONTEND_URL` to the new address (for
  example `FRONTEND_URL=http://localhost:8080`) so links keep working.
- **Do not change:** `JWT_SECRET`, `ENCRYPTION_KEY`, and `POSTGRES_PASSWORD`. These are set once.
  `ENCRYPTION_KEY` is what scrambles your saved AI keys, so changing it makes them unreadable. If
  you ever truly need new secrets, start over with a fresh install and back up your data first.

## First login

1. The installer generates the first-run `admin` password and prints it when it finishes, on the
   `Log in as admin / …` line. Save it. (Installed by hand instead? The backend then generates the
   password itself and prints it to the logs once; from the install folder, grab it with
   `docker compose logs backend | grep -A1 "First run detected"`. To pin a known password either
   way, set `ADMIN_INITIAL_PASSWORD` in `nullreport/.env` before the first boot.)
2. Open **http://localhost:3000** and log in:
   - **Username:** `admin`
   - **Password:** the value the installer printed (or, for a manual install, the value from the logs)
3. You're immediately required to set a new password (minimum 6 characters). This only happens
   once.
4. You land on the Reports dashboard, already populated with a demo report so you have something
   to explore.

![The Change Your Password screen shown on first sign-in](images/login-firstrun.png)

*The mandatory password change shown on first sign-in.*

> [!WARNING]
> **Save the generated password.** The first-run password is shown once, by the installer (and in
> the logs). Save it somewhere safe, complete the forced change on first login, and don't expose
> the app to the internet without a reverse proxy and TLS in front of it (see
> [Access it from other machines](#access-it-from-other-machines-a-lan-or-a-domain)).

## What ships out of the box

First boot seeds a working starting point:

- **A demo report**, *"Example: Acme Corp Web App Pentest"*, with sections and findings so you
  can see a complete report immediately.
- **A DOCX export template**, the *"Templating Showcase Template"*, ready to export against.
- **One example finding template**, *SQL Injection*, to show the format. Build your own library
  from there.

## Quick walkthrough

The fastest path from zero to a finished report:

### 1. Create

From the Reports dashboard, click **New Report**, give it a title and client, pick the seeded
report template, and click **Create**. See [Reports](reports.md).

### 2. Write

On the **Content** tab, click a section in the sidebar and write in the rich-text editor. Add
new sections by typing a name in **Add Section**. See [Sections](sections.md).

### 3. Findings

On the **Findings** tab, click **Add Finding** and start from the template browser or from
scratch. Set severity, run the CVSS calculator, and fill in the fields. See [Findings](findings.md).

### 4. Export

Click **Export**, then **Export as DOCX**. If anything is still empty, a checklist lists it so
you can fix it or export anyway. See [Exporting](exporting.md).

## Optional: local AI with Ollama

You can point the AI features at a local **Ollama** model instead of a cloud API key. The
installer offers to bundle Ollama; say yes, or set `WITH_OLLAMA=1` to bundle it without being
asked (and `WITH_OLLAMA=0` to remove it). Afterwards, open **Settings → AI → Ollama** and click a
model to download it. To use a cloud provider instead, see [Settings → AI](settings.md#ai).

## Data, backups, and updates

Your data lives in two Docker volumes, and you should back up both (plus `nullreport/.env`):

| Volume | Holds |
|--------|-------|
| `db-data` | The Postgres database (reports, findings, users, templates metadata) |
| `app-data` (`/data`) | Uploaded images, DOCX template files, and other app files |

To update, run the updater (it finds your install folder, refreshes the compose files, pulls the
latest images, and restarts with your data intact):

```bash
curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/update.sh | sh
```

If your install folder isn't `./nullreport`, point the updater at it:
`curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/update.sh | NULLREPORT_DIR=/path/to/nullreport sh`.
Or, from the install folder: `docker compose pull && docker compose up -d`.

Re-running the installer from the same folder is also safe: it reuses your existing `.env` and
volumes. Running it from somewhere else, or with a different `NULLREPORT_DIR`, starts a second,
empty install instead.

> [!CAUTION]
> **Don't wipe the volumes.** `docker compose down -v` deletes both volumes, which erases your
> reports, findings, users, and uploaded files. To stop NullReport, use `docker compose down`
> without `-v`.

## Access it from other machines (a LAN or a domain)

By default NullReport is published only on `http://localhost:<port>` of the machine it runs on.
To let teammates reach it from their own machines, you give it an address they can open and tell
the app what that address is.

The one rule that trips people up: **on any address other than `localhost`, logging in needs
HTTPS.** The session cookie is marked `Secure` whenever `FRONTEND_URL` is an `https://` address,
and browsers refuse to store a `Secure` cookie that arrives over plain `http://`. So over
`http://<your-server-ip>` the login screen appears to work but never sticks. `localhost` is the
only address browsers exempt from this.

You have two practical options. In both, set `FRONTEND_URL` in `nullreport/.env` to the exact
address people will use, then run `docker compose up -d` from the install folder to apply it. The
database and backend stay on the internal Docker network either way; only the web app's port is
exposed.

**1. A domain with HTTPS (recommended for a team).** Point a hostname at the server and put a
reverse proxy in front that terminates TLS and forwards to the published port. Then:

```bash
# nullreport/.env
FRONTEND_URL=https://reports.yourcompany.com
```

A minimal [Caddy](https://caddyserver.com) config gets you automatic certificates:

```
reports.yourcompany.com {
    reverse_proxy localhost:3000
}
```

**2. Plain HTTP on a trusted LAN (quick, but unencrypted).** If the app is only reachable on a
local network you trust and you accept that the traffic is not encrypted, point `FRONTEND_URL` at
the server's address over `http://`. Because it isn't `https://`, the cookie is not marked
`Secure`, so login works:

```bash
# nullreport/.env
FRONTEND_URL=http://192.168.1.50:3000
```

Anyone on the network can read the traffic, so only do this on a network you trust, and never on
the public internet.

## What's next

- **[Reports](reports.md)** for the dashboard and the report editor
- **[Sections](sections.md)** for writing content in the rich-text editor
- **[Findings](findings.md)** for severity, CVSS, and custom fields
- **[Finding Templates](finding-templates.md)** for your reusable vulnerability library
- **[Report Templates](report-templates.md)** and **[Template Syntax](template-syntax.md)** for your own DOCX exports
- **[Users & Roles](users-and-roles.md)** for team management
- **[Settings](settings.md)**, **[Search & Navigation](search-and-navigation.md)**, and **[Exporting](exporting.md)**
- **[AI client access (MCP)](mcp.md)** to drive NullReport from Claude Desktop, Cursor, or another AI client
