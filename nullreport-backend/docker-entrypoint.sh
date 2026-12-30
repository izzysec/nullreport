#!/bin/sh
# Apply the database schema with versioned migrations, then start the backend.
#
# Versioned migrations (prisma migrate deploy) replace the old `prisma db push`
# diff-on-boot. They apply committed, reviewed migration files in order, so a
# future destructive change is authored deliberately instead of inferred — no
# crash-loop, no surprise data loss.
#
# Transition for EXISTING installs: those databases were created by `db push`
# and have no _prisma_migrations history, so a plain `migrate deploy` fails with
# P3005 ("schema is not empty"). When we see that, we baseline once: reconcile
# the schema with a final additive `db push`, mark every existing migration as
# already-applied (WITHOUT re-running its CREATE TABLEs), then deploy. A fresh
# database just runs `migrate deploy` straight through and gets created from the
# init migration.
set -e

if ! npx prisma migrate deploy 2>/tmp/migrate.err; then
  if grep -q "P3005" /tmp/migrate.err; then
    echo "[db] existing database without migration history — baselining for the migration switch…"
    # Existing db-push installs already match the current schema (db push ran on
    # every prior boot); this reconcile is an additive no-op for them, and a
    # safety net for any DB slightly behind. It only ever runs once per install.
    npx prisma db push --skip-generate
    for dir in prisma/migrations/*/; do
      [ -d "$dir" ] || continue
      name=$(basename "$dir")
      echo "[db] marking migration $name as already applied"
      npx prisma migrate resolve --applied "$name"
    done
    npx prisma migrate deploy
  else
    echo "[db] migrate deploy failed:" >&2
    cat /tmp/migrate.err >&2
    exit 1
  fi
fi

exec node src/index.js
