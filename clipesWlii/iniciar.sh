#!/usr/bin/env zsh
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

echo "======================================================"
echo "  🎬 ClipesWill — Estúdio Pessoal de Cortes Virais"
echo "  100% Gratuito • Local • Sem Marca d'Água"
echo "======================================================"

cleanup() {
  echo "\nEncerrando servidores ClipesWill..."
  [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  exit 0
}
trap cleanup INT TERM

echo "-> Iniciando API Backend FastAPI em http://127.0.0.1:8000 ..."
(
  cd "$BACKEND_DIR"
  "$BACKEND_DIR/.venv/bin/uvicorn" src.main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

sleep 1.5

echo "-> Iniciando Interface Web ClipesWill em http://localhost:5173 ..."
(
  cd "$FRONTEND_DIR"
  npm run dev
) &
FRONTEND_PID=$!

sleep 2
if command -v open >/dev/null 2>&1; then
  open "http://localhost:5173" || true
fi

echo "\n✅ ClipesWill rodando!"
echo "   Painel Web : http://localhost:5173"
echo "   API Docs   : http://127.0.0.1:8000/docs"
echo "   Pressione Ctrl+C para encerrar.\n"

wait
