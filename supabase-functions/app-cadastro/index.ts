// Função "app-cadastro" — a própria pessoa cria o login do Lucra pela página /cadastro/.
//   { action: "modo" }                                        → { aberto: boolean }
//   { action: "criar", nome, telefone, indicou, site }        → { usuario, senha, liberado }
//   { action: "trocar", usuario, senha, nova }                → { ok } (troca a senha e atualiza a lista)
//   { action: "comprovante", usuario, senha | token, texto, imagem } → { status: aprovado | pendente | recusado }
//     texto = o que a página leu do comprovante (OCR da foto ou texto do PDF); imagem = JPEG reduzido em base64.
//     Confere na hora: Pix para Isabela de Lima Almeida, valor da mensalidade e data no mês atual. Tudo certo → registra o
//     pagamento no painel de mensalidades e libera o acesso. Senão o acesso é liberado na hora (provisório) e o comprovante
//     fica pendente para a análise de hora em hora; se for recusado, a conta é bloqueada de novo com o motivo.
// A senha é gerada aqui (7 letras e números) e mostrada uma vez na tela.
// Fica guardada em public.app_cadastros (só a chave de serviço lê) para a lista no Drive.
// Liga/desliga: app_config.cadastro_aberto · acesso na hora ou só depois do pagamento: app_config.cadastro_libera_acesso.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9._-]/g, "");
const limpaNome = (s: unknown) => String(s || "").replace(/\s+/g, " ").trim().split(" ").map((p) => {
  const b = p.toLowerCase();
  return ["da", "de", "do", "das", "dos", "e"].includes(b) ? b : b.charAt(0).toUpperCase() + b.slice(1);
}).join(" ");

async function cfg(k: string) {
  const { data } = await sb.from("app_config").select("valor").eq("chave", k).maybeSingle();
  return data?.valor;
}
function gerarSenha() {
  const L = "abcdefghjkmnpqrstuvwxyz", N = "23456789", T = L + N;
  const r = new Uint32Array(7); crypto.getRandomValues(r);
  let s = [...r].map((x) => T[x % T.length]);
  if (!s.some((c) => N.includes(c))) s[r[0] % 7] = N[r[1] % N.length];
  if (!s.some((c) => L.includes(c))) s[(r[0] + 3) % 7] = L[r[2] % L.length];
  return s.join("");
}
async function hashIp(ip: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("lucra:" + ip));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- conferência automática do comprovante (mês, valor, nome de quem recebe) ----------
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const MESES: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
function hojeMT() { const d = new Date(Date.now() - 4 * 3600_000); return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), iso: d.toISOString().slice(0, 10) }; }
function conferir(texto: string, devido: number, nomePessoa: string) {
  const t = norm(texto).replace(/[ \t]+/g, " ");
  const dig = t.replace(/\D/g, "");
  const destinatario = /isabela\s+de\s+lima\s+almeida/.test(t) || (/isabela/.test(t) && /almeida/.test(t)) || dig.includes("999735872");
  const valores: number[] = [];
  for (const m of t.matchAll(/(?:r\s?\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)\s?[,]\s?(\d{2})(?!\d)/g)) valores.push(Number(m[1].replace(/\./g, "") + "." + m[2]));
  for (const m of t.matchAll(/r\s?\$\s*(\d+)\.(\d{2})(?!\d)/g)) valores.push(Number(m[1] + "." + m[2]));
  const valorOk = valores.some((v) => Math.abs(v - devido) < 0.005);
  const h = hojeMT();
  const datas: string[] = [];
  const add = (d: number, m: number, a: number) => { if (a < 100) a += 2000; if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && a >= 2024 && a <= 2100) datas.push(`${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`); };
  for (const m of t.matchAll(/(\d{1,2})\s?\/\s?(\d{1,2})\s?\/\s?(\d{2,4})/g)) add(+m[1], +m[2], +m[3]);
  for (const m of t.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) add(+m[3], +m[2], +m[1]);
  for (const m of t.matchAll(/(\d{1,2})\s(?:de\s)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s(?:de\s)?(\d{4})/g)) add(+m[1], MESES[m[2]], +m[3]);
  const doMes = datas.filter((d) => d.startsWith(`${h.a}-${String(h.m).padStart(2, "0")}`) && d <= h.iso);
  const partes = norm(nomePessoa).split(" ").filter((p) => p.length > 2);
  const pagador = partes.length > 0 && partes.every((p) => t.includes(p));
  const idm = texto.toUpperCase().replace(/\s/g, "").match(/E\d{8}\d{12}[A-Z0-9]{11}/);
  return { destinatario, valores: [...new Set(valores)].slice(0, 8), valor_ok: valorOk, datas: [...new Set(datas)].slice(0, 6), data: doMes[0] || null, data_ok: doMes.length > 0, pagador_ok: pagador, id_transacao: idm ? idm[0] : null, devido };
}
async function sha(s: string) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
const b64ToHex = (b64: string) => { const bin = atob(b64); let h = "\\x"; for (let i = 0; i < bin.length; i++) h += bin.charCodeAt(i).toString(16).padStart(2, "0"); return h; };
const fmtR = (v: number) => "R$ " + v.toFixed(2).replace(".", ",");

// ---------- limite de tentativas de senha (contra chutar a senha pelas ações desta página) ----------
async function travado(usuario: string, ipH: string) {
  const desde = new Date(Date.now() - 15 * 60_000).toISOString();
  const { count: nU } = await sb.from("app_tentativas").select("id", { count: "exact", head: true }).eq("chave", usuario).gte("em", desde);
  const { count: nI } = await sb.from("app_tentativas").select("id", { count: "exact", head: true }).eq("chave", "ip:" + ipH).gte("em", desde);
  return (nU || 0) >= 5 || (nI || 0) >= 20;
}
async function errou(usuario: string, ipH: string) {
  await sb.from("app_tentativas").insert([{ chave: usuario }, { chave: "ip:" + ipH }]);
}
const TRAVADO = { error: "Muitas tentativas erradas. Espere 15 minutos e tente de novo." };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let p: Record<string, unknown>;
  try { p = await req.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const ipReq = await hashIp((req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?");

  if (p.action === "trocar") {
    // troca a senha logo depois do cadastro: precisa do nome e da senha atual
    const nova = String(p.nova || "");
    if (nova.length < 6 || nova.length > 40 || /\s/.test(nova)) return json({ error: "A senha nova precisa ter de 6 a 40 caracteres, sem espaços.", campo: "nova" }, 400);
    if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return json({ error: "Use letras e números na senha nova.", campo: "nova" }, 400);
    const us = chave(limpaNome(p.usuario));
    if (await travado(us, ipReq)) return json(TRAVADO, 429);
    const { data: c } = await sb.from("app_consultoras").select("user_id").eq("usuario", us).maybeSingle();
    const { data: ok } = c ? await sb.rpc("app_senha_confere", { p_uid: c.user_id, p_senha: String(p.senha || "") }) : { data: false };
    if (!c || ok !== true) { await errou(us, ipReq); await sleep(800); return json({ error: "Não consegui confirmar o seu acesso. Recarregue a página e entre no app com a senha mostrada." }, 403); }
    if (String(p.senha) === nova) return json({ error: "A senha nova é igual à atual.", campo: "nova" }, 400);
    const { error: eu } = await sb.auth.admin.updateUserById(c.user_id, { password: nova });
    if (eu) return json({ error: /weak|short|length/i.test(eu.message) ? "Senha fraca demais. Tente outra." : "Não consegui trocar a senha agora. Tente de novo." }, 400);
    await sb.rpc("app_senha_guardar", { p_uid: c.user_id, p_senha: nova });
    return json({ ok: true });
  }

  if (p.action === "comprovante") {
    // quem já está logado no app manda o token da sessão; quem não está, manda nome e senha
    let c: { user_id: string; nome: string; ativo: boolean } | null = null, ok: unknown = false;
    if (p.token) {
      const { data: u } = await sb.auth.getUser(String(p.token));
      if (u?.user) { const { data } = await sb.from("app_consultoras").select("user_id, nome, ativo").eq("user_id", u.user.id).maybeSingle(); c = data; ok = !!data; }
    } else {
      const us = chave(limpaNome(p.usuario));
      if (await travado(us, ipReq)) return json(TRAVADO, 429);
      const { data } = await sb.from("app_consultoras").select("user_id, nome, ativo").eq("usuario", us).maybeSingle(); c = data;
      if (c) ({ data: ok } = await sb.rpc("app_senha_confere", { p_uid: c.user_id, p_senha: String(p.senha || "") }));
      if (!c || ok !== true) await errou(us, ipReq);
    }
    if (!c || ok !== true) { await sleep(800); return json({ error: "Nome ou senha não conferem. Use o nome completo e a senha do seu cadastro.", campo: "login" }, 403); }
    const img = String(p.imagem || "").replace(/^data:image\/\w+;base64,/, "");
    const texto = String(p.texto || "").slice(0, 8000);
    if (!img && texto.trim().length < 20) return json({ error: "Anexe o comprovante (foto, print ou PDF).", campo: "arquivo" }, 400);
    if (img.length > 1_400_000) return json({ error: "Arquivo grande demais. Envie um print do comprovante.", campo: "arquivo" }, 400);
    // a página sempre manda a imagem convertida em JPEG; qualquer outro arquivo (ex.: .php, .html, .svg) é recusado
    if (img && (!/^\/9j\//.test(img) || !/^[A-Za-z0-9+/]+=*$/.test(img))) return json({ error: "Envie uma foto, um print ou o PDF do comprovante.", campo: "arquivo" }, 400);
    if (!img) return json({ error: "Anexe a foto, o print ou o PDF do comprovante.", campo: "arquivo" }, 400);
    const desde = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count } = await sb.from("app_comprovantes").select("id", { count: "exact", head: true }).eq("user_id", c.user_id).gte("enviado_em", desde);
    if ((count || 0) >= 6) return json({ error: "Muitos envios hoje. Aguarde a análise ou fale com quem te indicou." }, 429);
    const { data: pend } = await sb.from("app_comprovantes").select("id").eq("user_id", c.user_id).eq("status", "pendente").limit(1);
    const { data: devidoRaw } = await sb.rpc("app_valor_mensal", { p_uid: c.user_id });
    const devido = Number(devidoRaw) || 36.9;
    const conf = conferir(texto, devido, c.nome || "");
    const th = texto.trim() ? await sha(norm(texto).replace(/\s+/g, " ").trim()) : null;
    // comprovante repetido (mesmo ID de transação ou mesmo texto já aprovado para outra pessoa ou outro mês)
    let duplicado = false;
    if (conf.id_transacao) { const { count: n } = await sb.from("app_comprovantes").select("id", { count: "exact", head: true }).eq("id_transacao", conf.id_transacao).in("status", ["aprovado", "pendente"]); duplicado = (n || 0) > 0; }
    if (!duplicado && th) { const { count: n } = await sb.from("app_comprovantes").select("id", { count: "exact", head: true }).eq("texto_hash", th).in("status", ["aprovado", "pendente"]); duplicado = (n || 0) > 0; }
    const ins = { user_id: c.user_id, tipo: String(p.tipo || "imagem").slice(0, 20), imagem: img ? b64ToHex(img) : null, texto, texto_hash: th, id_transacao: conf.id_transacao, conferencia: { ...conf, duplicado } };
    const { data: row, error: ei } = await sb.from("app_comprovantes").insert(ins).select("id").single();
    if (ei || !row) return json({ error: "Não consegui receber o comprovante agora. Tente de novo." }, 500);
    if (pend && pend.length) await sb.from("app_comprovantes").update({ status: "recusado", motivo: "Substituído por um envio mais novo.", analisado_em: new Date().toISOString(), analisado_por: "sistema" }).eq("id", pend[0].id).eq("status", "pendente");
    if (duplicado) {
      await sb.rpc("app_comprovante_recusar", { p_id: row.id, p_motivo: "este comprovante já foi usado antes.", p_por: "conferência automática" });
      return json({ status: "recusado", motivo: "Este comprovante já foi usado antes. Envie o comprovante do seu pagamento." });
    }
    if (conf.destinatario && conf.valor_ok && conf.data_ok && conf.id_transacao) {
      await sb.rpc("app_comprovante_aprovar", { p_id: row.id, p_valor: devido, p_pago_em: conf.data, p_por: "conferência automática", p_obs: `Pix para Isabela de Lima Almeida, ${fmtR(devido)}, ${conf.data!.split("-").reverse().join("/")}` + (conf.pagador_ok ? "" : " (pago por outra pessoa ou nome não lido)") });
      return json({ status: "aprovado" });
    }
    // libera na hora enquanto o comprovante é conferido (se recusado depois, bloqueia de novo)
    const { data: prov } = await sb.rpc("app_comprovante_provisorio", { p_id: row.id });
    if (prov === true) return json({ status: "pendente", liberado: true });
    if (!c.ativo) {
      const h = new Date(Date.now() - 4 * 3600_000);
      await sb.from("app_consultoras").update({ aviso: `Recebemos o seu comprovante em ${h.toISOString().slice(8, 10)}/${h.toISOString().slice(5, 7)} às ${h.toISOString().slice(11, 16)}. Ele está em análise: o acesso é liberado em até 1 hora (das 7h às 23h).` }).eq("user_id", c.user_id);
    }
    return json({ status: "pendente" });
  }

  const aberto = (await cfg("cadastro_aberto")) === true;
  if (p.action === "modo") {
    const pix = await cfg("pix");
    const { data: v } = await sb.from("ctrl_ajustes").select("valor").eq("chave", "valor_mensal").maybeSingle();
    return json({ aberto, pix: pix ? { chave: pix.chave, chave_txt: pix.chave_txt, tipo: pix.tipo, nome: pix.nome, cidade: pix.cidade, valor: Number(v?.valor) || 0 } : null });
  }
  if (p.action !== "criar") return json({ error: "Ação inválida" }, 400);
  if (!aberto) return json({ error: "Os cadastros estão fechados no momento. Fale com quem te indicou." }, 403);
  if (p.site) { await sleep(800); return json({ error: "Não foi possível concluir." }, 400); } // robô preencheu o campo escondido

  const nome = limpaNome(p.nome);
  if (!/^[\p{L}' -]{5,60}$/u.test(nome) || nome.split(" ").length < 2) return json({ error: "Digite o seu nome completo (nome e sobrenome).", campo: "nome" }, 400);
  const tel = String(p.telefone || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (!/^\d{10,11}$/.test(tel)) return json({ error: "Digite o WhatsApp com DDD (ex.: 66 99999-9999).", campo: "telefone" }, 400);
  const usuario = chave(nome);
  if (usuario.length < 4) return json({ error: "Digite o seu nome completo.", campo: "nome" }, 400);

  // limite contra abuso: 3 por hora por aparelho/rede, 30 por hora no total
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  const ipH = await hashIp(ip);
  const desde = new Date(Date.now() - 3600_000).toISOString();
  const { count: nIp } = await sb.from("app_cadastros").select("user_id", { count: "exact", head: true }).eq("ip_hash", ipH).gte("criado_em", desde);
  const { count: nTot } = await sb.from("app_cadastros").select("user_id", { count: "exact", head: true }).eq("origem", "cadastro").gte("criado_em", desde);
  if ((nIp || 0) >= 3 || (nTot || 0) >= 30) return json({ error: "Muitos cadastros em pouco tempo. Tente de novo daqui a uma hora." }, 429);

  const { data: existe } = await sb.from("app_consultoras").select("user_id").eq("usuario", usuario).maybeSingle();
  if (existe) return json({ error: "Já existe um cadastro com esse nome. Se for você, é só entrar no app. Se não for, acrescente mais um sobrenome.", campo: "nome" }, 409);

  const senha = gerarSenha();
  const liberado = (await cfg("cadastro_libera_acesso")) !== false;
  const { data: cu, error: ec } = await sb.auth.admin.createUser({ email: usuario + "@atlantica.local", password: senha, email_confirm: true, user_metadata: { nome } });
  if (ec || !cu?.user) {
    if (/already|exists|registered/i.test(ec?.message || "")) return json({ error: "Já existe um cadastro com esse nome. Acrescente mais um sobrenome.", campo: "nome" }, 409);
    return json({ error: "Não consegui criar o cadastro agora. Tente de novo." }, 500);
  }
  const { data: lib, error: er } = await sb.rpc("app_cadastro_registrar", {
    p_uid: cu.user.id, p_usuario: usuario, p_nome: nome, p_tel: tel.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "+55 $1 $2-$3"),
    p_indicou: String(p.indicou || ""), p_senha: senha, p_ip: ipH, p_ativo: liberado,
  });
  if (er) {
    await sb.auth.admin.deleteUser(cu.user.id);
    return json({ error: "Não consegui criar o cadastro agora. Tente de novo." }, 500);
  }
  return json({ usuario: nome, senha, liberado: lib === true || (lib == null && liberado) });
});
