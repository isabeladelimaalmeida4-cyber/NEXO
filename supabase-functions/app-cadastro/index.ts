// Função "app-cadastro" — a própria pessoa cria o login do Lucra pela página /cadastro/.
//   { action: "modo" }                                        → { aberto: boolean }
//   { action: "criar", nome, telefone, indicou, site }        → { usuario, senha, liberado }
//   { action: "trocar", usuario, senha, nova }                → { ok } (troca a senha e atualiza a lista)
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let p: Record<string, unknown>;
  try { p = await req.json(); } catch { return json({ error: "Dados inválidos." }, 400); }

  if (p.action === "trocar") {
    // troca a senha logo depois do cadastro: precisa do nome e da senha atual
    const nova = String(p.nova || "");
    if (nova.length < 6 || nova.length > 40 || /\s/.test(nova)) return json({ error: "A senha nova precisa ter de 6 a 40 caracteres, sem espaços.", campo: "nova" }, 400);
    if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return json({ error: "Use letras e números na senha nova.", campo: "nova" }, 400);
    const us = chave(limpaNome(p.usuario));
    const { data: c } = await sb.from("app_consultoras").select("user_id").eq("usuario", us).maybeSingle();
    const { data: ok } = c ? await sb.rpc("app_senha_confere", { p_uid: c.user_id, p_senha: String(p.senha || "") }) : { data: false };
    if (!c || ok !== true) { await sleep(800); return json({ error: "Não consegui confirmar o seu acesso. Recarregue a página e entre no app com a senha mostrada." }, 403); }
    if (String(p.senha) === nova) return json({ error: "A senha nova é igual à atual.", campo: "nova" }, 400);
    const { error: eu } = await sb.auth.admin.updateUserById(c.user_id, { password: nova });
    if (eu) return json({ error: /weak|short|length/i.test(eu.message) ? "Senha fraca demais. Tente outra." : "Não consegui trocar a senha agora. Tente de novo." }, 400);
    await sb.rpc("app_senha_guardar", { p_uid: c.user_id, p_senha: nova });
    return json({ ok: true });
  }

  const aberto = (await cfg("cadastro_aberto")) === true;
  if (p.action === "modo") return json({ aberto });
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
  const { error: er } = await sb.rpc("app_cadastro_registrar", {
    p_uid: cu.user.id, p_usuario: usuario, p_nome: nome, p_tel: tel.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "+55 $1 $2-$3"),
    p_indicou: String(p.indicou || ""), p_senha: senha, p_ip: ipH, p_ativo: liberado,
  });
  if (er) {
    await sb.auth.admin.deleteUser(cu.user.id);
    return json({ error: "Não consegui criar o cadastro agora. Tente de novo." }, 500);
  }
  return json({ usuario: nome, senha, liberado });
});
