#!/usr/bin/env bash
# Sistema Barbosa · primeira publicação no GitHub Releases (macOS / Linux / Git Bash)
# Uso:  bash publicar.sh [nome-do-repo]
set -euo pipefail
cd "$(dirname "$0")"
REPO="${1:-sistema-barbosa}"

for c in git node npx gh; do command -v "$c" >/dev/null || { echo "Falta instalar: $c"; exit 1; }; done
gh auth status >/dev/null 2>&1 || gh auth login -w
USUARIO="$(gh api user --jq .login)"
echo "Conta do GitHub: $USUARIO · Repositório: $USUARIO/$REPO"

CHAVE="$HOME/.tauri/sistema-barbosa.key"
read -r -s -p "Crie uma senha para a chave de atualização (guarde bem): " SENHA; echo
if [ ! -f "$CHAVE" ]; then
  mkdir -p "$HOME/.tauri"
  npm install --no-audit --no-fund >/dev/null
  npx tauri signer generate -w "$CHAVE" -p "$SENHA" --ci
else
  echo "Usando a chave que já existe em $CHAVE (use a MESMA senha dela)."
fi
PUBLICA="$(tr -d '\r\n' < "$CHAVE.pub")"

node -e '
const fs=require("fs"),f="src-tauri/tauri.conf.json";
let t=fs.readFileSync(f,"utf8");
t=t.replace("COLE_AQUI_A_CHAVE_PUBLICA_GERADA_PELO_TAURI_SIGNER",process.argv[1])
   .replace("https://github.com/SEU_USUARIO/sistema-barbosa/",`https://github.com/${process.argv[2]}/${process.argv[3]}/`);
fs.writeFileSync(f,t);' "$PUBLICA" "$USUARIO" "$REPO"

[ -d .git ] || git init -b main >/dev/null
git add -A
git commit -m "Sistema Barbosa 0.1.0" >/dev/null || true
if gh repo view "$USUARIO/$REPO" >/dev/null 2>&1; then
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$USUARIO/$REPO.git"
  git push -u origin main
else
  gh repo create "$USUARIO/$REPO" --public --source . --remote origin --push --description "Sistema Barbosa - controle de vendas de imóveis na planta"
fi

gh secret set TAURI_SIGNING_PRIVATE_KEY -R "$USUARIO/$REPO" < "$CHAVE"
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD -R "$USUARIO/$REPO" --body "$SENHA"

VERSAO="$(node -p 'require("./package.json").version')"
git tag "v$VERSAO" 2>/dev/null || true
git push origin "v$VERSAO"

echo
echo "Pronto! A release v$VERSAO está sendo compilada (uns 10 a 15 minutos):"
echo "  https://github.com/$USUARIO/$REPO/actions"
echo "Instalador quando terminar: https://github.com/$USUARIO/$REPO/releases/latest"
echo "IMPORTANTE: guarde $CHAVE e a senha. Sem eles não dá pra publicar atualizações."
