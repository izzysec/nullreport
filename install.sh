#!/usr/bin/env sh
# NullReport one-line installer.
#
#   curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/install.sh | sh
#
# Optional settings go on the `sh` at the END of the command. A variable placed
# before `curl` is handed to curl, not to the shell that runs this script, so it
# would be silently ignored.
#   curl -fsSL …/install.sh | NULLREPORT_DIR=/opt/nullreport sh
#   curl -fsSL …/install.sh | FRONTEND_PORT=8080 sh
#   curl -fsSL …/install.sh | WITH_OLLAMA=1 sh            # bundle local AI, no prompt
#   curl -fsSL …/install.sh | NULLREPORT_VERSION=2.0.0 sh # pin a release (default: latest)
#
# Windows: install Docker Desktop (it sets up WSL2), then run the same command
# from a WSL (Ubuntu) terminal or Git Bash, not PowerShell.
#
# Idempotent: re-running reuses the existing .env so your secrets (and the
# data they encrypt) are never rotated out from under you.
set -eu

REPO_RAW="https://raw.githubusercontent.com/izzysec/nullreport/main"
DIR="${NULLREPORT_DIR:-nullreport}"
PORT="${FRONTEND_PORT:-3000}"
WITH_OLLAMA="${WITH_OLLAMA:-}"
VERSION="${NULLREPORT_VERSION:-}"

# If launched from a directory that no longer exists (e.g. it was just deleted
# with `rm -rf` from inside it), the shell's working directory is broken and
# every subcommand prints "getcwd"/"chdir" errors. Step into $HOME so the run is
# clean. A relative NULLREPORT_DIR then resolves under $HOME.
if ! pwd -P >/dev/null 2>&1; then
  cd "$HOME" 2>/dev/null || cd / 2>/dev/null || true
fi

say() { printf '\033[1;35m▸\033[0m %s\n' "$1"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# Upsert KEY=VALUE in ./.env: replace the existing line or append it. Used on a
# re-run to apply non-secret changes (the Ollama choice, a pinned version)
# without disturbing the generated secrets.
set_env() {
  _k=$1; _v=$2
  if [ -f .env ] && grep -q "^${_k}=" .env; then
    grep -v "^${_k}=" .env > .env.tmp || true
    printf '%s=%s\n' "$_k" "$_v" >> .env.tmp
    mv .env.tmp .env
  else
    printf '%s=%s\n' "$_k" "$_v" >> .env
  fi
}

# Remove KEY=... lines from ./.env. Used to drop settings that older installs
# wrote and the app no longer reads.
drop_env() {
  for _k in "$@"; do
    if [ -f .env ] && grep -q "^${_k}=" .env; then
      grep -v "^${_k}=" .env > .env.tmp || true
      mv .env.tmp .env
    fi
  done
}

# 1. Preflight ---------------------------------------------------------------
command -v docker >/dev/null 2>&1 || die "Docker is not installed. See https://docs.docker.com/get-docker/"
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 required (the 'docker compose' plugin)."
command -v curl >/dev/null 2>&1 || die "curl is required."
# The CLI can be present while the engine is stopped; catch that here rather
# than letting `docker compose pull` fail later with a cryptic socket error.
docker info >/dev/null 2>&1 || die "Docker is installed but not running. Start Docker Desktop (or the docker daemon) and re-run."

# A non-numeric or out-of-range port becomes an opaque compose error otherwise.
case "$PORT" in ''|*[!0-9]*) die "FRONTEND_PORT must be a number (got '$PORT')." ;; esac
{ [ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ]; } || die "FRONTEND_PORT must be between 1 and 65535 (got '$PORT')."

# A version pin becomes part of the image tag, so allow only tag characters.
case "$VERSION" in
  *[!0-9A-Za-z._-]*) die "NULLREPORT_VERSION must look like 2.0.0 or latest (got '$VERSION')." ;;
esac
VERSION=${VERSION#v}

# 2. Workspace ---------------------------------------------------------------
mkdir -p "$DIR"
cd "$DIR"

# 3. Compose file ------------------------------------------------------------
say "Downloading docker-compose.prod.yml…"
curl -fsSL "$REPO_RAW/docker-compose.prod.yml" -o docker-compose.yml || die "Could not download the compose file."

# Optional: bundle Ollama for local AI.
#   - WITH_OLLAMA set       -> honor it (1 = add, anything else = remove).
#   - already bundled       -> keep it and refresh the override file, no prompt.
#   - not bundled, terminal -> ask once.
# "Already bundled" = the saved COMPOSE_FILE in .env includes the Ollama override.
# OLLAMA_EXPLICIT marks that a choice was made THIS run, so the .env COMPOSE_FILE
# is only rewritten when the user actually decided (never silently changed).
OLLAMA_EXPLICIT=""
if [ -n "$WITH_OLLAMA" ]; then
  OLLAMA_EXPLICIT=1
elif [ -f .env ] && grep -Eq '^COMPOSE_FILE=.*ollama' .env; then
  WITH_OLLAMA=1
elif [ -r /dev/tty ]; then
  printf '\033[1;35m▸\033[0m Set up local AI with bundled Ollama (runs AI on this machine, ~heavy)? [y/N] '
  read -r ans </dev/tty || ans=""
  case "$ans" in [Yy]*) WITH_OLLAMA=1 ;; *) WITH_OLLAMA="" ;; esac
  OLLAMA_EXPLICIT=1
fi
COMPOSE_FILES="docker-compose.yml"
if [ "$WITH_OLLAMA" = "1" ]; then
  say "Including bundled Ollama…"
  curl -fsSL "$REPO_RAW/docker-compose.ollama.yml" -o docker-compose.ollama.yml || die "Could not download the Ollama override."
  COMPOSE_FILES="docker-compose.yml:docker-compose.ollama.yml"
fi

# 4. Secrets / .env: generate ONCE, never rotate (would orphan encrypted data)
gen() { openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

ADMIN_PW=""
# Compose project name = lowercased dir basename; used to find this install's
# docker volumes.
PROJECT=$(basename "$(pwd)" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-')
# Does the database volume already exist BEFORE we launch? A brand-new db volume
# means the backend seeds a fresh admin user from ADMIN_INITIAL_PASSWORD on first
# boot, so we must show that password at the end EVEN when reusing an existing
# .env (e.g. a leftover .env but a wiped/new db, which is easy to hit). An
# existing db means the admin already exists (and may have changed their
# password), so we stay quiet rather than print a stale one.
FRESH_DB=""
if ! docker volume inspect "${PROJECT}_db-data" >/dev/null 2>&1; then
  FRESH_DB=1
fi
if [ -f .env ]; then
  say "Reusing existing .env (secrets preserved)."
  umask 077  # keep .env (and the .env.tmp set_env writes) owner-only

  # Settings from older releases that the app no longer reads.
  drop_env TIER LICENSE_KEY LICENSE_SERVER_URL REGISTRY_HOST IMAGE_TIER VITE_TIER BACKEND_IMAGE FRONTEND_IMAGE

  # Reflect an explicit Ollama choice (preset or answered at the prompt). With no
  # explicit choice we leave the existing COMPOSE_FILE untouched, so a plain
  # re-run never silently adds or removes local AI.
  if [ -n "$OLLAMA_EXPLICIT" ]; then
    set_env COMPOSE_FILE "$COMPOSE_FILES"
  fi
else
  # A fresh .env gets a brand-new random POSTGRES_PASSWORD. If a database volume
  # from a previous install still exists, Postgres keeps the password baked into
  # that volume on first init and rejects the new one, and the backend then
  # crash-loops with "P1000: Authentication failed". Catch it here with a clear
  # fix instead of a confusing loop.
  if [ -z "$FRESH_DB" ]; then
    die "Found a leftover database from a previous install ('${PROJECT}_db-data') with no .env to match its password, so a fresh install would fail to connect. Wipe it for a clean start:
    cd '$DIR' && docker compose down -v
  then re-run this installer. (To keep that old data instead, restore its original .env rather than reinstalling.)"
  fi
  say "Generating secrets…"
  umask 077
  # A friendly first-run admin password, surfaced to the operator at the end so
  # they don't have to dig through container logs. Rotated on first sign-in.
  ADMIN_PW=$(openssl rand -hex 6 2>/dev/null || gen | cut -c1-12)
  cat > .env <<EOF
# Generated by install.sh. KEEP THIS FILE: rotating these after first run
# makes already-stored data unreadable.
JWT_SECRET=$(gen)
ENCRYPTION_KEY=$(gen)
POSTGRES_PASSWORD=$(gen)
ADMIN_INITIAL_PASSWORD=$ADMIN_PW
FRONTEND_PORT=$PORT
# Used by the backend for CORS/links; keep it in step with FRONTEND_PORT. If you
# put NullReport behind a domain, set this to that URL (see the docs).
FRONTEND_URL=http://localhost:$PORT
COMPOSE_FILE=$COMPOSE_FILES
EOF
fi
if [ -n "$VERSION" ]; then
  set_env NULLREPORT_VERSION "$VERSION"
fi

# 5. Launch ------------------------------------------------------------------
say "Pulling images…"
docker compose pull
say "Starting…"
# --remove-orphans so toggling Ollama off on a re-run actually stops its container.
docker compose up -d --remove-orphans

# Poll the API (through the frontend proxy) so the success line only prints once
# the app is actually serving; first boot runs migrations + seed before it answers.
printf '\n'
say "Waiting for NullReport to come up…"
ready=""
i=0
while [ "$i" -lt 90 ]; do
  if curl -fsS -o /dev/null --max-time 2 "http://localhost:$PORT/api/health" 2>/dev/null; then ready=1; break; fi
  i=$((i + 1)); sleep 1
done
if [ -n "$ready" ]; then
  say "NullReport is up at http://localhost:$PORT"
else
  say "Started, but the app didn't answer within 90s. Check: cd '$DIR' && docker compose logs -f"
fi
# Surface the admin login whenever a fresh database was created (a new admin user
# is seeded from ADMIN_INITIAL_PASSWORD), whether the .env was freshly generated
# or reused. On an existing db the admin already exists, so we stay quiet.
if [ -n "$FRESH_DB" ]; then
  [ -z "$ADMIN_PW" ] && ADMIN_PW=$(grep -E '^ADMIN_INITIAL_PASSWORD=' .env 2>/dev/null | cut -d= -f2- | tr -d '\r')
  if [ -n "$ADMIN_PW" ]; then
    say "Log in as  admin  /  $ADMIN_PW   (you'll set a new password on first sign-in, so save this one)"
  else
    say "Log in as  admin  (your password is in $DIR/.env, on the ADMIN_INITIAL_PASSWORD line)."
  fi
fi
if [ "$WITH_OLLAMA" = "1" ]; then
  say "Local AI is bundled. Open Settings → AI → Ollama and click a model to download it."
fi
say "Manage it from the '$DIR' folder: docker compose ps | logs -f | down"
