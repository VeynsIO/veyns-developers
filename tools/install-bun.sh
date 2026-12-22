#!/usr/bin/env bash
set -euo pipefail

version=$(cat .bun-version)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
cd "$RUNNER_TEMP"
curl --fail --silent --show-error --location --proto '=https' --retry 2 \
  "https://github.com/oven-sh/bun/releases/download/bun-v$version/bun-linux-x64.zip" -o bun.zip
echo "$BUN_SHA256  bun.zip" | sha256sum --check
mkdir -p bun-bin
unzip -p bun.zip bun-linux-x64/bun > bun-bin/bun
chmod 755 bun-bin/bun
test "$(bun-bin/bun --version)" = "$version"
echo "$RUNNER_TEMP/bun-bin" >> "$GITHUB_PATH"
