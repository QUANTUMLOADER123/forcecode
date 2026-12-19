#!/usr/bin/env bash
# Forcecode — быстрый запуск (Linux / macOS). Двойной клик или: bash start.sh
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js не найден. Скачай LTS с https://nodejs.org и запусти снова."
  read -r -p "Enter..."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Устанавливаю зависимости (первый запуск — до минуты)..."
  npm install
fi

if [ ! -f dist/index.html ]; then
  echo "Собираю приложение..."
  npm run build
fi

echo
echo "Forcecode запущен: http://localhost:4173"
echo "Остановить — Ctrl+C в этом окне."
echo
(xdg-open http://localhost:4173 >/dev/null 2>&1 || open http://localhost:4173 >/dev/null 2>&1 || true)
npm run preview
