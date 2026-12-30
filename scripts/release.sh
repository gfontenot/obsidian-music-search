#!/usr/bin/env bash
# Publish the GitHub Release that Obsidian installs the plugin from.
#
# Run after `npm version <patch|minor|major>` and pushing the commit and tag:
#
#   npm run release -- "Short release title"
#
# The release is named "<version>: <title>" (just "<version>" without a
# title). Its notes are the version bump commit's body, minus trailers like
# Co-Authored-By, so write the feature notes there (git commit --amend).
#
# Obsidian reads the version from manifest.json on the default branch, then
# downloads main.js, manifest.json and styles.css from the release whose tag
# matches that version exactly, so all three are built and attached here.
set -euo pipefail

cd "$(dirname "$0")/.."

fail() { echo "release: $*" >&2; exit 1; }

command -v gh >/dev/null || fail "the GitHub CLI (gh) is required"

version=$(node -p "require('./manifest.json').version")
title=${1:-}

[ "$(node -p "require('./package.json').version")" = "$version" ] \
  || fail "package.json and manifest.json versions differ"
node -e "process.exit(require('./versions.json')['$version'] ? 0 : 1)" \
  || fail "versions.json has no entry for $version (run npm version to bump)"

[ -z "$(git status --porcelain)" ] || fail "working tree is not clean"
[ "$(git describe --tags --exact-match 2>/dev/null || true)" = "$version" ] \
  || fail "HEAD is not tagged $version"

git fetch --quiet origin
[ "$(git ls-remote --tags origin "refs/tags/$version" | cut -f1)" = "$(git rev-parse "$version")" ] \
  || fail "tag $version is not pushed (git push origin $version)"
git merge-base --is-ancestor HEAD "origin/$(git branch --show-current)" \
  || fail "commit is not pushed (git push)"

if gh release view "$version" >/dev/null 2>&1; then
  fail "release $version already exists"
fi

echo "Testing and building $version…"
npm test --silent
npm run build --silent

# Bump commit body without trailers (Co-Authored-By: …) or trailing blank lines
notes=$(git log -1 --format=%b "$version" \
  | sed -E '/^[A-Za-z-]+: /d' \
  | awk '{ lines[NR] = $0 } NF { last = NR } END { for (i = 1; i <= last; i++) print lines[i] }')
[ -n "$notes" ] || notes="Release $version"

if [ -n "$title" ]; then
  release_title="$version: $title"
else
  release_title="$version"
fi

gh release create "$version" main.js manifest.json styles.css \
  --verify-tag \
  --title "$release_title" \
  --notes "$notes"
