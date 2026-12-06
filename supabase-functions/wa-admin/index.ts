// Ações do painel que precisam do servidor: conectar o número na Evolution API
// (cria a instância, liga o webhook do agente e devolve o QR Code ou o código),
// ver o estado da conexão, desconectar e excluir.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function config() {
  const { data } = await sb.from("wa_config").select("chave,valor");
  return Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor])) as Record<string, string>;
}

async function evo(c: Record<string, string>, metodo: string, caminho: string, corpo?: unknown) {
  const base = (c.evolution_url || "").replace(/\/+$/, "");
  if (!base || !c.evolution_key) throw new Error("Configure a URL e a chave da Evolution API na aba Configuração.");
  let r: Response;
  try {
    r = await fetch(base + caminho, {
      method: metodo,
      headers: { apikey: c.evolution_key, "Content-Type": "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(25000),
    });
  } catch (_e) {
    throw new Error("Não consegui falar com a Evolution API nesse endereço. Confira a URL.");
  }
  const txt = await r.text();
  let j: any = {};
  try { j = JSON.parse(txt); } catch { j = { texto: txt.slice(0, 300) }; }
  return { ok: r.ok, status: r.status, j };
}

const msgErro = (j: any) => {
  const m = j?.response?.message ?? j?.message ?? j?.error ?? j?.texto ?? "";
  return Array.isArray(m) ? m.flat().join(" ") : String(m);
};

async function garantirInstancia(c: Record<string, string>, n: any) {
  const nome = n.instancia || `nexo-${n.telefone}`;
  const est = await evo(c, "GET", `/instance/connectionState/${encodeURIComponent(nome)}`);
  if (!est.ok) {
    const cr = await evo(c, "POST", "/instance/create", {
      instanceName: nome, integration: "WHATSAPP-BAILEYS", qrcode: true,
    });
    if (!cr.ok && !/already|em uso|in use|exist/i.test(msgErro(cr.j))) {
      if (cr.status === 401 || cr.status === 403) throw new Error("A Evolution recusou a chave. Confira a chave global na aba Configuração.");
      throw new Error("A Evolution não criou a instância: " + (msgErro(cr.j) || cr.status));
    }
  }
  // liga o webhook do agente (sempre, para garantir)
  const url = `${URL_SB}/functions/v1/wa-agente?token=${c.webhook_token}`;
  const wh = await evo(c, "POST", `/webhook/set/${encodeURIComponent(nome)}`, {
    webhook: { enabled: true, url, webhookByEvents: false, webhookBase64: false, events: ["MESSAGES_UPSERT"] },
  });
  if (!wh.ok) {
    // formato antigo (v1)
    const wh1 = await evo(c, "POST", `/webhook/set/${encodeURIComponent(nome)}`, {
      enabled: true, url, webhook_by_events: false, webhook_base64: false, events: ["MESSAGES_UPSERT"],
    });
    if (!wh1.ok) throw new Error("Não consegui ligar o webhook: " + (msgErro(wh.j) || wh.status));
  }
  if (n.instancia !== nome) await sb.from("wa_numeros").update({ instancia: nome }).eq("id", n.id);
  return nome;
}

async function meta(c: Record<string, string>, metodo: string, caminho: string, corpo?: unknown) {
  if (!c.meta_token) throw new Error("Cole o token de acesso da Meta na aba Configuração.");
  let r: Response;
  try {
    r = await fetch(`https://graph.facebook.com/${c.meta_versao || "v27.0"}/${caminho}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${c.meta_token}`, "Content-Type": "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (_e) {
    throw new Error("Não consegui falar com a Meta agora. Tente de novo.");
  }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = j?.error ?? {};
    if (e.code === 190) throw new Error("O token da Meta é inválido ou expirou. Gere outro e cole na Configuração.");
    if (e.code === 100 && /nonexist|does not exist|Unsupported get/i.test(e.message ?? "")) throw new Error("A Meta não encontrou esse ID. Confira o ID da conta do WhatsApp Business.");
    throw new Error("A Meta respondeu: " + (e.error_user_msg || e.message || r.status));
  }
  return j;
}
const CAMPOS_NUM = "id,display_phone_number,verified_name,quality_rating,code_verification_status,platform_type";

async function estado(c: Record<string, string>, nome: string, id: string) {
  const r = await evo(c, "GET", `/instance/connectionState/${encodeURIComponent(nome)}`);
  const s = r.ok ? String(r.j?.instance?.state ?? r.j?.state ?? "desconhecido") : "sem_instancia";
  await sb.from("wa_numeros").update({ conexao: s }).eq("id", id);
  return s;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  // só quem tem acesso ao painel
  const auth = req.headers.get("Authorization") ?? "";
  const doUsuario = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: admin } = await doUsuario.rpc("wa_eh_admin");
  if (admin !== true) return json({ erro: "Acesso negado" }, 403);

  let b: any;
  try { b = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
  const c = await config();

  try {
    if (b.acao === "testar_evolution") {
      const r = await evo(c, "GET", "/instance/fetchInstances");
      if (r.status === 401 || r.status === 403) return json({ ok: false, erro: "A Evolution respondeu, mas recusou a chave." });
      if (!r.ok) return json({ ok: false, erro: "A Evolution respondeu com erro " + r.status + "." });
      return json({ ok: true, instancias: Array.isArray(r.j) ? r.j.length : null });
    }

    if (b.acao === "meta_testar") {
      if (!c.meta_waba_id) return json({ ok: false, erro: "Cole o ID da conta do WhatsApp Business na Configuração." });
      const lista = await meta(c, "GET", `${encodeURIComponent(c.meta_waba_id)}/phone_numbers?fields=${CAMPOS_NUM}`);
      // assina o app nesta conta para a Meta mandar as mensagens para o webhook
      let assinado = true;
      try { await meta(c, "POST", `${encodeURIComponent(c.meta_waba_id)}/subscribed_apps`); } catch (_e) { assinado = false; }
      return json({ ok: true, assinado, numeros: lista?.data ?? [] });
    }

    const { data: n } = await sb.from("wa_numeros").select("*").eq("id", b.numero_id).maybeSingle();
    if (!n) return json({ erro: "Número não encontrado." }, 404);

    if (b.acao === "conectar") {
      const nome = await garantirInstancia(c, n);
      const s = await estado(c, nome, n.id);
      if (s === "open") return json({ estado: s, instancia: nome });
      const q = b.modo === "codigo" ? `?number=55${n.telefone}` : "";
      const r = await evo(c, "GET", `/instance/connect/${encodeURIComponent(nome)}${q}`);
      if (!r.ok) return json({ erro: "A Evolution não gerou o QR Code: " + (msgErro(r.j) || r.status) });
      let qr = r.j?.base64 ?? r.j?.qrcode?.base64 ?? null;
      if (qr && !String(qr).startsWith("data:")) qr = "data:image/png;base64," + qr;
      return json({ estado: s, instancia: nome, qr, codigo: r.j?.pairingCode ?? r.j?.qrcode?.pairingCode ?? null });
    }

    if (b.acao === "meta_estado") {
      if (!n.meta_phone_id) return json({ ligado: false });
      const d = await meta(c, "GET", `${encodeURIComponent(n.meta_phone_id)}?fields=${CAMPOS_NUM}`);
      return json({ ligado: true, numero: d });
    }

    if (b.acao === "meta_registrar") {
      if (!n.meta_phone_id) return json({ erro: "Escolha primeiro o número da Meta nesta ficha." });
      if (!/^\d{6}$/.test(String(b.pin ?? ""))) return json({ erro: "O PIN de registro precisa ter 6 dígitos." });
      await meta(c, "POST", `${encodeURIComponent(n.meta_phone_id)}/register`, { messaging_product: "whatsapp", pin: String(b.pin) });
      return json({ ok: true });
    }

    if (b.acao === "estado") {
      if (!n.instancia) return json({ estado: "sem_instancia" });
      return json({ estado: await estado(c, n.instancia, n.id) });
    }

    if (b.acao === "desconectar") {
      if (n.instancia) await evo(c, "DELETE", `/instance/logout/${encodeURIComponent(n.instancia)}`);
      await sb.from("wa_numeros").update({ conexao: "close" }).eq("id", n.id);
      return json({ estado: "close" });
    }

    if (b.acao === "excluir") {
      if (n.instancia && c.evolution_url && c.evolution_key) {
        await evo(c, "DELETE", `/instance/logout/${encodeURIComponent(n.instancia)}`).catch(() => {});
        await evo(c, "DELETE", `/instance/delete/${encodeURIComponent(n.instancia)}`).catch(() => {});
      }
      await sb.from("wa_numeros").delete().eq("id", n.id);
      return json({ ok: true });
    }

    return json({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    return json({ erro: (e as Error).message });
  }
});
