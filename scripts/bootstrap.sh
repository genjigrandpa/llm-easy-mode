#!/bin/sh
# First-run check and launcher shared by Start-macOS.command and Start-Linux.sh.
#
# What it does, in order:
#   1. Looks for Node.js (the small program that runs the chat page). If it is missing or too
#      old, downloads a private copy into app-data/node. Nothing is installed system-wide and
#      no administrator password is needed.
#   2. Starts llm-chat/server.js in easy mode. That program downloads the AI engine
#      (llama.cpp) on first use, opens the browser, and shows progress in the chat page.
#
# Advanced: set LLM_DATA_DIR to keep the downloads somewhere else.

NODE_VERSION="v24.23.0"   # private copy fetched only when no suitable Node.js is installed
MIN_NODE_MAJOR=20

ROOT=$(cd "$(dirname "$0")/.." && pwd) || exit 1
DATA="${LLM_DATA_DIR:-$ROOT/app-data}"
cd "$ROOT" || exit 1

say() { printf '%s\n' "$*"; }

finish() {
  if [ -t 0 ]; then
    printf '\nPress Enter to close this window. '
    read -r _ || true
  fi
  exit "$1"
}

# fail "what went wrong" "what to do next" ...
fail() {
  say ""
  say "PROBLEM: $1"
  shift
  say ""
  say "What to do next:"
  for line in "$@"; do say "  $line"; done
  finish 1
}

node_ok() {
  "$1" -e "process.exit(Number(process.versions.node.split('.')[0]) >= $MIN_NODE_MAJOR ? 0 : 1)" >/dev/null 2>&1
}

fetch() { # fetch URL FILE
  if command -v curl >/dev/null 2>&1; then
    curl -fL --progress-bar -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -q --show-progress -O "$2" "$1" 2>&1 || wget -q -O "$2" "$1"
  else
    return 127
  fi
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else echo ""; fi
}

install_node() {
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux)  os=linux ;;
    *) return 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64)  arch=x64 ;;
    arm64|aarch64) arch=arm64 ;;
    *) return 1 ;;
  esac
  # The official Linux downloads need the common "glibc" system library (not Alpine's musl).
  if [ "$os" = linux ] && ldd --version 2>&1 | grep -qi musl; then return 1; fi

  name="node-$NODE_VERSION-$os-$arch"
  base="https://nodejs.org/dist/$NODE_VERSION"
  tmp="$DATA/node-download"
  rm -rf "$tmp"
  mkdir -p "$tmp" || return 1

  say "  Downloading Node.js $NODE_VERSION (about 50 MB, one time only)..."
  fetch "$base/$name.tar.gz" "$tmp/node.tar.gz" || { rm -rf "$tmp"; return 1; }

  got=$(sha256_of "$tmp/node.tar.gz")
  if [ -n "$got" ] && fetch "$base/SHASUMS256.txt" "$tmp/sums.txt" 2>/dev/null; then
    want=$(grep " $name.tar.gz\$" "$tmp/sums.txt" | cut -d' ' -f1)
    if [ -z "$want" ] || [ "$got" != "$want" ]; then
      say "  The download did not match its published checksum, so it was thrown away."
      rm -rf "$tmp"
      return 1
    fi
  fi

  say "  Unpacking..."
  tar -xzf "$tmp/node.tar.gz" -C "$tmp" || { rm -rf "$tmp"; return 1; }
  rm -rf "$DATA/node"
  mv "$tmp/$name" "$DATA/node" || { rm -rf "$tmp"; return 1; }
  rm -rf "$tmp"
  node_ok "$DATA/node/bin/node"
}

say "=============================================="
say "  Local AI Chat - easy mode"
say "=============================================="
say ""
say "Step 1 of 2: Checking for Node.js (the small program that runs the chat page)..."

NODE=""
if command -v node >/dev/null 2>&1 && node_ok node; then
  NODE=node
  say "  Found on this computer."
elif node_ok "$DATA/node/bin/node"; then
  NODE="$DATA/node/bin/node"
  say "  Found the private copy in app-data/node."
else
  say "  Not found (or older than version $MIN_NODE_MAJOR). Getting a private copy for this app."
  say "  It goes into the app-data folder only; nothing else on the computer changes."
  if install_node; then
    NODE="$DATA/node/bin/node"
    say "  Done."
  elif [ "$(uname -s)" = Darwin ]; then
    fail "Node.js could not be downloaded automatically." \
      "1. Check that this computer is connected to the internet, then double-click the Start file again." \
      "2. If that does not help: open https://nodejs.org in your browser, download the" \
      "   installer marked \"LTS\", run it, then double-click the Start file again."
  else
    fail "Node.js could not be downloaded automatically." \
      "1. Check that this computer is connected to the internet, then start this file again." \
      "2. If that does not help, install Node.js $MIN_NODE_MAJOR or newer with your system's software app," \
      "   or in a terminal:   Ubuntu/Debian/Mint:  sudo apt install nodejs" \
      "                       Fedora:              sudo dnf install nodejs" \
      "   (or download it from https://nodejs.org), then start this file again."
  fi
fi

mkdir -p "$ROOT/llm-models" 2>/dev/null

say ""
say "Step 2 of 2: Starting the chat. Your browser will open in a moment."
say "  (The first start also downloads the AI engine; the browser page shows the progress.)"

trap ':' INT TERM HUP
"$NODE" "$ROOT/llm-chat/server.js" --easy
code=$?
trap - INT TERM HUP

if [ "$code" -ne 0 ] && [ "$code" -ne 130 ] && [ "$code" -ne 143 ] && [ "$code" -ne 129 ]; then
  fail "The chat app stopped with an error (code $code)." \
    "1. Read the messages above this line; they usually name the cause." \
    "2. Start this file again." \
    "3. If it keeps failing, see the Troubleshooting section of README.md."
fi
exit 0
