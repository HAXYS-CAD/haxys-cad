// IA na nuvem (caminho B): o laço das ferramentas roda aqui na página. A Function /api/ia-nuvem
// só repassa cada pedido ao Gemini (com a chave do dono) e conta o uso. As ferramentas, as descrições
// e o texto de cada resposta são os mesmos da ponte (ponte/ferramentas.mjs); cada chamada vira o
// "atender" da tela (app/src/ui/ponte.ts), o mesmo que a ponte usa no PC.
import { FERRAMENTAS, textoDaFerramenta } from "../../../ponte/ferramentas.mjs";
import { BASE_GEMINI, MODELOS, TEXTOS } from "../../../nuvem/logica.mjs";
import { type LigacaoCelular, lerLigacao, sozinho } from "./modo";

export type Atender = (
  p: { tipo: "passos"; passos: unknown[] } | { tipo: "estado" } | { tipo: "captura"; enquadrar?: boolean },
) => Promise<Record<string, unknown>>;

interface Mensagem {
  role: string;
  content?: string | null | unknown[];
  tool_calls?: { id: string; function: { name: string; arguments?: string } }[];
  [k: string]: unknown;
}

const FERRAMENTAS_IA = FERRAMENTAS.filter((t) => t.name !== "abrir_haxys").map((t) => ({
  type: "function",
  function: { name: t.name, description: t.description, parameters: t.inputSchema },
}));

async function chamarFerramenta(nome: string, argumentos: string | undefined, atender: Atender) {
  if (nome !== "construir" && nome !== "estado_do_projeto" && nome !== "ver_tela") return { texto: `ERRO: Ferramenta "${nome}" não existe.` };
  try {
    const args = JSON.parse(argumentos || "{}") as { passos?: unknown; enquadrar?: boolean };
    if (nome === "construir" && (!Array.isArray(args.passos) || !args.passos.length)) return { texto: 'ERRO: Mande "passos": uma lista de ações.' };
    const r = await atender(
      nome === "construir" ? { tipo: "passos", passos: args.passos as unknown[] } : nome === "estado_do_projeto" ? { tipo: "estado" } : { tipo: "captura", enquadrar: args.enquadrar !== false },
    );
    const t = textoDaFerramenta(nome, r);
    return { texto: t.erro ? `ERRO: ${t.texto}` : t.texto || "(feito)", imagem: t.imagem };
  } catch (e) {
    return { texto: `ERRO: ${e instanceof Error ? e.message : String(e)}` };
  }
}

// App sozinho (sem servidor): a página fala direto com a empresa da IA (Gemini, GPT, Claude, OpenRouter…), com a
// chave da própria pessoa. Todas aceitam o formato da OpenAI; a Anthropic só libera o navegador com o cabeçalho abaixo.
const direto = (l: LigacaoCelular, model: string, corpo: object) =>
  fetch(`${l.base.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${l.chave}`, ...(/anthropic\.com/.test(l.base) ? { "anthropic-dangerous-direct-browser-access": "true" } : {}) },
    body: JSON.stringify({ model, ...corpo }),
  });
// Erro vindo direto da empresa da IA (o Google às vezes manda dentro de uma lista), em palavras simples.
function erroDireto(status: number, j: unknown): string {
  const m = String(((Array.isArray(j) ? j[0] : j) as { error?: { message?: string } } | null)?.error?.message ?? "").slice(0, 300);
  if (status === 429) return /gemini|generativelanguage/i.test(m) || !m ? TEXTOS.cota : `Limite da sua conta atingido (cota grátis ou créditos). ${m}`;
  if (status === 401 || /api.?key|unauth|authentication/i.test(m)) return "Chave errada: toque em ⚡ Ligar IA e cole a chave de novo.";
  if (status === 404 || /model/i.test(m)) return `Modelo não disponível para a sua conta: toque em ⚡ Ligar IA → Outras opções e troque o modelo. (${m})`;
  return `A IA respondeu com erro ${status}. ${m}`.trim();
}
// Pedido que nem chegou a ser lido. Com internet, quase sempre é a empresa recusando a chave sem liberar o navegador
// (a OpenAI faz isso com chave "sk-…" errada): não dizer "sem internet" nesse caso.
const semResposta = () =>
  navigator.onLine
    ? "A empresa da IA recusou o pedido ou não respondeu. Confira se a chave está certa (e se a conta tem créditos) e tente de novo."
    : "Sem internet: confira a conexão e tente de novo.";
// Teste da ligação (botão Ligar / Testar): um pedido curto, sem ferramentas. Prova a chave e o modelo juntos.
export async function testarLigacao(l: LigacaoCelular): Promise<string> {
  const r = await direto(l, l.modelo, { messages: [{ role: "user", content: "Responda só com a palavra: ok" }] }).catch(() => {
    throw new Error(semResposta());
  });
  const j = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  if (!r.ok) throw new Error(erroDireto(r.status, j));
  return String(j?.choices?.[0]?.message?.content ?? "").trim() || "(sem texto)";
}

// Mesmo laço de conversarComChave (app/vite.config.ts): até 20 voltas.
export async function conversarNaNuvem(pedido: string, imagens: { tipo: string; base64: string }[], atender: Atender, aviso: (t: string) => void): Promise<string> {
  const conteudo = imagens.length ? [{ type: "text", text: pedido }, ...imagens.map((im) => ({ type: "image_url", image_url: { url: `data:${im.tipo};base64,${im.base64}` } }))] : pedido;
  const msgs: Mensagem[] = [{ role: "user", content: conteudo }];
  const fotosDaTela: Mensagem[] = [];
  let avisouLeve = false;
  const lig = sozinho ? lerLigacao() : null;
  if (sozinho && !lig?.chave) throw new Error("Ligue a IA primeiro: toque em ⚡ Ligar IA. É grátis.");
  for (let volta = 0; volta < 20; volta++) {
    const corpo = { messages: msgs, tools: FERRAMENTAS_IA };
    let r: Response;
    let leve: boolean;
    try {
      if (lig) {
        // Gemini: se o Google disser que a cota do Flash acabou (429), o Flash-Lite no mesmo pedido.
        r = await direto(lig, lig.modelo, corpo);
        leve = r.status === 429 && lig.base === BASE_GEMINI && lig.modelo !== MODELOS.lite;
        if (leve) r = await direto(lig, MODELOS.lite, corpo);
      } else {
        r = await fetch("/api/ia-nuvem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
        leve = r.headers.get("x-haxys-modelo") === "lite";
      }
    } catch {
      throw new Error(lig ? semResposta() : "Sem internet: a IA não respondeu. Tente de novo.");
    }
    const j = (await r.json().catch(() => null)) as { erro?: string; choices?: { message?: Mensagem }[] } | null;
    if (!r.ok) throw new Error(sozinho ? erroDireto(r.status, j) : (j?.erro ?? `A IA respondeu com erro ${r.status}.`));
    if (leve && !avisouLeve) (avisouLeve = true), aviso(TEXTOS.leve);
    const m = j?.choices?.[0]?.message;
    if (!m) throw new Error("A IA mandou uma resposta vazia.");
    msgs.push(m);
    if (!m.tool_calls?.length) return String(m.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim() || "(a IA não escreveu resposta)";
    const novas: string[] = [];
    for (const t of m.tool_calls) {
      const res = await chamarFerramenta(t.function.name, t.function.arguments, atender);
      msgs.push({ role: "tool", tool_call_id: t.id, content: res.texto });
      if (res.imagem) novas.push(res.imagem);
    }
    // A foto do ver_tela vai logo depois, como mensagem da pessoa (a resposta de ferramenta só leva texto).
    // Só a foto mais nova fica: as antigas viram texto, para cada pedido não crescer (cota e tamanho).
    if (novas.length) {
      for (const f of fotosDaTela) f.content = "(foto antiga da tela)";
      const foto: Mensagem = { role: "user", content: [{ type: "text", text: "Foto da tela do HAXYS CAD (ver_tela):" }, { type: "image_url", image_url: { url: `data:image/png;base64,${novas.at(-1)}` } }] };
      fotosDaTela.push(foto);
      msgs.push(foto);
    }
  }
  return "Parei depois de 20 passos sem terminar. Veja a peça e peça para continuar.";
}
