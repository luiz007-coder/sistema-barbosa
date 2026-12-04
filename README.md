# Sistema Barbosa

App de computador para controlar vendas de imóveis na planta: ficha da venda, plano da entrada (sinal, mensais e intermediárias), financiamento na entrega, corretagem e acompanhamento dos pagamentos.

Feito com **Tauri 2 + React + TypeScript + SQLite**. Instala como um programa normal e se atualiza sozinho pelo **GitHub Releases**.

---

## 1. Rodar no seu computador

Pré-requisitos (uma vez só):

- **Node.js 22** ou mais novo
- **Rust** (https://rustup.rs)
- **Windows:** "Desktop development with C++" do Visual Studio Build Tools. O WebView2 já vem no Windows 10/11.
- **Linux:** `sudo apt install libwebkit2gtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev`

```bash
npm install
npm run tauri dev
```

A primeira compilação do Rust demora alguns minutos. As próximas são rápidas.

## 2. Configurar a atualização automática (uma vez só)

O app só aceita atualizações assinadas por você.

1. **Gere o par de chaves**:

   ```bash
   npx tauri signer generate -w ~/.tauri/sistema-barbosa.key
   ```

   Guarde a senha que você escolher. **Nunca** suba o arquivo `.key` para o GitHub.

2. **Cole a chave pública** (conteúdo de `~/.tauri/sistema-barbosa.key.pub`) em `src-tauri/tauri.conf.json`, no lugar de `COLE_AQUI_A_CHAVE_PUBLICA_GERADA_PELO_TAURI_SIGNER`.

3. **Troque `SEU_USUARIO`** no endpoint do mesmo arquivo pelo seu usuário do GitHub (e o nome do repositório, se for outro):

   ```
   https://github.com/SEU_USUARIO/sistema-barbosa/releases/latest/download/latest.json
   ```

4. No GitHub, vá em **Settings › Secrets and variables › Actions** e crie:
   - `TAURI_SIGNING_PRIVATE_KEY`: conteúdo do arquivo `~/.tauri/sistema-barbosa.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: a senha da chave

> O repositório precisa ser **público** para o app baixar o `latest.json` sem login. Se quiser repositório privado, publique as releases num repositório público separado e aponte o endpoint pra ele.

## 3. Lançar uma versão nova

1. Escreva as novidades em `CHANGELOG.md`. Esse texto aparece no app ("O que há de novo") e na release.
2. Suba a versão e crie a tag:

   ```bash
   npm version minor      # 0.1.0 -> 0.2.0  (ou: patch -> 0.1.1)
   git push --follow-tags
   ```

3. O GitHub Actions compila o instalador do Windows, assina e publica a release com o `latest.json`.
4. Na próxima vez que seu pai abrir o app, aparece "Versão X disponível", ou a versão é instalada sozinha, conforme o que estiver em **Configurações › Sobre**.

A versão do app vem do `package.json`. O `tauri.conf.json` aponta para ele, então só precisa mudar num lugar.

**Build local** (opcional): como o projeto gera artefatos de atualização, defina a chave antes:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content ~/.tauri/sistema-barbosa.key -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "sua-senha"
npm run tauri build
```

**Aviso do Windows:** sem certificado de assinatura de código, a primeira instalação mostra "O Windows protegeu o computador". É só clicar em *Mais informações › Executar assim mesmo*. As atualizações seguintes não pedem isso.

## 4. Como o projeto está organizado

```
src/
  App.tsx                  menu lateral, navegação, senha, tarefas ao abrir (backup, avisos, atualização)
  styles.css               visual (azul-marinho + âmbar, tema claro/escuro, alto contraste)
  components/ui.tsx        ícones, botões, switch, modal, avisos, campo de dinheiro
  lib/
    format.ts              R$, datas e números no padrão brasileiro
    plano.ts               cálculo da entrada/financiamento e geração das parcelas
    db.ts                  todas as consultas ao SQLite
    settings.tsx           configurações (salvas em config.json)
    servicos.ts            backup, restauração, atualização e notificações
  pages/                   Inicio, NovaVenda, Vendas, Contrato, Clientes, Empreendimentos, Configuracoes
src-tauri/
  src/lib.rs               plugins, migrações, comandos de backup/arquivos, ícone perto do relógio
  migrations/              esquema do banco (SQL)
  tauri.conf.json          nome, janela, instalador e atualização
  capabilities/            permissões da janela
.github/workflows/release.yml
```

## 5. Dados

- O banco fica em `%APPDATA%\com.barbosa.sistema\barbosa.db` (Windows).
- Os backups automáticos vão para `Documentos\Sistema Barbosa\Backups`. Dá pra trocar em Configurações.
- **Dinheiro é sempre guardado em centavos (inteiro).** Nunca use float para valores.
- Ao editar uma venda, as parcelas são geradas de novo e o que já estava pago continua marcado.
- Se o plano da entrada não fechar com o % de entrada, o app avisa e sugere o valor da mensal. Diferenças de poucos centavos vão para a última mensal.

## 6. Mudanças no banco em versões futuras

Nunca altere `001_inicial.sql` depois de lançado. Crie `002_alguma_coisa.sql` e adicione em `migrations()` no `src-tauri/src/lib.rs` com `version: 2`. O app aplica sozinho ao abrir.
