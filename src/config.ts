// Configurações fixas do app (não mudam pelo usuário).

/**
 * Endereço do Apps Script que grava os "Reportar problema" na planilha do Google.
 * Como criar: veja ferramentas/planilha-problemas.gs (passo a passo no topo do arquivo).
 * Enquanto estiver vazio, o app salva o relatório como arquivo .txt.
 */
export const PLANILHA_PROBLEMAS_URL = "";

/** Precisa ser igual ao CHAVE do Apps Script. Evita que outras pessoas escrevam na planilha. */
export const PLANILHA_PROBLEMAS_CHAVE = "barbosa-2026";

export const AUTOR = "Luiz Gabriel";
