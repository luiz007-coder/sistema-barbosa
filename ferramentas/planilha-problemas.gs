/**
 * Sistema Barbosa · recebe os "Reportar problema" do app e grava numa planilha do Google.
 *
 * COMO CONFIGURAR (uma vez só, ~5 minutos):
 *  1. Crie uma planilha nova no Google Planilhas (ex.: "Sistema Barbosa · Problemas").
 *  2. Menu Extensões › Apps Script. Apague o que tiver e cole ESTE arquivo inteiro. Salve.
 *  3. Botão "Implantar" › "Nova implantação" › engrenagem › "App da Web".
 *       Executar como: Eu   ·   Quem pode acessar: Qualquer pessoa
 *     Clique em Implantar, autorize com sua conta Google e COPIE a "URL do app da Web".
 *  4. Cole essa URL em src/config.ts, na constante PLANILHA_PROBLEMAS_URL.
 *  5. Lance uma versão nova do app. Pronto: cada problema enviado vira uma linha na aba "Respostas".
 *
 * Se mudar este script depois, use "Implantar › Gerenciar implantações › Editar › Nova versão"
 * para manter a MESMA URL.
 */

const CHAVE = "barbosa-2026"; // igual a PLANILHA_PROBLEMAS_CHAVE em src/config.ts
const ABA = "Respostas";
const CABECALHO = ["Recebido em", "Nome", "Contato", "Tipo", "Onde aconteceu", "Gravidade", "O que aconteceu", "Versão do app", "Sistema", "Informações técnicas", "Status"];

function doPost(e) {
  try {
    const dados = JSON.parse(e.postData.contents);
    if (dados.chave !== CHAVE) return resposta({ ok: false, erro: "chave inválida" });

    const planilha = SpreadsheetApp.getActiveSpreadsheet();
    let aba = planilha.getSheetByName(ABA);
    if (!aba) {
      aba = planilha.insertSheet(ABA);
      aba.appendRow(CABECALHO);
      aba.setFrozenRows(1);
      aba.getRange(1, 1, 1, CABECALHO.length).setFontWeight("bold").setBackground("#0b1a2e").setFontColor("#ffffff");
      aba.setColumnWidth(7, 420);
    }
    aba.appendRow([
      new Date(),
      dados.nome || "",
      dados.contato || "",
      dados.tipo || "",
      dados.tela || "",
      dados.gravidade || "",
      dados.descricao || "",
      dados.versao || "",
      dados.sistema || "",
      dados.tecnico || "",
      "Novo",
    ]);
    return resposta({ ok: true });
  } catch (err) {
    return resposta({ ok: false, erro: String(err) });
  }
}

function doGet() {
  return resposta({ ok: true, servico: "Sistema Barbosa · problemas" });
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
