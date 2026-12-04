// Lança uma versão nova: salva tudo, sobe o número da versão, cria a tag e envia pro GitHub.
// O GitHub Actions compila o instalador e publica a release sozinho. Nada é compilado no seu PC.
//
// Uso:  npm run lancar            -> 0.1.0 vira 0.1.1
//       npm run lancar minor      -> 0.1.1 vira 0.2.0
//       npm run lancar 0.1.1      -> versão exata
import { execSync } from "node:child_process";
import fs from "node:fs";

const sh = (c) => execSync(c, { stdio: "inherit" });
const out = (c) => execSync(c).toString().trim();

const atual = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const arg = process.argv[2] || "patch";
const [a, b, c] = atual.split(".").map(Number);
const nova = /^\d+\.\d+\.\d+$/.test(arg)
  ? arg
  : arg === "major" ? `${a + 1}.0.0` : arg === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;

if (!fs.existsSync(".git")) {
  console.error("Esta pasta não está ligada ao git. Veja a seção 3 do README.");
  process.exit(1);
}
if (out("git tag -l v" + nova)) {
  console.error(`A tag v${nova} já existe. Escolha outra versão.`);
  process.exit(1);
}

const changelog = fs.readFileSync("CHANGELOG.md", "utf8");
if (/Ã|â€|Â|\uFFFD/.test(changelog)) {
  console.error("\n✖ O CHANGELOG.md está com acentos estragados (ex.: \"VersÃ£o\").");
  console.error("  Abra o arquivo no VS Code, corrija o texto, salve (Ctrl+S) e rode de novo.\n");
  process.exit(1);
}
if (!changelog.includes(nova)) {
  console.log(`\n⚠  O CHANGELOG.md não cita a versão ${nova}. É ele que vira a descrição da release.`);
  console.log("   Se quiser, aperte Ctrl+C agora, atualize o arquivo e rode de novo. Continuando em 5 s…\n");
  execSync(process.platform === "win32" ? "ping -n 6 127.0.0.1 >NUL" : "sleep 5");
}

// Versão em package.json, package-lock.json e Cargo.toml
for (const arq of ["package.json", "package-lock.json"]) {
  if (!fs.existsSync(arq)) continue;
  const j = JSON.parse(fs.readFileSync(arq, "utf8"));
  j.version = nova;
  if (j.packages?.[""]) j.packages[""].version = nova;
  fs.writeFileSync(arq, JSON.stringify(j, null, 2) + "\n");
}
const cargo = "src-tauri/Cargo.toml";
if (fs.existsSync(cargo)) fs.writeFileSync(cargo, fs.readFileSync(cargo, "utf8").replace(/^version = ".*?"/m, `version = "${nova}"`));

sh("git add -A");
if (out("git status --porcelain")) sh(`git commit -m "Versão ${nova}"`);
sh(`git tag v${nova}`);
sh("git push -u origin HEAD");
sh(`git push origin v${nova}`);

const remoto = out("git remote get-url origin").replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
console.log(`\n✔ Versão ${nova} enviada! O GitHub está montando o instalador (10 a 15 min):`);
console.log(`  ${remoto}/actions`);
console.log(`  Depois fica em: ${remoto}/releases/latest\n`);
