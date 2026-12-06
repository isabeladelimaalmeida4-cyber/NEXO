// Webhook da API oficial do WhatsApp (Cloud API da Meta), sem intermediários:
// a Meta avisa que chegou mensagem, o agente descobre qual número recebeu,
// lê a ficha e os arquivos desse número, pergunta ao Claude e responde
// direto pela Graph API da Meta.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Cfg = Record<string, string>;
let cache: { t: number; v: Cfg } | null = null;
async function config(): Promise<Cfg> {
  if (cache && Date.now() - cache.t < 30_000) return cache.v;
  let { data, error } = await sb.from("wa_config").select("chave,valor");
  if (error) { await new Promise((r) => setTimeout(r, 1200)); ({ data, error } = await sb.from("wa_config").select("chave,valor")); }
  if (error) throw new Error("config: " + error.message);
  const v = Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor]));
  cache = { t: Date.now(), v };
  return v;
}

const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const fmt = (d: string) =>
  d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;

function variantes(d: string): string[] {
  let n = d;
  if ((n.length === 12 || n.length === 13) && n.startsWith("55")) n = n.slice(2);
  const s = new Set([n]);
  if (n.length === 11 && n[2] === "9") s.add(n.slice(0, 2) + n.slice(3));
  if (n.length === 10) s.add(n.slice(0, 2) + "9" + n.slice(2));
  return [...s];
}

// ---------- assinatura da Meta (X-Hub-Signature-256) ----------
async function assinaturaOk(corpo: string, cabecalho: string | null, segredo: string) {
  if (!segredo) return true; // sem App Secret configurado, não confere
  if (!cabecalho?.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const esperado = cabecalho.slice(7);
  if (hex.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return dif === 0;
}

// ---------- texto da mensagem ----------
function textoDe(m: any): string {
  return String(
    m?.text?.body ??
    m?.interactive?.button_reply?.title ??
    m?.interactive?.list_reply?.title ??
    m?.button?.text ??
    m?.image?.caption ?? m?.video?.caption ?? m?.document?.caption ?? "",
  ).trim();
}

// ---------- ficha, arquivos e prompt ----------
const LIMITE_ARQUIVOS = 200_000;
async function arquivosDo(numeroId: string) {
  const { data } = await sb.from("wa_arquivos").select("nome,texto").eq("numero_id", numeroId).eq("ativo", true).order("criado_em");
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

async function sistema(n: any, contatoNome?: string) {
  const campos = (Array.isArray(n.campos) ? n.campos : []).filter((c: any) => c?.k || c?.v).map((c: any) => `- ${c.k}: ${c.v}`).join("\n");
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
  return [{ type: "text", text: fixo, cache_control: { type: "ephemeral" } }, { type: "text", text: conversa }];
}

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

async function perguntarClaude(c: Cfg, modelo: string, sys: any, msgs: any[]) {
  if (!c.anthropic_key) throw new Error("Chave da Anthropic não configurada no painel.");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": c.anthropic_key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: modelo || c.modelo || "claude-haiku-5-5", max_tokens: 700, system: sys, messages: msgs }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${j?.error?.message ?? "erro"}`);
  return (j.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
}

// ---------- limite do plano ----------
const BASE: Record<string, number | null> = { start: 300, essencial: 800, plus: 1500, livre: null };
function mesAtual() {
  const d = new Date(Date.now() - 4 * 3600_000);
  const ini = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 4, 0, 0));
  return { ini: ini.toISOString(), chave: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` };
}
async function dentroDoLimite(n: any) {
  const base = BASE[n.plano] ?? null;
  if (base === null) return true;
  const { ini, chave } = mesAtual();
  const lim = base + (n.extra_mes === chave ? (n.extra_respostas || 0) : 0);
  const { count } = await sb.from("wa_mensagens").select("id", { count: "exact", head: true })
    .eq("numero_id", n.id).eq("direcao", "saida").gte("criado_em", ini);
  return (count ?? 0) < lim;
}

// ---------- Graph API ----------
async function graph(c: Cfg, caminho: string, corpo: unknown) {
  const r = await fetch(`https://graph.facebook.com/${c.meta_versao || "v27.0"}/${caminho}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.meta_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Meta ${r.status}: ${j?.error?.message ?? "erro"}`);
  return j;
}

async function acharNumero(phoneId: string, exibido: string) {
  const { data } = await sb.from("wa_numeros").select("*").eq("meta_phone_id", phoneId).maybeSingle();
  if (data) return data;
  const v = variantes(dig(exibido));
  if (!v[0]) return null;
  const { data: d2 } = await sb.from("wa_numeros").select("*").in("telefone", v).limit(1);
  const n = d2?.[0] ?? null;
  if (n && !n.meta_phone_id) await sb.from("wa_numeros").update({ meta_phone_id: phoneId }).eq("id", n.id);
  return n;
}

async function processarMensagem(c: Cfg, valor: any, m: any) {
  const phoneId = String(valor?.metadata?.phone_number_id ?? "");
  const numero = await acharNumero(phoneId, valor?.metadata?.display_phone_number ?? "");
  if (!numero || numero.status !== "ativo") return;
  const texto = textoDe(m);
  if (!texto) return;
  const contato = dig(m.from);
  const nomeContato = (valor.contacts ?? []).find((x: any) => dig(x.wa_id) === contato)?.profile?.name ?? null;

  const { error: e1 } = await sb.from("wa_mensagens").insert({
    numero_id: numero.id, contato, contato_nome: nomeContato, direcao: "entrada", texto, msg_id: m.id ?? null,
  });
  if (e1?.code === "23505") return; // a Meta reenviou a mesma mensagem
  if (e1) throw new Error("salvar entrada: " + e1.message);

  if (!(await dentroDoLimite(numero))) { console.log("wa-meta: limite do plano atingido", numero.telefone); return; }

  // marca como lida e mostra "digitando…" para o cliente
  graph(c, `${phoneId}/messages`, { messaging_product: "whatsapp", status: "read", message_id: m.id, typing_indicator: { type: "text" } })
    .catch(() => graph(c, `${phoneId}/messages`, { messaging_product: "whatsapp", status: "read", message_id: m.id }).catch(() => {}));

  const lim = Math.min(Math.max(parseInt(c.historico || "12") || 12, 1), 40);
  const { data: hist } = await sb.from("wa_mensagens").select("direcao,texto")
    .eq("numero_id", numero.id).eq("contato", contato).order("criado_em", { ascending: false }).limit(lim);
  const msgs = montarMensagens((hist ?? []).reverse());
  if (!msgs.length) return;

  const resposta = await perguntarClaude(c, numero.modelo, await sistema(numero, nomeContato ?? undefined), msgs);
  if (!resposta) return;
  await graph(c, `${phoneId}/messages`, {
    messaging_product: "whatsapp", recipient_type: "individual", to: m.from, type: "text", text: { body: resposta.slice(0, 4096), preview_url: false },
  });
  await sb.from("wa_mensagens").insert({ numero_id: numero.id, contato, direcao: "saida", texto: resposta });
}

async function processar(c: Cfg, body: any) {
  if (body?.object !== "whatsapp_business_account") return;
  for (const entrada of body.entry ?? []) {
    for (const mud of entrada.changes ?? []) {
      if (mud.field !== "messages") continue;
      for (const m of mud.value?.messages ?? []) {
        try { await processarMensagem(c, mud.value, m); } catch (e) { console.error("wa-meta:", (e as Error).message); }
      }
    }
  }
}

Deno.serve(async (req) => {
  let c: Cfg;
  try { c = await config(); } catch (e) { return new Response((e as Error).message, { status: 500 }); }
  const url = new URL(req.url);

  // verificação do webhook (quando você clica em "Verificar e salvar" no app da Meta)
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === c.meta_verify_token;
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("token de verificação inválido", { status: 403 });
  }
  if (req.method !== "POST") return new Response("método não permitido", { status: 405 });

  const corpo = await req.text();
  if (!(await assinaturaOk(corpo, req.headers.get("x-hub-signature-256"), c.meta_app_secret))) {
    return new Response("assinatura inválida", { status: 401 });
  }
  let body: any;
  try { body = JSON.parse(corpo); } catch { return new Response("JSON inválido", { status: 400 }); }

  // responde já para a Meta e trabalha em segundo plano
  const tarefa = processar(c, body).catch((e) => console.error("wa-meta:", e?.message ?? e));
  // @ts-ignore EdgeRuntime existe no Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(tarefa); else await tarefa;
  return new Response("ok", { status: 200 });
});
