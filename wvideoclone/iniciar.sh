#!/usr/bin/env zsh
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

PORT="${ESTUDIO_CLONE_PORT:-8090}"
URL="http://127.0.0.1:${PORT}"
export PATH="$ROOT_DIR/data/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

echo "======================================================"
echo "  🎙️🎬 Estúdio Clone — Voz & Vídeo IA (Português)"
echo "======================================================"

if [[ ! -x "$ROOT_DIR/.venv/bin/uvicorn" ]]; then
  echo "❌ Ambiente virtual não encontrado em $ROOT_DIR/.venv"
  exit 1
fi

# Se o Estúdio Clone já estiver rodando na porta, apenas abre o navegador
if curl -fsS "${URL}/api/health" 2>/dev/null | grep -q "Estúdio Clone"; then
  echo "✅ Estúdio Clone já está ativo em ${URL} — abrindo navegador..."
  open "${URL}" 2>/dev/null || xdg-open "${URL}" 2>/dev/null || true
  exit 0
fi

cleanup() {
  echo "\nEncerrando Estúdio Clone..."
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
  exit 0
}
trap cleanup INT TERM

echo "-> Subindo servidor local em ${URL} ..."
"$ROOT_DIR/.venv/bin/uvicorn" backend.main:app --host 127.0.0.1 --port "$PORT" &
SERVER_PID=$!

for _ in {1..30}; do
  if curl -fsS "${URL}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.4
done

open "${URL}" 2>/dev/null || xdg-open "${URL}" 2>/dev/null || true

echo "\n✅ Estúdio Clone pronto!"
echo "   Acesse: ${URL}"
echo "   Pressione Ctrl+C nesta janela quando quiser encerrar.\n"

wait "$SERVER_PID"
