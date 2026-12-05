// Agente de WhatsApp: recebe o webhook da Evolution API, descobre qual número
// recebeu a mensagem, lê os dados desse número no banco e responde com o Claude.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Cfg = Record<string, string>;
let cache: { t: number; v: Cfg } | null = null;
async function config(): Promise<Cfg> {
  if (cache && Date.now() - cache.t < 30_000) return cache.v;
  const { data, error } = await sb.from("wa_config").select("chave,valor");
  if (error) throw new Error("config: " + error.message);
  const v = Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor]));
  cache = { t: Date.now(), v };
  return v;
}

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");

// Formas possíveis do mesmo telefone (com/sem 55, com/sem o 9º dígito)
function variantes(d: string): string[] {
  let n = d;
  if ((n.length === 12 || n.length === 13) && n.startsWith("55")) n = n.slice(2);
  const s = new Set([n]);
  if (n.length === 11 && n[2] === "9") s.add(n.slice(0, 2) + n.slice(3));
  if (n.length === 10) s.add(n.slice(0, 2) + "9" + n.slice(2));
  return [...s];
}

function textoDe(m: any): string {
  return (
    m?.conversation ||
    m?.extendedTextMessage?.text ||
    m?.imageMessage?.caption ||
    m?.videoMessage?.caption ||
    m?.buttonsResponseMessage?.selectedDisplayText ||
    m?.listResponseMessage?.title ||
    m?.templateButtonReplyMessage?.selectedDisplayText ||
    ""
  ).trim();
}

function fmt(d: string) {
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;
}

const LIMITE_ARQUIVOS = 200_000; // caracteres de arquivos por número no prompt

async function arquivosDo(numeroId: string) {
  const { data } = await sb.from("wa_arquivos").select("nome,texto")
    .eq("numero_id", numeroId).eq("ativo", true).order("criado_em");
  let resto = LIMITE_ARQUIVOS;
  const partes: string[] = [];
  for (const a of data ?? []) {
    if (resto <= 0) break;
    const t = a.texto.slice(0, resto);
    resto -= t.length;
    partes.push(`<arquivo nome="${a.nome.replace(/"/g, "'")}">\n${t}\n</arquivo>`);
  }
  return partes.join("\n\n");
}

// Bloco fixo do número (vai para o cache do Claude) + bloco da conversa
async function sistema(n: any, contatoNome?: string) {
  const campos = (Array.isArray(n.campos) ? n.campos : [])
    .filter((c: any) => c?.k || c?.v)
    .map((c: any) => `- ${c.k}: ${c.v}`).join("\n");
  const arquivos = await arquivosDo(n.id);
  const fixo = [
    `Você responde mensagens de WhatsApp recebidas pelo número ${fmt(n.telefone)}${n.nome ? ` (${n.nome})` : ""}.`,
    n.instrucoes ? `\nInstruções deste número:\n${n.instrucoes}` : "",
    campos ? `\nDados deste número (use-os para responder):\n${campos}` : "",
    n.notas ? `\nObservações internas (não repita literalmente ao cliente):\n${n.notas}` : "",
    arquivos ? `\nArquivos de instruções deste número. Siga o que eles dizem e use-os como base de conhecimento:\n${arquivos}` : "",
  ].join("\n");
  const conversa = [
    contatoNome ? `O cliente se chama ${contatoNome} no WhatsApp.` : "",
    `Regras: responda em português do Brasil, curto e natural, como uma mensagem de WhatsApp (sem markdown, sem títulos).`,
    `Use só as informações acima; se não souber algo, diga que vai verificar com a equipe e não invente.`,
  ].filter(Boolean).join("\n");
  return [
    { type: "text", text: fixo, cache_control: { type: "ephemeral" } },
    { type: "text", text: conversa },
  ];
}

// Monta o histórico alternando cliente/assistente, como a API do Claude exige
function montarMensagens(hist: { direcao: string; texto: string }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const h of hist) {
    const role = h.direcao === "saida" ? "assistant" : "user";
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += "\n" + h.texto;
    else out.push({ role, content: h.texto });
  }
  while (out.length && out[0].role !== "user") out.shift();
  while (out.length && out[out.length - 1].role !== "user") out.pop();
  return out;
}

async function perguntarClaude(c: Cfg, sys: any, msgs: any[]) {
  if (!c.anthropic_key) throw new Error("Chave da Anthropic não configurada no painel.");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": c.anthropic_key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: c.modelo || "claude-haiku-5-5", max_tokens: 700, system: sys, messages: msgs }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${j?.error?.message ?? "erro"}`);
  return (j.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
}

async function enviar(c: Cfg, body: any, instancia: string, destino: string, texto: string) {
  const base = (c.evolution_url || body.server_url || "").replace(/\/+$/, "");
  const key = c.evolution_key || body.apikey;
  if (!base || !key) throw new Error("URL ou chave da Evolution API não configuradas.");
  const r = await fetch(`${base}/message/sendText/${encodeURIComponent(instancia)}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ number: destino, text: texto }),
  });
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

const BASE: Record<string, number | null> = { start: 300, essencial: 800, plus: 1500, livre: null };

// mês atual no fuso de Mato Grosso (UTC-4)
function mesAtual() {
  const d = new Date(Date.now() - 4 * 3600_000);
  const ini = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 4, 0, 0));
  const chave = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return { ini: ini.toISOString(), chave };
}

// true se o número ainda pode responder neste mês
async function dentroDoLimite(n: any) {
  const base = BASE[n.plano] ?? null;
  if (base === null) return true;
  const { ini, chave } = mesAtual();
  const lim = base + (n.extra_mes === chave ? (n.extra_respostas || 0) : 0);
  const { count } = await sb.from("wa_mensagens").select("id", { count: "exact", head: true })
    .eq("numero_id", n.id).eq("direcao", "saida").gte("criado_em", ini);
  return (count ?? 0) < lim;
}

async function acharNumero(instancia: string, sender: string) {
  if (instancia) {
    const { data } = await sb.from("wa_numeros").select("*").eq("instancia", instancia).maybeSingle();
    if (data) return data;
  }
  const v = variantes(dig(sender));
  if (!v[0]) return null;
  const { data } = await sb.from("wa_numeros").select("*").in("telefone", v).limit(1);
  return data?.[0] ?? null;
}

async function processar(body: any, c: Cfg) {
  const ev = String(body.event ?? "").toLowerCase().replace(/_/g, ".");
  if (ev !== "messages.upsert") return;
  const itens = Array.isArray(body.data) ? body.data : body.data?.messages ?? [body.data];
  const instancia = String(body.instance ?? "");
  const numero = await acharNumero(instancia, body.sender);
  if (!numero || numero.status !== "ativo") return;

  for (const d of itens) {
    const key = d?.key ?? {};
    if (key.fromMe) continue;
    const jid: string = key.remoteJid ?? "";
    if (jid.endsWith("@g.us") || jid.includes("broadcast") || jid.endsWith("@newsletter")) continue;
    const pn = jid.endsWith("@lid") ? (key.senderPn || key.remoteJidAlt || d.senderPn || "") : jid;
    const contato = dig(pn) || jid;
    const destino = dig(pn) || jid;
    const texto = textoDe(d.message);
    if (!texto) continue;

    const { error: e1 } = await sb.from("wa_mensagens").insert({
      numero_id: numero.id, contato, contato_nome: d.pushName ?? null, direcao: "entrada", texto, msg_id: key.id ?? null,
    });
    if (e1?.code === "23505") continue; // mensagem repetida pelo webhook
    if (e1) throw new Error("salvar entrada: " + e1.message);

    const lim = Math.min(Math.max(parseInt(c.historico || "12") || 12, 1), 40);
    const { data: hist } = await sb.from("wa_mensagens").select("direcao,texto")
      .eq("numero_id", numero.id).eq("contato", contato).order("criado_em", { ascending: false }).limit(lim);
    const msgs = montarMensagens((hist ?? []).reverse());
    if (!msgs.length) continue;

    if (!(await dentroDoLimite(numero))) { console.log("wa-agente: limite do plano atingido", numero.telefone); continue; }
    const resposta = await perguntarClaude({ ...c, modelo: numero.modelo || c.modelo }, await sistema(numero, d.pushName), msgs);
    if (!resposta) continue;
    await enviar(c, body, instancia || numero.instancia, destino, resposta);
    await sb.from("wa_mensagens").insert({ numero_id: numero.id, contato, direcao: "saida", texto: resposta });
  }
}

async function testar(body: any, c: Cfg) {
  const { data: n } = await sb.from("wa_numeros").select("*").eq("id", body.numero_id).maybeSingle();
  if (!n) return json({ erro: "Número não encontrado." });
  try {
    const resposta = await perguntarClaude({ ...c, modelo: n.modelo || c.modelo }, await sistema(n, "Cliente de teste"), [
      { role: "user", content: String(body.mensagem ?? "Olá") },
    ]);
    return json({ resposta, status: n.status });
  } catch (e) {
    return json({ erro: (e as Error).message });
  }
}

Deno.serve(async (req) => {
  if (req.method === "GET") return json({ ok: true, servico: "wa-agente" });
  let c: Cfg;
  try { c = await config(); } catch (e) { return json({ erro: (e as Error).message }, 500); }
  const token = new URL(req.url).searchParams.get("token");
  if (!c.webhook_token || token !== c.webhook_token) return json({ erro: "token inválido" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
  if (body?.teste) return await testar(body, c);

  const tarefa = processar(body, c).catch((e) => console.error("wa-agente:", e?.message ?? e));
  // Responde já para a Evolution e continua o trabalho em segundo plano
  // @ts-ignore EdgeRuntime existe no Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(tarefa); else await tarefa;
  return json({ recebido: true });
});
