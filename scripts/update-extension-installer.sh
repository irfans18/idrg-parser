#!/usr/bin/env bash
# Update and/or repack the shareable extension installer zip.
#
# Usage:
#   ./scripts/update-extension-installer.sh                 # repack only
#   ./scripts/update-extension-installer.sh --bump patch    # 1.1.0 → 1.1.1, then pack
#   ./scripts/update-extension-installer.sh --bump minor    # 1.1.0 → 1.2.0, then pack
#   ./scripts/update-extension-installer.sh --bump major    # 1.1.0 → 2.0.0, then pack
#   ./scripts/update-extension-installer.sh --version 1.2.0 # set version, then pack
#   ./scripts/update-extension-installer.sh --help
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/extension/manifest.json"
NAME="idrg-pdc-ax-copier"
STAGE="$ROOT/.pack-staging"
OUT_DIR="$ROOT/public/downloads"
OUT_ZIP="$OUT_DIR/${NAME}.zip"
INSTALLER_SRC="$ROOT/packaging/extension-installer"

BUMP=""
SET_VERSION=""

usage() {
  cat <<'EOF'
Update and/or repack the shareable extension installer zip.

Usage:
  ./scripts/update-extension-installer.sh                 # repack only
  ./scripts/update-extension-installer.sh --bump patch    # 1.1.0 → 1.1.1, then pack
  ./scripts/update-extension-installer.sh --bump minor    # 1.1.0 → 1.2.0, then pack
  ./scripts/update-extension-installer.sh --bump major    # 1.1.0 → 2.0.0, then pack
  ./scripts/update-extension-installer.sh --version 1.2.0 # set version, then pack
  ./scripts/update-extension-installer.sh --help
EOF
}

read_version() {
  python3 -c "import json; print(json.load(open('$MANIFEST'))['version'])"
}

bump_semver() {
  local current="$1" kind="$2"
  python3 - "$current" "$kind" <<'PY'
import sys
version, kind = sys.argv[1], sys.argv[2]
parts = version.split(".")
if len(parts) != 3 or not all(p.isdigit() for p in parts):
    sys.stderr.write(f"error: version must be MAJOR.MINOR.PATCH (got {version!r})\n")
    sys.exit(1)
major, minor, patch = map(int, parts)
if kind == "major":
    major, minor, patch = major + 1, 0, 0
elif kind == "minor":
    minor, patch = minor + 1, 0
elif kind == "patch":
    patch += 1
else:
    sys.stderr.write(f"error: unknown bump kind {kind!r}\n")
    sys.exit(1)
print(f"{major}.{minor}.{patch}")
PY
}

write_version() {
  local new_version="$1"
  python3 - "$MANIFEST" "$new_version" <<'PY'
import json, sys
path, version = sys.argv[1], sys.argv[2]
parts = version.split(".")
if len(parts) != 3 or not all(p.isdigit() for p in parts):
    sys.stderr.write(f"error: version must be MAJOR.MINOR.PATCH (got {version!r})\n")
    sys.exit(1)
with open(path, encoding="utf-8") as f:
    data = json.load(f)
old = data.get("version")
data["version"] = version
with open(path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
print(f"Version {old} → {version}")
PY
}

pack_installer() {
  if [[ ! -f "$MANIFEST" ]]; then
    echo "error: extension/manifest.json not found" >&2
    exit 1
  fi
  if [[ ! -d "$INSTALLER_SRC" ]]; then
    echo "error: packaging/extension-installer/ not found" >&2
    exit 1
  fi

  rm -rf "$STAGE"
  mkdir -p "$STAGE/$NAME" "$OUT_DIR"

  cp -R "$ROOT/extension" "$STAGE/$NAME/extension"
  find "$STAGE/$NAME/extension" -name '.DS_Store' -delete

  cp "$INSTALLER_SRC/How to install.txt" "$STAGE/$NAME/"
  cp "$INSTALLER_SRC/Install (Mac).command" "$STAGE/$NAME/"
  cp "$INSTALLER_SRC/Install (Windows).bat" "$STAGE/$NAME/"
  chmod +x "$STAGE/$NAME/Install (Mac).command"

  rm -f "$OUT_ZIP"
  (
    cd "$STAGE"
    zip -r "$OUT_ZIP" "$NAME" \
      -x '*.DS_Store' \
      -x '*/__MACOSX/*'
  )
  rm -rf "$STAGE"

  local version
  version="$(read_version)"
  echo "Packed v${version} → ${OUT_ZIP}"
  ls -lh "$OUT_ZIP"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bump)
      BUMP="${2:-}"
      if [[ -z "$BUMP" ]]; then
        echo "error: --bump requires patch|minor|major" >&2
        exit 1
      fi
      shift 2
      ;;
    --version)
      SET_VERSION="${2:-}"
      if [[ -z "$SET_VERSION" ]]; then
        echo "error: --version requires MAJOR.MINOR.PATCH" >&2
        exit 1
      fi
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -n "$BUMP" && -n "$SET_VERSION" ]]; then
  echo "error: use either --bump or --version, not both" >&2
  exit 1
fi

if [[ -n "$SET_VERSION" ]]; then
  write_version "$SET_VERSION"
elif [[ -n "$BUMP" ]]; then
  case "$BUMP" in
    patch|minor|major) ;;
    *)
      echo "error: --bump must be patch, minor, or major (got $BUMP)" >&2
      exit 1
      ;;
  esac
  current="$(read_version)"
  write_version "$(bump_semver "$current" "$BUMP")"
else
  echo "Repacking installer (version $(read_version); no bump)"
fi

pack_installer
