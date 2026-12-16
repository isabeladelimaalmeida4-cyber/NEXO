// Avisos no celular (Web Push) do App Atlântica.
// acao "diario": chamada pelo pg_cron todo dia às 8h (MT) com o cabeçalho x-avisos-key; manda a cada consultora os pagamentos que vencem.
// acao "teste": chamada pelo app com o login da consultora; manda um aviso de teste para os aparelhos dela.
import { createClient } from "npm:@supabase/supabase-js@2";

// Web Push sem dependências (RFC 8291 aes128gcm + VAPID RFC 8292), só WebCrypto: roda no Deno e no Node 22.
const te = new TextEncoder();
const b64u = (buf) => { const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const r = atob(s); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const cat = (...a) => { const n = a.reduce((t, x) => t + x.length, 0); const o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data));

async function vapidAuth(endpoint, vapid) {
  const aud = new URL(endpoint).origin;
  const head = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: vapid.subject })));
  const pub = unb64u(vapid.publicKey);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: vapid.privateKey, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(head + '.' + body)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${vapid.publicKey}`;
}

async function encrypt(payload, p256dh, auth) {
  const uaPub = unb64u(p256dh), secret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(secret, ecdh);
  const ikm = (await hmac(prkKey, cat(te.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(te.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

async function sendPush(sub, payload, vapid, ttl = 86400) {
  const body = await encrypt(payload, sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { Authorization: await vapidAuth(sub.endpoint, vapid), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'normal' }, body });
  return { status: r.status, text: r.status >= 300 ? (await r.text()).slice(0, 300) : '' };
}

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hojeMT = () => new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10); // MT = UTC-4 o ano todo
const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const num = (v: unknown) => { if (typeof v === "number") return v; const t = String(v ?? ""); const n = parseFloat(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return isFinite(n) ? n : 0; };

let chaves: Record<string, string> | null = null;
async function getChaves() {
  for (let i = 0; !chaves && i < 3; i++) { const { data, error } = await sb.rpc("app_avisos_chaves"); if (!error && data) chaves = data; else await new Promise((r) => setTimeout(r, 800)); }
  if (!chaves) throw new Error("não consegui ler as chaves dos avisos");
  return chaves;
}

// resumo dos pagamentos de uma consultora (mesma regra do sininho do app)
async function resumo(uid: string) {
  const { data } = await sb.from("app_registros").select("tipo,id,dados").eq("user_id", uid).in("tipo", ["vendas", "clientes"]);
  const nomes: Record<string, string> = {};
  for (const r of data || []) if (r.tipo === "clientes") nomes[r.id] = (r.dados?.nome || "").trim();
  const t = hojeMT(), lim = somaDias(t, 3);
  const venc: any[] = [], hoje: any[] = [], prox: any[] = [];
  for (const r of data || []) {
    if (r.tipo !== "vendas") continue;
    const v = r.dados || {}, quem = nomes[v.clienteId] || (v.clienteNome || "").trim() || "Venda avulsa";
    for (const p of v.parcelas || []) {
      if (p.pagoEm || !p.venc) continue;
      const x = { quem, valor: num(p.valor), venc: p.venc };
      if (p.venc < t) venc.push(x); else if (p.venc === t) hoje.push(x); else if (p.venc <= lim) prox.push(x);
    }
  }
  const tot = (l: any[]) => l.reduce((s, x) => s + x.valor, 0);
  const quem = (l: any[]) => { const n = [...new Set(l.map((x) => x.quem))]; return n.slice(0, 2).join(", ") + (n.length > 2 ? ` e mais ${n.length - 2}` : ""); };
  const linhas: string[] = [];
  if (hoje.length) linhas.push(hoje.length === 1 ? `Vence hoje: ${hoje[0].quem} (${brl(hoje[0].valor)})` : `Vencem hoje: ${hoje.length} parcelas (${brl(tot(hoje))}) · ${quem(hoje)}`);
  if (venc.length) linhas.push(`${venc.length === 1 ? "1 parcela vencida" : venc.length + " parcelas vencidas"}: ${brl(tot(venc))} · ${quem(venc)}`);
  if (prox.length) linhas.push(`Nos próximos 3 dias: ${prox.length === 1 ? prox[0].quem + " (" + brl(prox[0].valor) + ")" : prox.length + " parcelas (" + brl(tot(prox)) + ")"}`);
  if (!linhas.length) return null;
  const title = hoje.length ? "Tem pagamento vencendo hoje" : venc.length ? "Pagamentos em atraso para cobrar" : "Pagamentos chegando";
  return { title, body: linhas.join("\n"), url: "./#cobranca", tag: "cobrancas-" + t };
}

async function enviar(uid: string, msg: Record<string, string>) {
  const k = await getChaves();
  const vapid = { publicKey: k.app_vapid_public, privateKey: k.app_vapid_private, subject: "mailto:isabeladelimaalmeida4@gmail.com" };
  const { data: subs } = await sb.from("app_push").select("endpoint,p256dh,auth,falhas").eq("user_id", uid);
  let ok = 0;
  for (const s of subs || []) {
    let r = { status: 0, text: "" };
    try { r = await sendPush(s, JSON.stringify(msg), vapid); } catch (e) { r = { status: 0, text: String(e) }; }
    if (r.status === 404 || r.status === 410) { await sb.from("app_push").delete().eq("endpoint", s.endpoint); continue; }
    const certo = r.status >= 200 && r.status < 300; if (certo) ok++;
    await sb.from("app_push").update({ ultimo_envio: new Date().toISOString(), ultimo_status: r.status, falhas: certo ? 0 : (s.falhas || 0) + 1 }).eq("endpoint", s.endpoint);
  }
  return { aparelhos: (subs || []).length, entregues: ok };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const corpo = await req.json().catch(() => ({}));
    if (corpo.acao === "diario") {
      const k = await getChaves();
      if (req.headers.get("x-avisos-key") !== k.app_avisos_key) return json({ erro: "não autorizado" }, 401);
      const { data: subs } = await sb.from("app_push").select("user_id");
      const uids = [...new Set((subs || []).map((s: any) => s.user_id))];
      // simular + todos: confere o texto de todas as consultoras sem mandar nada
      let q = sb.from("app_consultoras").select("user_id").eq("ativo", true);
      if (!(corpo.simular && corpo.todos)) q = q.in("user_id", uids.length ? uids : ["00000000-0000-0000-0000-000000000000"]);
      const { data: ativas } = await q;
      const res: any[] = [];
      for (const { user_id } of ativas || []) {
        // mensalidade do Lucra: 3 dias antes, véspera, no dia e nos 2 dias depois (no 3º a conta é bloqueada)
        const { data: ms } = await sb.rpc("app_mensalidade", { p_uid: user_id });
        if (ms?.cobrada && !ms.em_dia && [3, 1, 0, -1, -2].includes(ms.dias)) {
          const dt = String(ms.vence_em).split("-").reverse().join("/"), v = "R$ " + Number(ms.valor).toFixed(2).replace(".", ",");
          const mm = { title: ms.dias > 0 ? `Mensalidade do Lucra vence em ${ms.dias === 1 ? "1 dia" : ms.dias + " dias"}` : ms.dias === 0 ? "Mensalidade do Lucra vence hoje" : "Mensalidade do Lucra vencida",
            body: ms.dias >= 0 ? `${v} (${ms.mes_txt}), vencimento ${dt}. Toque para pagar por Pix e enviar o comprovante.` : `${v} (${ms.mes_txt}) venceu em ${dt}. Pague para o acesso não ser bloqueado.`,
            url: "./cadastro/#comprovante", tag: "mensalidade" };
          res.push({ user_id, mensalidade: mm.body, ...(corpo.simular ? {} : await enviar(user_id, mm)) });
        }
        const m = await resumo(user_id);
        if (!m) { res.push({ user_id, aviso: null }); continue; }
        res.push({ user_id, aviso: m.body, ...(corpo.simular ? {} : await enviar(user_id, m)) });
      }
      return json({ dia: hojeMT(), consultoras: res.length, res });
    }
    if (corpo.acao === "teste") {
      const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await sb.auth.getUser(tok);
      if (!u?.user) return json({ erro: "faça login de novo" }, 401);
      const m = await resumo(u.user.id);
      const msg = { title: "Avisos ligados ✓", body: m ? "Hoje: " + m.body : "Todo dia às 8h você recebe aqui os pagamentos que vencem.", url: "./#cobranca", tag: "teste" };
      return json(await enviar(u.user.id, msg));
    }
    return json({ erro: "ação inválida" }, 400);
  } catch (e) { return json({ erro: (e as any)?.message || String(e) }, 500); }
});
