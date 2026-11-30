// HAXYS CAD na nuvem (caminho B): "npm run nuvem" (vite build --mode nuvem, .env.nuvem) liga isto.
// No PC e no celular pela Wi-Fi (caminho A) fica falso e nada muda.
import { BASE_GEMINI, MODELOS } from "../../../nuvem/logica.mjs";

export const naNuvem: boolean = import.meta.env.VITE_NUVEM === "1";

// App de celular sozinho: "npm run celular" (vite build --mode celular, .env.celular). É o modo nuvem publicado
// como página simples, sem servidor e sem PC: a IA usa a chave da própria pessoa (qualquer empresa com chave,
// guardada só no aparelho) e as peças ficam no aparelho (saem por "Salvar e enviar…": WhatsApp, e-mail, outro app).
export const sozinho: boolean = import.meta.env.VITE_SOZINHO === "1";
const CHAVE_GEMINI = "haxys.chaveGemini"; // versão antiga: só a chave do Gemini
const LIGACAO = "haxys.iaCelular";
export interface LigacaoCelular { base: string; modelo: string; chave: string }
export const lerLigacao = (): LigacaoCelular | null => {
  try {
    const j = localStorage.getItem(LIGACAO);
    if (j) return JSON.parse(j) as LigacaoCelular;
    const chave = localStorage.getItem(CHAVE_GEMINI);
    return chave ? { base: BASE_GEMINI, modelo: MODELOS.flash, chave } : null;
  } catch {
    return null; // sem armazenamento (aba anônima): sem IA
  }
};
export const guardarLigacao = (l: LigacaoCelular) => localStorage.setItem(LIGACAO, JSON.stringify(l));
