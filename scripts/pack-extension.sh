#!/usr/bin/env bash
# Thin wrapper: repack installer without bumping version.
# Prefer: ./scripts/update-extension-installer.sh [--bump patch|minor|major]
set -euo pipefail
exec "$(cd "$(dirname "$0")" && pwd)/update-extension-installer.sh" "$@"
