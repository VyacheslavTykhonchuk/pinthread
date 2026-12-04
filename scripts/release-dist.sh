#!/usr/bin/env bash
# Publishes a consumable build of pinthread as a git tag (no npm): a commit that contains ONLY package.json (trimmed),
# LICENSE, README and the built dist/. Consumers pin the tag's commit SHA:
#   yarn add pinthread@github:<owner>/pinthread#<sha>        (or pnpm add github:<owner>/pinthread#<sha>)
# The commit message and package.json record the source commit it was built from, so the build can be reproduced
# (`pnpm install --frozen-lockfile && pnpm build` at that source commit) and diffed against the tag.
# usage: scripts/release-dist.sh v0.2.0
set -euo pipefail
cd "$(dirname "$0")/.."
tag="${1:?usage: release-dist.sh <tag, e.g. v0.2.0>}"
[ -z "$(git status --porcelain)" ] || { echo "working tree not clean"; exit 1; }
./scripts/leak-check.sh
pnpm install --frozen-lockfile >/dev/null
pnpm build >/dev/null
src="$(git rev-parse HEAD)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp -R dist LICENSE README.md "$tmp/"
node -e '
const pkg = require("./package.json");
const out = {
  name: pkg.name, version: pkg.version, description: pkg.description, license: pkg.license, type: pkg.type,
  sideEffects: pkg.sideEffects, main: pkg.main, module: pkg.module, types: pkg.types, exports: pkg.exports,
  files: ["dist", "README.md", "LICENSE"], peerDependencies: pkg.peerDependencies,
  pinthread: { sourceCommit: process.argv[1] },
};
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
' "$src" > "$tmp/package.json"
rm -f "$tmp"/dist/*.map
(
  cd "$tmp"
  git init -q -b dist
  git config user.name "$(git -C - config user.name 2>/dev/null || echo pinthread)"
  git config user.name "$(cd - >/dev/null && git config user.name)"
  git config user.email "$(cd - >/dev/null && git config user.email)"
  git add -A
  git commit -q -m "pinthread ${tag} dist (built from source commit ${src})"
  git tag "${tag}"
  git remote add origin "$(cd - >/dev/null && git remote get-url origin)"
  git push -q origin "refs/tags/${tag}"
  echo "tag ${tag} -> $(git rev-parse HEAD)  (source ${src})"
)
