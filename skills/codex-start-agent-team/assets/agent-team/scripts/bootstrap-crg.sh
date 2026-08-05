#!/usr/bin/env bash
set -euo pipefail

# Bootstrap do code-review-graph (CRG) para este repositorio.
#
# Alem de instalar o CRG, este script corrige um defeito do proprio pacote
# `code-review-graph`: ele grava todos os hooks com chamada nua ao binario,
#
#     if command -v code-review-graph >/dev/null 2>&1; then
#         code-review-graph update || true
#     fi
#
# mas o binario nao fica no PATH -- so existe via `uvx`. A guarda `command -v`
# e sempre falsa, entao o bloco inteiro e pulado, e o `|| true` esconde o resto.
# Resultado observado em producao: o grafo envelhece em silencio por uma fase
# inteira e ninguem percebe. O proprio pacote ja usa `uvx code-review-graph
# serve` para o MCP; a inconsistencia esta apenas nos hooks.
#
# Sem esta correcao, todo projeto novo nasce com o mesmo defeito.
#
# COMO TESTAR ESTE SCRIPT -- leia antes de rodar para validar alguma mudanca.
#
# Ele escreve em ~/.codex/hooks.json e em ~/.config/opencode/plugins/, que sao
# configuracao da maquina, nao do repositorio. Rodar o teste com o HOME real
# corrompe a config de quem estiver usando Codex ou OpenCode naquele momento --
# ja aconteceu. Isole sempre:
#
#     env HOME=/caminho/para/home-falso UV_CACHE_DIR="$HOME/.cache/uv" \
#         bash agent-team/scripts/bootstrap-crg.sh
#
# O instalador resolve os dois caminhos via `Path.home()`, que respeita $HOME,
# entao um HOME falso isola de fato. Crie nele `.codex/` e `.config/opencode/`
# antes. Rode duas vezes: o defeito de duplicacao so aparece na segunda.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"

crg() { uvx --from code-review-graph code-review-graph "$@"; }

# Onde o Git guarda os hooks NATIVOS deste repositorio.
#
# Duas armadilhas, ambas ja tendo causado bug:
#
# 1. Nao suponha `$root/.git/hooks`: em worktree, `.git` e um ARQUIVO apontando
#    para o gitdir, entao esse caminho nao existe e a deteccao conclui que nao ha
#    hook nenhum -- desligando hooks de terceiro em silencio ao ativar o
#    core.hooksPath. O kit roda as lanes em worktree, entao esse e o caso comum.
#
# 2. Nao use `--git-path hooks`: ele RESPEITA o core.hooksPath. Depois que o
#    ativamos, passa a responder `.githooks`, e quem for aposentar o pre-commit
#    morto do CRG acaba movendo o nosso proprio escudo. `--git-common-dir` ignora
#    a config e aponta para o gitdir compartilhado, que e o que queremos.
hooks_dir() {
  local root="$1" d
  d="$(git -C "$root" rev-parse --git-common-dir 2>/dev/null)" || return 1
  case "$d" in
    /*) printf '%s\n' "$d/hooks" ;;
    *)  printf '%s\n' "$root/$d/hooks" ;;
  esac
}

# Lista hooks que NAO sao nossos nem do CRG -- os que seriam desligados sem
# aviso se ativassemos o core.hooksPath.
foreign_hooks() {
  local root="$1" dir h base out=""
  dir="$(hooks_dir "$root")" || return 0
  [ -d "$dir" ] || return 0
  for h in "$dir"/*; do
    [ -f "$h" ] || continue
    base="$(basename "$h")"
    case "$base" in *.sample|*.bak|*.pre-uvx-fix|*.morto-backup) continue ;; esac
    # Hook do proprio CRG: sera substituido pelo nosso, nao conta como terceiro.
    grep -q 'code-review-graph' "$h" 2>/dev/null && continue
    out="$out $base"
  done
  printf '%s\n' "${out# }"
}

# --- 1. Instalacao padrao do CRG ---------------------------------------------

run_install() {
  echo "Configurando code-review-graph para Codex e OpenCode neste repositorio..."
  crg install --platform codex
  crg install --platform opencode
  crg build
}

# --- 2. Correcao das chamadas nuas -------------------------------------------
# Idempotente: o grupo opcional `(uvx )?` absorve um prefixo ja existente, entao
# rodar o bootstrap duas vezes nao gera `uvx uvx`.

fix_bare_calls() {
  local path="$1" label="$2" tmp
  [ -f "$path" ] || return 0
  grep -q 'code-review-graph' "$path" 2>/dev/null || return 0

  # Duas armadilhas neste sed:
  #
  # 1. O delimitador do `s` NAO pode ser `|`: as alternativas do grupo
  #    (update|status|...) fechariam o comando cedo, o sed falharia em silencio
  #    e a correcao nao aconteceria. Por isso `#`.
  #
  # 2. So reescrevemos em POSICAO DE COMANDO -- inicio de linha, depois de
  #    `&&`/`;`/`||`, ou dentro de crase. Sem essa ancora, o sed tambem
  #    reescrevia prosa, como "statusMessage": "Checking code-review-graph
  #    status", que nao e comando nenhum.
  tmp="$path.crg-tmp.$$"
  if ! sed -E \
      -e 's#command -v code-review-graph#command -v uvx#g' \
      -e 's#(^[[:space:]]*|\&\& |; |\|\| |`)(uvx )?code-review-graph (update|status|detect-changes)#\1uvx code-review-graph \3#g' \
      "$path" > "$tmp"; then
    rm -f "$tmp"
    echo "  ERRO: nao consegui reescrever $label. Corrija a mao:" >&2
    echo "        troque 'code-review-graph <cmd>' por 'uvx code-review-graph <cmd>'." >&2
    return 1
  fi

  if cmp -s "$path" "$tmp"; then
    rm -f "$tmp"
    echo "  ja correto: $label"
  else
    cp "$path" "$path.pre-uvx-fix"
    cat "$tmp" > "$path"
    rm -f "$tmp"
    echo "  corrigido: $label (backup em $(basename "$path").pre-uvx-fix)"
  fi
}

# O plugin de opencode que o instalador escreve nao tem so "chamada nua": ele usa
# `app.on(...)`, que nao existe na API de plugin do opencode, e escuta eventos
# (`file.edited`, `session.created`) que tambem nao existem. Ele quebra no
# carregamento com "app.on is not a function" e nenhuma linha dele jamais roda.
# Trocar `code-review-graph` por `uvx code-review-graph` ali seria consertar
# codigo morto -- o arquivo inteiro precisa ser substituido.
substituir_plugin_opencode() {
  local destino="$1" label="$2" modelo="$ROOT/agent-team/templates/crg-plugin.ts"
  [ -f "$destino" ] || return 0
  if [ ! -f "$modelo" ]; then
    echo "  aviso: agent-team/templates/crg-plugin.ts ausente; $label nao corrigido" >&2
    return 0
  fi
  # Detectamos pela AUSENCIA do nosso marcador, nao pela presenca do defeito:
  # o template cita `app.on(` no proprio comentario, entao procurar por isso
  # faria o bootstrap trocar o arquivo correto por ele mesmo toda vez.
  if grep -q 'agent-team:crg-plugin-corrigido' "$destino" 2>/dev/null; then
    echo "  ja correto: $label"
    return 0
  fi
  cp "$destino" "$destino.quebrado"
  cp "$modelo" "$destino"
  echo "  substituido: $label (quebrado em $(basename "$destino").quebrado)"
}

run_fixes() {
  echo "Corrigindo o que o instalador deixou quebrado..."
  fix_bare_calls "$HOME/.codex/hooks.json" "~/.codex/hooks.json"
  substituir_plugin_opencode "$HOME/.config/opencode/plugins/crg-plugin.ts" "plugin global do opencode"
  substituir_plugin_opencode "$ROOT/.opencode/plugins/crg-plugin.ts"        "plugin do opencode no projeto"
}

# O instalador do CRG so reconhece a propria entrada literal em
# ~/.codex/hooks.json. Depois que a corrigimos para `uvx`, ele deixa de
# reconhece-la e ACRESCENTA outra copia -- entao o update do grafo passa a rodar
# duas vezes por tool use. Removemos as repetidas a cada bootstrap.
#
# A logica mora em scripts/dedup-codex-hooks.mjs para poder ser testada sem
# instalar nada; ver test/bootstrap-crg.test.mjs.
dedup_codex_hooks() {
  local path="$HOME/.codex/hooks.json"
  [ -f "$path" ] || return 0
  if ! command -v node >/dev/null 2>&1; then
    echo "  aviso: node ausente; nao deduplicei ~/.codex/hooks.json" >&2
    return 0
  fi
  node "$SCRIPT_DIR/dedup-codex-hooks.mjs" "$path"
}

# --- 3. Hooks git versionados ------------------------------------------------
# .git/hooks nunca sai em clone. .githooks e diretorio comum, entra no git e
# viaja junto -- por isso os hooks do time moram la.

install_githooks() {
  local src="$ROOT/agent-team/githooks" f
  [ -d "$src" ] || { echo "  aviso: agent-team/githooks ausente, hooks nao instalados"; return 0; }
  mkdir -p "$ROOT/.githooks"
  for f in post-commit pre-commit; do
    [ -f "$src/$f" ] || continue
    if [ -f "$ROOT/.githooks/$f" ]; then
      echo "  preservado: .githooks/$f (ja existia)"
    else
      cp "$src/$f" "$ROOT/.githooks/$f"
      chmod +x "$ROOT/.githooks/$f"
      echo "  instalado: .githooks/$f"
    fi
  done
}

# core.hooksPath SUBSTITUI o diretorio de hooks inteiro: tudo que estiver em
# .git/hooks para de rodar, sem aviso. Por isso so ativamos quando nao ha hook
# de terceiro em jogo.
set_hooks_path() {
  local current others hdir
  current="$(git -C "$ROOT" config core.hooksPath 2>/dev/null || true)"

  if [ "$current" = ".githooks" ]; then
    echo "  core.hooksPath ja aponta para .githooks"
    return 0
  fi
  if [ -n "$current" ]; then
    echo "  AVISO: core.hooksPath ja aponta para '$current'; nao alterado." >&2
    echo "         Integre .githooks/post-commit nesse gerenciador manualmente." >&2
    return 0
  fi

  others="$(foreign_hooks "$ROOT")"

  if [ -d "$ROOT/.husky" ] || [ -n "$others" ]; then
    echo "  AVISO: hooks de terceiro presentes ($(echo "${others:-.husky}" | xargs))." >&2
    echo "         core.hooksPath NAO foi ativado para nao desliga-los." >&2
    echo "         Integre .githooks/post-commit no gerenciador existente." >&2
    return 0
  fi

  # core.hooksPath e configuracao do repositorio, nao do worktree: ativar daqui
  # vale para todos os worktrees. Como o valor e relativo, cada um resolve para
  # o proprio .githooks -- que e o efeito desejado, mas convem dizer em voz alta.
  if [ ! -d "$ROOT/.git" ]; then
    echo "  nota: rodando em worktree; core.hooksPath vale para o repositorio inteiro."
  fi

  git -C "$ROOT" config core.hooksPath .githooks
  echo "  core.hooksPath = .githooks"

  # O pre-commit morto do CRG fica inerte com o hooksPath novo; aposenta para
  # nao confundir quem for depurar depois. Pergunta ao git onde ele esta: em
  # worktree nao e `$ROOT/.git/hooks`.
  hdir="$(hooks_dir "$ROOT")" || return 0
  if [ -f "$hdir/pre-commit" ] \
     && grep -q 'code-review-graph' "$hdir/pre-commit" 2>/dev/null; then
    mv "$hdir/pre-commit" "$hdir/pre-commit.morto-backup"
    echo "  aposentado: $hdir/pre-commit -> pre-commit.morto-backup"
  fi
}

# --- 4. Ordem de execucao ----------------------------------------------------

main() {
  ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
    echo "Erro: execute este script dentro de um repositorio Git." >&2
    exit 1
  }

  if ! command -v uvx >/dev/null 2>&1; then
    echo "Erro: uvx nao foi encontrado. Instale uv antes de continuar." >&2
    exit 1
  fi

  run_install
  run_fixes
  dedup_codex_hooks

  echo "Instalando hooks versionados..."
  install_githooks
  set_hooks_path

  echo
  crg status
  echo
  echo "Portao de frescor: compare 'Built at commit' acima com \`git rev-parse HEAD\`."
  echo "Depois de cada commit, .git/crg-last-update registra sha e status do update."
}

# Executado direto roda tudo; `source` expoe apenas as funcoes, que e como
# test/bootstrap-crg.test.mjs as exercita sem instalar nada.
if [ "${BASH_SOURCE[0]:-$0}" = "${0}" ]; then
  main "$@"
fi
