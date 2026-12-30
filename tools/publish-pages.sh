#!/bin/bash
# Builds the full version and puts it on the gh-pages branch, from where GitHub Pages serves it: tools/publish-pages.sh [--dry]
# The branch holds one commit only, the built site: no history of generated files. The source branch is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."
URL=${SITE_URL:-https://alperuss.github.io/touristic3d/}
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
npm run --silent build -- --outDir "$OUT/site" --emptyOutDir --logLevel error
S=$OUT/site
# link previews and search engines need full addresses
sed -i -e "s|content=\"./og.jpg\"|content=\"${URL}og.jpg\"|" -e "s|<meta property=\"og:type\"|<link rel=\"canonical\" href=\"$URL\">\n<meta property=\"og:url\" content=\"$URL\">\n&|" -e '/<!-- link previews need/d' "$S/index.html"
grep -q "content=\"${URL}og.jpg\"" "$S/index.html"
touch "$S/.nojekyll"
printf '<!doctype html><meta charset="utf-8"><title>Touristic3D</title><meta http-equiv="refresh" content="0;url=%s"><a href="%s">Touristic3D</a>\n' "$URL" "$URL" > "$S/404.html"
printf 'User-agent: *\nAllow: /\n' > "$S/robots.txt"
echo "$(find "$S" -type f | wc -l) files, $(du -sh "$S" | cut -f1), from $(git rev-parse --short HEAD)"
[ "${1:-}" = --dry ] && exit 0
export GIT_INDEX_FILE=$OUT/index
git --work-tree="$S" add -A -f .
TREE=$(git write-tree)
COMMIT=$(printf 'Site built from %s\n\n%s\n' "$(git rev-parse --short HEAD)" "${TRAILERS:-}" | git commit-tree "$TREE")
unset GIT_INDEX_FILE
git push --force origin "$COMMIT:refs/heads/gh-pages"
