import { useState } from "react";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useSettings } from "../lib/settings";
import type { Emissor } from "../lib/comprovantes";
import { mensagemErro, useFeedback } from "./ui";

type Gerador = (emissor: Emissor) => { nome: string; def: TDocumentDefinitions } | Promise<{ nome: string; def: TDocumentDefinitions }>;

/** Gera o PDF, salva em Documentos/Sistema Barbosa/Comprovantes e abre. O motor só carrega na primeira vez. */
export function useComprovante() {
  const { cfg } = useSettings();
  const { avisar } = useFeedback();
  const [gerando, setGerando] = useState(false);

  async function gerar(fazer: Gerador) {
    if (gerando) return;
    setGerando(true);
    try {
      const { salvarEAbrir } = await import("../lib/pdf");
      (await import("../lib/comprovantes")).opcoesPdf.corretagem = cfg.corretagemNoPdf;
      const { nome, def } = await fazer({ nome: cfg.nome, telefone: cfg.telefone, email: cfg.email });
      const caminho = await salvarEAbrir(nome, def);
      avisar("PDF salvo em Documentos › Sistema Barbosa › Comprovantes");
      void caminho;
    } catch (e) {
      avisar("Não consegui gerar o PDF: " + mensagemErro(e), true);
    }
    setGerando(false);
  }

  return { gerar, gerando, mostrarNaPasta: revealItemInDir };
}
