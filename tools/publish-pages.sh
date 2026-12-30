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
# a mistyped address below the site: on to the front page, and a shared trip (the part after #) comes along
cat > "$S/404.html" <<EOF
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Touristic3D</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#12315f;color:#fbf8f1;font:18px/1.5 system-ui,sans-serif}a{color:#f2b91d}</style>
<script>location.replace('$URL'+location.hash)</script></head>
<body><p>This page does not exist. <a href="$URL">Touristic3D</a></p></body></html>
EOF
# what must never be missing in public: the licences of the data, the software and the fonts
for f in world/LICENSE.txt world/licences/ODbL-1.0.txt licences.txt fonts/OFL-overpass.txt fonts/OFL-alumni-sans.txt; do test -s "$S/$f" || { echo "missing: $f"; exit 1; }; done
echo "$(find "$S" -type f | wc -l) files, $(du -sh "$S" | cut -f1), from $(git rev-parse --short HEAD)"
[ "${1:-}" = --dry ] && exit 0
export GIT_INDEX_FILE=$OUT/index
git --work-tree="$S" add -A -f .
TREE=$(git write-tree)
COMMIT=$(printf 'Site built from %s\n\n%s\n' "$(git rev-parse --short HEAD)" "${TRAILERS:-}" | git commit-tree "$TREE")
unset GIT_INDEX_FILE
git push --force origin "$COMMIT:refs/heads/gh-pages"
