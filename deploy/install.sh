#!/usr/bin/env bash
# Vigil by Bright Capital: install or update on our own Ubuntu server.
#
#   sudo bash install.sh vigil-<build>.tar.gz vigil.your-domain.com
#
# Safe to run again with a newer package: that is how Vigil is updated. Each build goes into its own
# release folder; if the new build doesn't answer its health check, the previous one is switched back on.
# Other sites on the server are never touched: Vigil has its own nginx site, database, user and port.
#
# Private by default: until the owner releases Vigil, the whole site sits behind a login (the password is
# printed once at the end). Set VIGIL_PUBLIC=1 when it is time to open it.
set -euo pipefail

PKG="${1:-}"; DOMAIN="${2:-}"
[ -f "$PKG" ] || { echo "usage: install.sh vigil-<build>.tar.gz your-domain"; exit 2; }
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "usage: install.sh vigil-<build>.tar.gz your-domain"; exit 2; }

# Paths (overridable only for the install rehearsal test)
ROOT="${VIGIL_ROOT:-/opt/vigil}"
ETC="${VIGIL_ETC:-/etc/vigil}"
DATA="${VIGIL_DATA:-/var/lib/vigil}"
BACKUPS="${VIGIL_BACKUPS:-/var/backups/vigil}"
SYSTEMD="${VIGIL_SYSTEMD:-/etc/systemd/system}"
NGINX="${VIGIL_NGINX:-/etc/nginx}"
PORT="${VIGIL_PORT:-18800}"
REHEARSAL="${VIGIL_REHEARSAL:-0}"
ENVF="$ETC/vigil.env"

log() { printf '\n== %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
as_vigil() { if [ "$REHEARSAL" = 1 ]; then "$@"; else runuser -u vigil -- "$@"; fi; }
# Run a Django command as the vigil user with the production settings loaded
manage() { as_vigil bash -c 'set -a; . "$1"; set +a; cd "$2"; shift 3; exec "$PYTHON" manage.py "$@"' _ "$ENVF" "$REL/backend" _ "$@"; }

if [ "$REHEARSAL" != 1 ]; then
  [ "$(id -u)" = 0 ] || die "Run with sudo."
  . /etc/os-release
  [ "${ID:-}" = ubuntu ] || die "This installer targets Ubuntu; found ${PRETTY_NAME:-unknown}."
fi

log "System packages"
if [ "${VIGIL_SKIP_APT:-0}" != 1 ]; then
  apt-get update -y
  apt-get install -y --no-install-recommends ca-certificates curl openssl nginx postgresql
fi

# Django 6 needs Python 3.12 or newer
PYBIN=""
for candidate in python3.13 python3.12 python3; do
  if command -v "$candidate" >/dev/null && "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)'; then
    PYBIN="$(command -v "$candidate")"; break
  fi
done
if [ -z "$PYBIN" ]; then
  [ "${VIGIL_SKIP_APT:-0}" != 1 ] || die "Python 3.12+ is needed."
  log "Installing Python 3.12 (deadsnakes PPA)"
  apt-get install -y software-properties-common
  add-apt-repository -y ppa:deadsnakes/ppa
  apt-get update -y
  apt-get install -y python3.12 python3.12-venv
  PYBIN=/usr/bin/python3.12
elif [ "${VIGIL_SKIP_APT:-0}" != 1 ]; then
  ver="$("$PYBIN" -c 'import sys; print(f"{sys.version_info[0]}.{sys.version_info[1]}")')"
  apt-get install -y "python${ver}-venv" || apt-get install -y python3-venv
fi
echo "Python: $("$PYBIN" --version)"

log "User and folders"
if [ "$REHEARSAL" != 1 ]; then
  id vigil >/dev/null 2>&1 || useradd --system --home "$ROOT" --shell /usr/sbin/nologin vigil
fi
mkdir -p "$ROOT/releases" "$ETC" "$DATA/media" "$BACKUPS"
[ "$REHEARSAL" = 1 ] || { chown -R vigil:vigil "$DATA" "$BACKUPS"; chmod 750 "$DATA" "$DATA/media" "$BACKUPS"; }

log "Unpacking the package"
STAGE="$(mktemp -d)"
tar -xzf "$PKG" -C "$STAGE"
[ -f "$STAGE/BUILD_INFO.json" ] && [ -d "$STAGE/backend" ] && [ -f "$STAGE/web/index.html" ] \
  || die "This is not a Vigil package (BUILD_INFO.json, backend/ and web/ are required)."
BUILD="$("$PYBIN" -c 'import json,sys; print(json.load(open(sys.argv[1]))["build"])' "$STAGE/BUILD_INFO.json")"
[[ "$BUILD" =~ ^[A-Za-z0-9._-]+$ ]] || die "Bad build id in BUILD_INFO.json"
REL="$ROOT/releases/$BUILD"
rm -rf "$REL"; mv "$STAGE" "$REL"
[ "$REHEARSAL" = 1 ] || chown -R root:vigil "$REL"
echo "Release $BUILD -> $REL"

log "Settings ($ENVF)"
if [ ! -f "$ENVF" ]; then
  SECRET="$(openssl rand -base64 48 | tr -d '\n=+/')"
  DBPASS="$(openssl rand -hex 24)"
  cat > "$ENVF" <<EOF
# Vigil production settings. Created once by install.sh; edit here, then: systemctl restart vigil-api
SECRET_KEY=$SECRET
ALLOWED_HOSTS=$DOMAIN,127.0.0.1,localhost
CORS_ALLOWED_ORIGINS=https://$DOMAIN
DATABASE_URL=postgres://vigil:$DBPASS@127.0.0.1:5432/vigil
VIGIL_MEDIA_ROOT=$DATA/media
VIGIL_STATIC_ROOT=$ROOT/static
DJANGO_SETTINGS_MODULE=mediai_backend.settings
# Email for sign-up and password codes (any SMTP provider). Until set, codes can't be delivered.
EMAIL_HOST=
EMAIL_PORT=587
EMAIL_USE_TLS=True
EMAIL_HOST_USER=
EMAIL_HOST_PASSWORD=
DEFAULT_FROM_EMAIL="Vigil by Bright Capital <no-reply@$DOMAIN>"
# Optional: AI follow-up questions in triage
GEMINI_API_KEY=
# Continue with Bright ID (one Bright Capital account). Off until the secret is set. Register Vigil on the
# Bright ID server with:  brightid.admin add-product vigil Vigil https://$DOMAIN/api/auth/brightid/callback/
BRIGHTID_ISSUER=
BRIGHTID_CLIENT_ID=vigil
BRIGHTID_CLIENT_SECRET=
BRIGHTID_REDIRECT_URI=https://$DOMAIN/api/auth/brightid/callback/
EOF
  echo "Created $ENVF with a new secret key and database password."
else
  echo "Keeping the existing $ENVF."
fi
# Receipts (the tamper-evident record of every triage decision) get their own key, kept apart from SECRET_KEY so
# that rotating SECRET_KEY never breaks the old receipts. Added to older settings files too. Never change it.
if ! grep -q '^VIGIL_RECEIPT_KEY=' "$ENVF"; then
  printf '\n# Seals the Receipts. Never change or lose it: old receipts can only be checked with this key.\nVIGIL_RECEIPT_KEY=%s\nVIGIL_RECEIPTS_PATH=%s\n' \
    "$(openssl rand -hex 32)" "$DATA/receipts.sqlite3" >> "$ENVF"
fi
[ "$REHEARSAL" = 1 ] || { chown root:vigil "$ENVF"; chmod 640 "$ENVF"; }
set -a; . "$ENVF"; set +a

log "Database"
if [ "$REHEARSAL" != 1 ]; then
  DBPASS="$(sed -n 's#^DATABASE_URL=postgres://vigil:\([^@]*\)@.*#\1#p' "$ENVF")"
  runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='vigil'" | grep -q 1 \
    || runuser -u postgres -- psql -c "CREATE ROLE vigil LOGIN PASSWORD '$DBPASS'"
  runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='vigil'" | grep -q 1 \
    || runuser -u postgres -- createdb -O vigil vigil
fi
PREV=""
[ -L "$ROOT/current" ] && PREV="$(readlink "$ROOT/current")"
if [ -n "$PREV" ] && [ "$REHEARSAL" != 1 ]; then
  log "Backing up the database before migrating"
  bash "$PREV/deploy/backup.sh" || die "Backup failed; nothing was changed. Fix the backup first."
fi

log "Python environment"
[ -x "$ROOT/venv/bin/python" ] || "$PYBIN" -m venv "$ROOT/venv"
"$ROOT/venv/bin/python" -m pip install --quiet --upgrade pip
"$ROOT/venv/bin/python" -m pip install --quiet -r "$REL/backend/requirements.txt"
PY="$ROOT/venv/bin/python"
export PYTHON="$PY"

log "Migrate, reference data, static files, checks"
manage migrate --noinput
manage seed_data
mkdir -p "$ROOT/static"
(cd "$REL/backend" && "$PY" manage.py collectstatic --noinput -v0)
manage check --deploy --fail-level ERROR

log "Switching to $BUILD"
ln -sfn "$REL" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
[ -n "$PREV" ] && [ "$PREV" != "$REL" ] && ln -sfn "$PREV" "$ROOT/previous"

log "Service"
mkdir -p "$SYSTEMD"
sed -e "s#__ROOT__#$ROOT#g" -e "s#__ETC__#$ETC#g" -e "s#__DATA__#$DATA#g" -e "s#__PORT__#$PORT#g" \
  "$REL/deploy/vigil-api.service" > "$SYSTEMD/vigil-api.service"
sed -e "s#__ROOT__#$ROOT#g" "$REL/deploy/vigil-backup.service" > "$SYSTEMD/vigil-backup.service"
cp "$REL/deploy/vigil-backup.timer" "$SYSTEMD/vigil-backup.timer"
systemctl daemon-reload
systemctl enable vigil-api vigil-backup.timer >/dev/null
systemctl restart vigil-api
systemctl start vigil-backup.timer

log "Health check"
ok=0
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/api/auth/specializations/" -H "Host: $DOMAIN" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ "$ok" != 1 ]; then
  if [ -n "$PREV" ] && [ "$PREV" != "$REL" ]; then
    ln -sfn "$PREV" "$ROOT/current"; systemctl restart vigil-api
    die "Build $BUILD did not answer its health check; switched back to $(basename "$PREV"). Logs: journalctl -u vigil-api -n 100"
  fi
  die "Vigil did not answer its health check. Logs: journalctl -u vigil-api -n 100"
fi
echo "API healthy on 127.0.0.1:$PORT"

log "Web (nginx site for $DOMAIN only)"
PASS_NOTE=""
if [ "${VIGIL_PUBLIC:-0}" = 1 ]; then
  GATE="# public"
else
  if [ ! -f "$ETC/htpasswd" ]; then
    GATEPASS="$(openssl rand -base64 18 | tr -d '\n=+/')"
    printf 'owner:%s\n' "$(openssl passwd -apr1 "$GATEPASS")" > "$ETC/htpasswd"
    [ "$REHEARSAL" = 1 ] || { chown root:www-data "$ETC/htpasswd"; chmod 640 "$ETC/htpasswd"; }
    PASS_NOTE="Private preview login: user 'owner', password: $GATEPASS  (shown once; change: openssl passwd -apr1)"
  fi
  GATE="auth_basic \"Vigil private preview\"; auth_basic_user_file $ETC/htpasswd;"
fi
mkdir -p "$NGINX/sites-available" "$NGINX/sites-enabled"
sed -e "s#__SITE_DOMAIN__#$DOMAIN#g" -e "s#__ROOT__#$ROOT#g" -e "s#__PORT__#$PORT#g" -e "s|__GATE__|$GATE|g" \
  "$REL/deploy/nginx-vigil.conf" > "$NGINX/sites-available/vigil"
ln -sfn "$NGINX/sites-available/vigil" "$NGINX/sites-enabled/vigil"
if ! nginx -t; then
  rm -f "$NGINX/sites-enabled/vigil"
  die "nginx rejected the Vigil site; it was disabled again. Other sites are unchanged."
fi
systemctl reload nginx

if [ "${VIGIL_SKIP_CERT:-0}" != 1 ]; then
  log "HTTPS"
  command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" --redirect --keep-until-expiring --non-interactive --agree-tos \
    --register-unsafely-without-email \
    || echo "HTTPS not issued yet: point the DNS A record at this server, then: certbot --nginx -d $DOMAIN --redirect"
fi

log "Done"
echo "Vigil $BUILD is live at https://$DOMAIN"
[ -n "$PASS_NOTE" ] && echo "$PASS_NOTE"
echo "Staff account (once):  sudo -u vigil bash -c 'set -a; . $ENVF; cd $ROOT/current/backend; $PY manage.py createsuperuser'"
echo "Email: fill EMAIL_* in $ENVF, then: systemctl restart vigil-api"
echo "Rollback:  sudo bash $ROOT/current/deploy/rollback.sh"
