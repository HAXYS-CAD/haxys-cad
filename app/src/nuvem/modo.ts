// HAXYS CAD na nuvem (caminho B): "npm run nuvem" (vite build --mode nuvem, .env.nuvem) liga isto.
// No PC e no celular pela Wi-Fi (caminho A) fica falso e nada muda.
export const naNuvem: boolean = import.meta.env.VITE_NUVEM === "1";

// App de celular sozinho: "npm run celular" (vite build --mode celular, .env.celular). É o modo nuvem publicado
// como página simples, sem servidor e sem PC: a IA usa a chave grátis da própria pessoa (guardada só no aparelho)
// e as peças ficam no aparelho (saem por "Salvar e enviar…": WhatsApp, e-mail, outro app).
export const sozinho: boolean = import.meta.env.VITE_SOZINHO === "1";
const CHAVE_IA = "haxys.chaveGemini";
export const lerChave = (): string => {
  try {
    return localStorage.getItem(CHAVE_IA) ?? "";
  } catch {
    return ""; // sem armazenamento (aba anônima): sem chave
  }
};
export const guardarChave = (chave: string) => localStorage.setItem(CHAVE_IA, chave);
