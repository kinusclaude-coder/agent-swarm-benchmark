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
INSTALL_MISSING=0

usage() {
  cat <<'EOF'
Uso: start_agent_team.sh [caminho-do-repo] [opcoes]

  --kit <caminho>     Origem do kit (padrao: assets/agent-team da skill; ou AGENT_TEAM_KIT_SRC)
  --owner <dono>      codex | glm-omo | gpt-oss-local          (padrao: codex)
  --mode <modo>       qualidade | preservacao | contingencia   (padrao: qualidade)
  --install-missing   Instalar automaticamente as dependencias que faltarem
                      (uv/uvx pelo instalador oficial, OpenCode via npm, OMO via npx)
  --no-crg            Nao executar o bootstrap do code-review-graph
  --no-tests          Nao executar os testes do kit
  --dry-run           Mostrar o plano sem escrever nada
  -h | --help         Esta ajuda

Sem --install-missing o script apenas detecta o que falta e imprime os comandos exatos
de instalacao; nada e baixado nem instalado.

Regras aplicadas: exige repositorio Git, copia o kit sem sobrescrever, preserva
ledger/OWNER/spend existentes, define exatamente um dono com handoff no ledger.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --kit) KIT_SRC="${2:?--kit exige um caminho}"; shift 2 ;;
    --owner) OWNER="${2:?--owner exige um valor}"; shift 2 ;;
    --mode) MODE="${2:?--mode exige um valor}"; shift 2 ;;
    --install-missing) INSTALL_MISSING=1; shift ;;
    --no-crg) RUN_CRG=0; shift ;;
    --no-tests) RUN_TESTS=0; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Erro: opcao desconhecida: $1" >&2; exit 2 ;;
    *) [ -n "$REPO" ] && { echo "Erro: caminho do repo informado duas vezes." >&2; exit 2; }; REPO="$1"; shift ;;
  esac
done

case "$OWNER" in codex|glm-omo|gpt-oss-local|claude) ;; *) echo "Erro: owner invalido: $OWNER" >&2; exit 2 ;; esac
case "$MODE" in qualidade|preservacao|contingencia) ;; *) echo "Erro: mode invalido: $MODE" >&2; exit 2 ;; esac

say()  { printf '%s\n' "$*"; }
warn() { printf 'aviso: %s\n' "$*" >&2; }
die()  { printf 'Erro: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

# 1. Git obrigatorio -----------------------------------------------------------
REPO="$(cd "${REPO:-$PWD}" 2>/dev/null && pwd)" || die "caminho do repositorio inexistente."
command -v git >/dev/null 2>&1 || die "git nao encontrado."
ROOT="$(git -C "$REPO" rev-parse --show-toplevel 2>/dev/null)" \
  || die "execute dentro de um repositorio Git. Rode 'git init' no projeto antes de iniciar o time."
say "Repositorio Git: $ROOT"

# 2. Dependencias externas -----------------------------------------------------
# Comandos exatos de instalacao (impressos quando falta algo; usados com --install-missing).
UV_INSTALL_CMD="curl --proto '=https' --tlsv1.2 -LsSf https://astral.sh/uv/install.sh | sh"
OPENCODE_INSTALL_CMD="npm install -g opencode-ai"
OMO_INSTALL_CMD="npx -y oh-my-opencode-slim@latest install"
OPENCODE_CFG="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
DEPS_PENDING=""

# A skill i-have-adhd nao tem pacote publicado: instala-se clonando o repo em um diretorio
# temporario e copiando apenas skills/i-have-adhd para o diretorio de skills desta versao.
ADHD_REPO="https://github.com/ayghri/i-have-adhd.git"
case "$SKILL_DIR" in
  *"/.codex/"*) SKILLS_HOME="$HOME/.codex/skills" ;;
  *)            SKILLS_HOME="$HOME/.claude/skills" ;;
esac
ADHD_DIR="$SKILLS_HOME/i-have-adhd"
ADHD_INSTALL_CMD="tmp=\"\$(mktemp -d)\" && git clone --depth 1 $ADHD_REPO \"\$tmp/i-have-adhd\" && cp -R \"\$tmp/i-have-adhd/skills/i-have-adhd\" \"$SKILLS_HOME/\" && rm -rf \"\$tmp\""

install_adhd() {
  have git || { warn "git nao encontrado: instale i-have-adhd manualmente ($ADHD_INSTALL_CMD)."; return 1; }
  tmp="$(mktemp -d)" || { warn "nao foi possivel criar diretorio temporario para i-have-adhd."; return 1; }
  if git clone --depth 1 "$ADHD_REPO" "$tmp/i-have-adhd" >/dev/null 2>&1 \
     && [ -d "$tmp/i-have-adhd/skills/i-have-adhd" ]; then
    mkdir -p "$SKILLS_HOME"
    cp -R "$tmp/i-have-adhd/skills/i-have-adhd" "$SKILLS_HOME/" \
      && say "  [ok] i-have-adhd instalada em $ADHD_DIR"
  else
    warn "clone de i-have-adhd falhou; instale manualmente ($ADHD_INSTALL_CMD)."
  fi
  rm -rf "$tmp"
}

omo_installed() {
  [ -d "$OPENCODE_CFG/oh-my-opencode-slim" ] && return 0
  [ -d "$OPENCODE_CFG/plugin/oh-my-opencode-slim" ] && return 0
  if grep -rl 'oh-my-opencode' "$OPENCODE_CFG" >/dev/null 2>&1; then return 0; fi
  return 1
}

need_uv=0; need_opencode=0; need_omo=0; need_adhd=0
have uv && have uvx || need_uv=1
have opencode || need_opencode=1
omo_installed || need_omo=1
[ -f "$ADHD_DIR/SKILL.md" ] || need_adhd=1

say "Dependencias:"
[ "$need_uv" -eq 0 ]       && say "  [ok]        uv + uvx"        || say "  [faltando]  uv/uvx      -> $UV_INSTALL_CMD"
[ "$need_opencode" -eq 0 ] && say "  [ok]        opencode"        || say "  [faltando]  opencode    -> $OPENCODE_INSTALL_CMD"
[ "$need_omo" -eq 0 ]      && say "  [ok]        oh-my-opencode-slim" || say "  [faltando]  oh-my-opencode-slim -> $OMO_INSTALL_CMD"
[ "$need_adhd" -eq 0 ]     && say "  [ok]        i-have-adhd"     || say "  [faltando]  i-have-adhd -> $ADHD_INSTALL_CMD"
say "  [info]      code-review-graph roda via uvx, sem instalacao dedicada:"
say "              uvx --from code-review-graph code-review-graph status"

if [ $((need_uv + need_opencode + need_omo + need_adhd)) -eq 0 ]; then
  say "Dependencias: tudo presente."
elif [ "$INSTALL_MISSING" -eq 0 ]; then
  say "Nada foi instalado. Rode os comandos acima ou repita com --install-missing."
  DEPS_PENDING="dependencias faltando (rode com --install-missing ou instale manualmente)"
elif [ "$DRY_RUN" -eq 1 ]; then
  [ "$need_uv" -eq 1 ]       && say "  [dry-run] rodaria: $UV_INSTALL_CMD"
  [ "$need_opencode" -eq 1 ] && say "  [dry-run] rodaria: $OPENCODE_INSTALL_CMD"
  [ "$need_omo" -eq 1 ]      && say "  [dry-run] rodaria: $OMO_INSTALL_CMD"
  [ "$need_adhd" -eq 1 ]     && say "  [dry-run] rodaria: $ADHD_INSTALL_CMD"
else
  # Instala somente o que esta faltando. Nunca reinstala o que ja existe.
  if [ "$need_uv" -eq 1 ]; then
    if ! have curl; then
      warn "curl nao encontrado: instale uv manualmente ($UV_INSTALL_CMD)."
    else
      say "Instalando uv (instalador oficial Astral, HTTPS + TLS 1.2 obrigatorios)..."
      curl --proto '=https' --tlsv1.2 -LsSf https://astral.sh/uv/install.sh | sh \
        || warn "instalacao do uv falhou."
      # o instalador oficial coloca os binarios em ~/.local/bin
      case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) PATH="$HOME/.local/bin:$PATH"; export PATH ;; esac
    fi
  fi
  if [ "$need_opencode" -eq 1 ]; then
    if ! have npm; then
      warn "npm nao encontrado: instale Node.js e rode '$OPENCODE_INSTALL_CMD'."
    else
      say "Instalando OpenCode via npm..."
      npm install -g opencode-ai || warn "instalacao do OpenCode falhou."
    fi
  fi
  if [ "$need_omo" -eq 1 ]; then
    if ! have npx; then
      warn "npx nao encontrado: instale Node.js e rode '$OMO_INSTALL_CMD'."
    else
      say "Instalando oh-my-opencode-slim via npx..."
      npx -y oh-my-opencode-slim@latest install || warn "instalacao do oh-my-opencode-slim falhou."
    fi
  fi
  if [ "$need_adhd" -eq 1 ]; then
    say "Instalando i-have-adhd (git clone --depth 1 em diretorio temporario)..."
    install_adhd
  fi

  # Validacao pos-instalacao: os comandos precisam responder de fato.
  say "Validando dependencias apos a instalacao:"
  fail=""
  if have uv && have uvx; then say "  [ok] $(uv --version 2>/dev/null || echo uv) / uvx"; else fail="$fail uv/uvx"; fi
  if have opencode; then say "  [ok] opencode $(opencode --version 2>/dev/null || true)"; else fail="$fail opencode"; fi
  if omo_installed; then say "  [ok] oh-my-opencode-slim"; else fail="$fail oh-my-opencode-slim"; fi
  if [ -f "$ADHD_DIR/SKILL.md" ]; then say "  [ok] i-have-adhd"; else fail="$fail i-have-adhd"; fi
  if have uvx && uvx --from code-review-graph code-review-graph --help >/dev/null 2>&1; then
    say "  [ok] code-review-graph via uvx"
  else
    say "  [aviso] code-review-graph nao respondeu via uvx (sera tentado no passo do CRG)"
  fi
  if [ -n "$fail" ]; then
    warn "ainda faltando:$fail — instale manualmente com os comandos listados acima."
    DEPS_PENDING="ainda faltando:$fail"
  fi
fi

# 3. Kit de origem -------------------------------------------------------------
[ -n "$KIT_SRC" ] || KIT_SRC="$SKILL_DIR/assets/agent-team"
KIT_SRC="$(cd "$KIT_SRC" 2>/dev/null && pwd)" || die "kit nao encontrado em '$KIT_SRC'."
for required in HARD_RULES.md ROUTING.md scripts/team.mjs scripts/status.mjs scripts/bootstrap-crg.sh scripts/dedup-codex-hooks.mjs \
                context/STATUS.md config/agents.json githooks/post-commit githooks/pre-commit; do
  [ -f "$KIT_SRC/$required" ] || die "kit incompleto: falta $required em $KIT_SRC."
done
DEST="$ROOT/agent-team"
[ "$KIT_SRC" = "$DEST" ] && die "origem e destino sao o mesmo diretorio."
say "Kit de origem: $KIT_SRC"

# 4. Copia sem sobrescrever ----------------------------------------------------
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

# 5. Perfil do projeto ---------------------------------------------------------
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

# 6. Dono da rodada ------------------------------------------------------------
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

# 7. Testes do kit -------------------------------------------------------------
if [ "$RUN_TESTS" -eq 0 ] || [ "$DRY_RUN" -eq 1 ]; then
  say "Testes do kit: pulados."
elif ! command -v node >/dev/null 2>&1; then
  warn "node nao encontrado: testes do kit nao executados."
else
  say "Testes do kit:"
  (cd "$DEST" && node --test test/*.test.mjs) || die "testes do kit falharam. Teste vermelho encerra a tarefa como incompleta."
fi

# 8. Bootstrap CRG -------------------------------------------------------------
if [ "$RUN_CRG" -eq 0 ] || [ "$DRY_RUN" -eq 1 ]; then
  say "CRG: pulado (rode agent-team/scripts/bootstrap-crg.sh quando quiser)."
elif ! command -v uvx >/dev/null 2>&1; then
  warn "uvx nao encontrado: CRG nao configurado. Instale uv ($UV_INSTALL_CMD) ou repita com --install-missing, e rode agent-team/scripts/bootstrap-crg.sh."
else
  say "CRG: configurando code-review-graph..."
  (cd "$ROOT" && "$DEST/scripts/bootstrap-crg.sh") \
    || warn "bootstrap CRG falhou; siga sem grafo e registre o limite no ledger."
fi

# 9. Resumo --------------------------------------------------------------------
cat <<EOF

Pronto. Proximos passos:
  1. Preencher agent-team/context/PROJECT.md (objetivo, aceite verificavel, risco).
  2. cd agent-team && node scripts/team.mjs doctor
  3. node scripts/team.mjs route "<tarefa>" --risk <baixo|medio|alto|critico>
  4. node scripts/team.mjs packet ../prompts/tarefa.md <arquivos> antes de delegar.
  5. A cada troca de estado: node scripts/team.mjs update-status --lane <lane> --modelo <nome> \
     --tarefa <resumo> --eta <estimativa> --estado <em andamento|teste|bloqueado|concluido>
     e repita a linha na mensagem de andamento (a UI nativa nao e modificavel por skill).

Lembretes de politica: um unico dono por rodada; cloud so com autorizacao do projeto;
lanes paralelas em worktrees separados; toda troca de dono deixa handoff no ledger;
nenhuma chave entra no kit.
EOF
[ -n "$DEPS_PENDING" ] && say "Dependencias: $DEPS_PENDING"
exit 0
