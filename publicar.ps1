# Sistema Barbosa · primeira publicação no GitHub Releases (Windows / PowerShell)
# Uso:  powershell -ExecutionPolicy Bypass -File .\publicar.ps1
# Precisa de: git, Node.js, GitHub CLI (gh) -> https://cli.github.com

param([string]$Repo = "sistema-barbosa")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

foreach ($cmd in "git", "node", "npx", "gh") {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Falta instalar: $cmd" }
}

gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { gh auth login -w }
$Usuario = (gh api user --jq .login).Trim()
Write-Host "Conta do GitHub: $Usuario  ·  Repositório: $Usuario/$Repo" -ForegroundColor Cyan

# 1) Chave de assinatura das atualizações (fica só no seu computador)
$PastaChave = Join-Path $HOME ".tauri"
$Chave = Join-Path $PastaChave "sistema-barbosa.key"
$Senha = Read-Host "Crie uma senha para a chave de atualização (guarde bem)"
if (-not (Test-Path $Chave)) {
  New-Item -ItemType Directory -Force -Path $PastaChave | Out-Null
  npm install --no-audit --no-fund | Out-Null
  npx tauri signer generate -w $Chave -p $Senha --ci
} else {
  Write-Host "Usando a chave que já existe em $Chave (use a MESMA senha dela)." -ForegroundColor Yellow
}
$Publica = (Get-Content "$Chave.pub" -Raw).Trim()

# 2) Configura o auto-update no tauri.conf.json
$Conf = "src-tauri/tauri.conf.json"
$Texto = Get-Content $Conf -Raw
$Texto = $Texto.Replace("COLE_AQUI_A_CHAVE_PUBLICA_GERADA_PELO_TAURI_SIGNER", $Publica)
$Texto = $Texto.Replace("https://github.com/SEU_USUARIO/sistema-barbosa/", "https://github.com/$Usuario/$Repo/")
[IO.File]::WriteAllText((Resolve-Path $Conf), $Texto, (New-Object Text.UTF8Encoding $false))

# 3) Git + repositório público + envio
if (-not (Test-Path ".git")) { git init -b main | Out-Null }
git add -A
git commit -m "Sistema Barbosa 0.1.0" 2>$null | Out-Null
gh repo view "$Usuario/$Repo" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  gh repo create "$Usuario/$Repo" --public --source . --remote origin --push --description "Sistema Barbosa - controle de vendas de imóveis na planta"
} else {
  if (-not (git remote 2>$null | Select-String origin)) { git remote add origin "https://github.com/$Usuario/$Repo.git" }
  git push -u origin main
}

# 4) Secrets usados pelo GitHub Actions para assinar a atualização
Get-Content $Chave -Raw | gh secret set TAURI_SIGNING_PRIVATE_KEY -R "$Usuario/$Repo"
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD -R "$Usuario/$Repo" --body $Senha

# 5) Tag da versão -> dispara a release
$Versao = (Get-Content package.json -Raw | ConvertFrom-Json).version
git tag "v$Versao" 2>$null
git push origin "v$Versao"

Write-Host ""
Write-Host "Pronto! A release v$Versao está sendo compilada (leva uns 10 a 15 minutos):" -ForegroundColor Green
Write-Host "  https://github.com/$Usuario/$Repo/actions"
Write-Host "Quando terminar, o instalador fica em:"
Write-Host "  https://github.com/$Usuario/$Repo/releases/latest"
Write-Host ""
Write-Host "IMPORTANTE: guarde $Chave e a senha. Sem eles você não consegue publicar atualizações." -ForegroundColor Yellow
