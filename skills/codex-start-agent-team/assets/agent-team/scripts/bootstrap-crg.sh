#!/usr/bin/env bash
set -euo pipefail

if ! git rev-parse --show-toplevel >/dev/null 2>&1; then
  echo "Erro: execute este script dentro de um repositorio Git." >&2
  exit 1
fi

if ! command -v uvx >/dev/null 2>&1; then
  echo "Erro: uvx nao foi encontrado. Instale uv antes de continuar." >&2
  exit 1
fi

echo "Configurando code-review-graph para Codex e OpenCode neste repositorio..."
uvx --from code-review-graph code-review-graph install --platform codex
uvx --from code-review-graph code-review-graph install --platform opencode
uvx --from code-review-graph code-review-graph build
uvx --from code-review-graph code-review-graph status
