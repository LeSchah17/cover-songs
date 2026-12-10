#!/bin/zsh -il
# Double-click in Finder to start the local dev server (http://127.0.0.1:3000).
# Stop it with Ctrl+C or by closing the window.
cd "${0:A:h}" || exit 1
echo "node $(node -v 2>/dev/null || echo 'not found') · pnpm $(pnpm -v 2>/dev/null || echo 'not found')"
[ -f .env ] || cp .env.example .env
pnpm install --frozen-lockfile && pnpm dev
echo; read -k1 "?Server stopped. Press any key to close."
