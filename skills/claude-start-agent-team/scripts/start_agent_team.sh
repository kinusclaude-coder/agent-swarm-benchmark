#!/usr/bin/env bash
# Inicia o time de agentes em um repositorio novo, de forma deterministica e idempotente.
# Nunca sobrescreve arquivo existente e nunca grava chaves.
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO=""
KIT_SRC="${AGENT_TEAM_KIT_SRC:-}"
OWNER="codex"
MODE="qualidade"
RUN_CRG=1
RUN_TESTS=1
DRY_RUN=0

usage() {
  cat <<'EOF'
Uso: start_agent_team.sh [caminho-do-repo] [opcoes]

  --kit <caminho>     Origem do kit (padrao: assets/agent-team da skill; ou AGENT_TEAM_KIT_SRC)
  --owner <dono>      codex | glm-omo | gpt-oss-local          (padrao: codex)
  --mode <modo>       qualidade | preservacao | contingencia   (padrao: qualidade)
  --no-crg            Nao executar o bootstrap do code-review-graph
  --no-tests          Nao executar os testes do kit
  --dry-run           Mostrar o plano sem escrever nada
  -h | --help         Esta ajuda

Regras aplicadas: exige repositorio Git, copia o kit sem sobrescrever, preserva
ledger/OWNER/spend existentes, define exatamente um dono com handoff no ledger.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --kit) KIT_SRC="${2:?--kit exige um caminho}"; shift 2 ;;
    --owner) OWNER="${2:?--owner exige um valor}"; shift 2 ;;
    --mode) MODE="${2:?--mode exige um valor}"; shift 2 ;;
    --no-crg) RUN_CRG=0; shift ;;
    --no-tests) RUN_TESTS=0; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Erro: opcao desconhecida: $1" >&2; exit 2 ;;
    *) [ -n "$REPO" ] && { echo "Erro: caminho do repo informado duas vezes." >&2; exit 2; }; REPO="$1"; shift ;;
  esac
done

case "$OWNER" in codex|glm-omo|gpt-oss-local) ;; *) echo "Erro: owner invalido: $OWNER" >&2; exit 2 ;; esac
case "$MODE" in qualidade|preservacao|contingencia) ;; *) echo "Erro: mode invalido: $MODE" >&2; exit 2 ;; esac

say()  { printf '%s\n' "$*"; }
warn() { printf 'aviso: %s\n' "$*" >&2; }
die()  { printf 'Erro: %s\n' "$*" >&2; exit 1; }

# 1. Git obrigatorio -----------------------------------------------------------
REPO="$(cd "${REPO:-$PWD}" 2>/dev/null && pwd)" || die "caminho do repositorio inexistente."
command -v git >/dev/null 2>&1 || die "git nao encontrado."
ROOT="$(git -C "$REPO" rev-parse --show-toplevel 2>/dev/null)" \
  || die "execute dentro de um repositorio Git. Rode 'git init' no projeto antes de iniciar o time."
say "Repositorio Git: $ROOT"

# 2. Kit de origem -------------------------------------------------------------
[ -n "$KIT_SRC" ] || KIT_SRC="$SKILL_DIR/assets/agent-team"
KIT_SRC="$(cd "$KIT_SRC" 2>/dev/null && pwd)" || die "kit nao encontrado em '$KIT_SRC'."
for required in HARD_RULES.md ROUTING.md scripts/team.mjs scripts/bootstrap-crg.sh config/agents.json; do
  [ -f "$KIT_SRC/$required" ] || die "kit incompleto: falta $required em $KIT_SRC."
done
DEST="$ROOT/agent-team"
[ "$KIT_SRC" = "$DEST" ] && die "origem e destino sao o mesmo diretorio."
say "Kit de origem: $KIT_SRC"

# 3. Copia sem sobrescrever ----------------------------------------------------
copied=0; preserved=0
while IFS= read -r rel; do
  src="$KIT_SRC/$rel"; dst="$DEST/$rel"
  if [ -e "$dst" ]; then
    preserved=$((preserved + 1))
    continue
  fi
  copied=$((copied + 1))
  if [ "$DRY_RUN" -eq 1 ]; then
    say "  [dry-run] copiaria agent-team/$rel"
  else
    mkdir -p "$(dirname "$dst")"
    cp "$src" "$dst"
  fi
done < <(cd "$KIT_SRC" && find . -type f \
  -not -path './.git/*' -not -path './node_modules/*' -not -name '.DS_Store' \
  | sed 's|^\./||' | sort)
say "Kit: $copied arquivo(s) novo(s), $preserved preservado(s) sem sobrescrever."
[ "$DRY_RUN" -eq 0 ] && chmod +x "$DEST/scripts/bootstrap-crg.sh" 2>/dev/null || true

# 4. Perfil do projeto ---------------------------------------------------------
PROFILE="$DEST/context/PROJECT.md"
detect_tests() {
  if [ -f "$ROOT/package.json" ] && grep -q '"test"' "$ROOT/package.json"; then echo "npm test"
  elif [ -f "$ROOT/pyproject.toml" ] || [ -f "$ROOT/pytest.ini" ]; then echo "pytest"
  elif [ -f "$ROOT/Cargo.toml" ]; then echo "cargo test"
  elif [ -f "$ROOT/go.mod" ]; then echo "go test ./..."
  else echo "definir antes da primeira tarefa"; fi
}
if [ -f "$PROFILE" ]; then
  say "Perfil: context/PROJECT.md ja existe, mantido como esta."
elif [ "$DRY_RUN" -eq 1 ]; then
  say "  [dry-run] criaria agent-team/context/PROJECT.md a partir do template"
else
  TESTS_CMD="$(detect_tests)"
  awk -v repo="$(basename "$ROOT")" -v tests="$TESTS_CMD" -v owner="$OWNER" -v wt="$ROOT" '
    !r && /^- Repositorio:/            { print "- Repositorio: " repo; r=1; next }
    !t && /^- Comandos de teste:/      { print "- Comandos de teste: " tests; t=1; next }
    !c && /^- Cloud permitido:/        { print "- Cloud permitido: local somente (mudar exige autorizacao explicita do projeto)"; c=1; next }
    !d && /^- Dono inicial da rodada:/ { print "- Dono inicial da rodada: " owner; d=1; next }
    !w && /^- Worktree do dono:/       { print "- Worktree do dono: " wt; w=1; next }
    { print }
  ' "$DEST/templates/PROJECT.md" > "$PROFILE"
  say "Perfil: context/PROJECT.md criado (testes detectados: $TESTS_CMD; cloud: local somente)."
fi

# 5. Dono da rodada ------------------------------------------------------------
if [ "$DRY_RUN" -eq 1 ]; then
  say "  [dry-run] definiria dono '$OWNER' (modo $MODE) se OWNER.md estiver em aberto"
elif ! command -v node >/dev/null 2>&1; then
  warn "node nao encontrado: defina o dono manualmente em agent-team/context/OWNER.md."
elif (cd "$DEST" && node scripts/team.mjs owner >/dev/null 2>&1); then
  say "Dono: OWNER.md ja valido, preservado sem alteracao."
else
  (cd "$DEST" && node scripts/team.mjs owner set "$OWNER" --mode "$MODE" --worktree "$ROOT" \
    --reason "inicio do time de agentes neste repositorio") \
    || die "falha ao definir o dono da rodada."
fi

# 6. Testes do kit -------------------------------------------------------------
if [ "$RUN_TESTS" -eq 0 ] || [ "$DRY_RUN" -eq 1 ]; then
  say "Testes do kit: pulados."
elif ! command -v node >/dev/null 2>&1; then
  warn "node nao encontrado: testes do kit nao executados."
else
  say "Testes do kit:"
  (cd "$DEST" && node --test test/*.test.mjs) || die "testes do kit falharam. Teste vermelho encerra a tarefa como incompleta."
fi

# 7. Bootstrap CRG -------------------------------------------------------------
if [ "$RUN_CRG" -eq 0 ] || [ "$DRY_RUN" -eq 1 ]; then
  say "CRG: pulado (rode agent-team/scripts/bootstrap-crg.sh quando quiser)."
elif ! command -v uvx >/dev/null 2>&1; then
  warn "uvx nao encontrado: CRG nao configurado. Instale uv e rode agent-team/scripts/bootstrap-crg.sh."
else
  say "CRG: configurando code-review-graph..."
  (cd "$ROOT" && "$DEST/scripts/bootstrap-crg.sh") \
    || warn "bootstrap CRG falhou; siga sem grafo e registre o limite no ledger."
fi

# 8. Resumo --------------------------------------------------------------------
cat <<EOF

Pronto. Proximos passos:
  1. Preencher agent-team/context/PROJECT.md (objetivo, aceite verificavel, risco).
  2. cd agent-team && node scripts/team.mjs doctor
  3. node scripts/team.mjs route "<tarefa>" --risk <baixo|medio|alto|critico>
  4. node scripts/team.mjs packet ../prompts/tarefa.md <arquivos> antes de delegar.

Lembretes de politica: um unico dono por rodada; cloud so com autorizacao do projeto;
lanes paralelas em worktrees separados; toda troca de dono deixa handoff no ledger;
nenhuma chave entra no kit.
EOF
