#!/usr/bin/env bash
# Install CloakBrowser for agents into ~/.cache/cloak-browser and register the
# Windows font set the Linux binary expects. Safe to re-run.
set -euo pipefail

CACHE="${CLOAK_BROWSER_CACHE:-$HOME/.cache/cloak-browser}"
FONTS_SRC="${CLOAK_WINDOWS_FONTS:-/mnt/c/Windows/Fonts}"
FONTS_DST="$HOME/.local/share/fonts/windows"
SKIP_FONTS=0

for arg in "$@"; do
  case "$arg" in
    --no-fonts) SKIP_FONTS=1 ;;
    *) echo "unknown flag: $arg" >&2; exit 2 ;;
  esac
done

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required (install Node.js 20.19+ or 22.12+)." >&2
  exit 1
fi

mkdir -p "$CACHE"
if [ ! -f "$CACHE/package.json" ]; then
  printf '{"name":"cloak-browser-cache","private":true,"type":"module"}\n' > "$CACHE/package.json"
fi

# playwright-core is a peer of cloakbrowser, optional, and must be <1.66, so pin it
# instead of letting npm pick latest.
npm install --prefix "$CACHE" --no-fund --no-audit --save-exact \
  cloakbrowser@latest playwright-core@1.65.1 mmdb-lib@^2.0.0

echo
echo "Installed:"
node -e "console.log('cloakbrowser', require('$CACHE/node_modules/cloakbrowser/package.json').version)"
node -e "console.log('playwright-core', require('$CACHE/node_modules/playwright-core/package.json').version)"

if [ "$SKIP_FONTS" = "1" ]; then
  echo "Fonts: skipped (--no-fonts)."
elif [ -d "$FONTS_SRC" ]; then
  mkdir -p "$FONTS_DST"
  # Families the wrapper checks for, plus their styles. The Linux binary presents
  # as Windows, so a Windows browser with no Windows fonts is itself a bot signal.
  for pattern in 'segoeui*.ttf' 'calibri*.ttf' 'consola*.ttf' 'cour*.ttf' \
                 'marlett.ttf' 'msgothic.ttc' 'framd*.ttf'; do
    # Windows mount is case-insensitive; nullglob is not on, so guard with ls.
    for f in "$FONTS_SRC"/$pattern; do
      [ -e "$f" ] && cp -f "$f" "$FONTS_DST/"
    done
  done
  # The first cache refresh can miss fonts copied in the same second, so retry.
  # Read fc-list once: pipefail plus `grep -q` would turn fc-list's SIGPIPE into
  # a false miss.
  missing=""
  for attempt in 1 2 3; do
    missing=""
    font_listing="$(fc-list 2>/dev/null || true)"
    font_listing="${font_listing,,}"
    for font in "Segoe UI" "Segoe UI Light" "Calibri" "Marlett" "MS UI Gothic" \
                "Franklin Gothic" "Consolas" "Courier New"; do
      [[ "$font_listing" == *"${font,,}"* ]] || missing="$missing $font"
    done
    [ -z "$missing" ] && break
    sleep 2
    fc-cache -f >/dev/null 2>&1 || true
  done
  if [ -z "$missing" ]; then
    echo "Fonts: Windows set registered in $FONTS_DST."
  else
    echo "Fonts: missing$missing. Detection will be weaker." >&2
    echo "Copy them from $FONTS_SRC into $FONTS_DST and run fc-cache -f." >&2
  fi
else
  echo "Fonts: $FONTS_SRC not found (not WSL?); skipping. On a Linux host, copy the Windows fonts manually." >&2
fi

echo
echo "Next, once, in a real terminal (it asks for an email and opens a signup page):"
echo "  $CACHE/node_modules/.bin/cloakbrowser login"
echo "Then pre-download the ~200MB binary so agent launches are fast:"
echo "  $CACHE/node_modules/.bin/cloakbrowser install"
