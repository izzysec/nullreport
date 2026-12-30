#!/usr/bin/env sh
# NullReport updater: refreshes the compose files, pulls the latest images and
# restarts. Your data (database, uploads, exports) is preserved; only the app
# containers are recreated (~15-30s of downtime).
#
#   curl -fsSL https://raw.githubusercontent.com/izzysec/nullreport/main/update.sh | sh
#
# Run it from where you installed NullReport, or point it at the folder (the
# variable goes on `sh`, not before curl):
#   curl -fsSL …/update.sh | NULLREPORT_DIR=/opt/nullreport sh
#
# To stay on a specific release, set NULLREPORT_VERSION=1.2.0 in the install
# folder's .env (NULLREPORT_VERSION=latest, or no line at all, follows releases).
set -eu

REPO_RAW="https://raw.githubusercontent.com/izzysec/nullreport/main"
DIR="${NULLREPORT_DIR:-nullreport}"

say() { printf '\033[1;35m▸\033[0m %s\n' "$1"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# Escape a deleted working directory (its inode is gone) so subcommands don't
# emit "getcwd"/"chdir" errors; absolute install paths still resolve fine.
if ! pwd -P >/dev/null 2>&1; then
  cd "$HOME" 2>/dev/null || cd / 2>/dev/null || true
fi

# If we're already inside the install dir (compose file present here), use it.
if [ -f docker-compose.yml ]; then
  :
elif [ -d "$DIR" ] && [ -f "$DIR/docker-compose.yml" ]; then
  cd "$DIR"
else
  die "Couldn't find a NullReport install. Run this from your install folder, or set NULLREPORT_DIR=/path/to/it."
fi
# A source checkout builds its own images; replacing its compose file with the
# prebuilt-image one would be wrong there.
if [ -d nullreport-backend ]; then
  die "This is a source checkout, not an install folder. Update it with: git pull && docker compose up -d --build"
fi

command -v docker >/dev/null 2>&1 || die "Docker is not installed."
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 required."
command -v curl >/dev/null 2>&1 || die "curl is required."
docker info >/dev/null 2>&1 || die "Docker is installed but not running. Start Docker Desktop (or the docker daemon) and re-run."

# Read a value from .env, tolerant of a trailing CR if the file was edited on
# Windows (a stray \r would otherwise corrupt the value).
env_val() { grep -E "^$1=" .env 2>/dev/null | cut -d= -f2- | tr -d '\r'; }

# Replace a compose file with the current one from the repo. A copy that differs
# (e.g. hand edits) is kept as <file>.bak. If the download fails, the existing
# file stays in place and the update carries on with it.
refresh() {
  _dest=$1; _src=$2
  if curl -fsSL "$REPO_RAW/$_src" -o "$_dest.new" 2>/dev/null; then
    if [ -f "$_dest" ] && ! cmp -s "$_dest" "$_dest.new"; then
      cp "$_dest" "$_dest.bak"
    fi
    mv "$_dest.new" "$_dest"
  else
    rm -f "$_dest.new"
    say "Couldn't download $_src; keeping your current $_dest."
  fi
}

say "Refreshing the compose files…"
refresh docker-compose.yml docker-compose.prod.yml
case "$(env_val COMPOSE_FILE)" in
  *ollama*) refresh docker-compose.ollama.yml docker-compose.ollama.yml ;;
esac

# Settings from older releases that the app no longer reads.
if [ -f .env ]; then
  umask 077  # keep .env owner-only while rewriting it
  for _k in TIER LICENSE_KEY LICENSE_SERVER_URL REGISTRY_HOST IMAGE_TIER VITE_TIER BACKEND_IMAGE FRONTEND_IMAGE; do
    if grep -q "^${_k}=" .env; then
      grep -v "^${_k}=" .env > .env.tmp || true
      mv .env.tmp .env
    fi
  done
fi

say "Pulling the latest images…"
docker compose pull

say "Restarting…"
docker compose up -d --remove-orphans

# Reclaim space from the now-unused old image layers.
docker image prune -f >/dev/null 2>&1 || true

# Don't claim success until the app actually answers again; a bad migration or
# boot failure would otherwise be masked by an unconditional "Updated" message.
PORT=$(env_val FRONTEND_PORT); PORT="${PORT:-3000}"
say "Waiting for NullReport to come back up…"
i=0
while [ "$i" -lt 90 ]; do
  if curl -fsS -o /dev/null --max-time 2 "http://localhost:$PORT/api/health" 2>/dev/null; then
    say "Updated. Your data was preserved. Up at http://localhost:$PORT"
    exit 0
  fi
  i=$((i + 1)); sleep 1
done
die "Updated the images, but the app didn't answer within 90s, so it may have failed to start. Check: docker compose logs -f"
