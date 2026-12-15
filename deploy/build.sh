#!/usr/bin/env bash
# Build the Vigil server package from a clean commit:
#   bash deploy/build.sh            ->  dist-server/vigil-<commit>.tar.gz
# The package holds the backend, the built website (talking to the API on the same address) and deploy/.
# No secrets go in: settings are created on the server by install.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="$(pwd)"
if [ -n "$(git status --porcelain -- backend frontend deploy)" ] && [ "${VIGIL_ALLOW_DIRTY:-0}" != 1 ]; then
  echo "Commit your changes first: a package must match a commit."; exit 1
fi
COMMIT="$(git rev-parse --short HEAD)"
BUILD="$(date -u +%Y%m%d)-$COMMIT"
OUT="$REPO/dist-server"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "== Website"
(cd frontend && VITE_API_ORIGIN=same npm run build >/dev/null)
mkdir -p "$STAGE/web"; cp -r frontend/dist/. "$STAGE/web/"

echo "== Backend"
# Tracked files plus new, not-ignored ones (identical to the commit when the tree is clean)
git ls-files -z --cached --others --exclude-standard -- backend deploy | tar --null -T - -cf - | tar -x -C "$STAGE"
rm -f "$STAGE/backend/db.sqlite3" "$STAGE/backend/.env"
# Never ship a secret or a local database, even if one were committed by mistake
if find "$STAGE" \( -name '.env' -o -name '*.sqlite3' -o -name '*.pem' -o -name '*.key' \) | grep -q .; then
  echo "Refusing: a secret or database file is in the package."; exit 1
fi

# Linux can't run scripts with Windows line endings
if grep -rlI $'\r' "$STAGE/deploy" | grep -q .; then
  echo "Refusing: Windows line endings in deploy/ (see .gitattributes)."; exit 1
fi

printf '{"product": "vigil", "build": "%s", "commit": "%s", "built_utc": "%s"}\n' \
  "$BUILD" "$(git rev-parse HEAD)" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STAGE/BUILD_INFO.json"
mkdir -p "$OUT"
tar -czf "$OUT/vigil-$BUILD.tar.gz" -C "$STAGE" .
( cd "$OUT" && sha256sum "vigil-$BUILD.tar.gz" > "vigil-$BUILD.tar.gz.sha256" )
echo "Package: $OUT/vigil-$BUILD.tar.gz"
cat "$OUT/vigil-$BUILD.tar.gz.sha256"
