/* Leitor de anotações do controle financeiro: transforma "comprei uma coxinha de 8 reais" em lançamentos.
   Sem internet e sem IA: regras em português. Usado dentro do index.html (copiado pelo build) e testado com node. */
const FL=(()=>{
  const tira=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const UN={zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,quatorze:14,catorze:14,quinze:15,dezesseis:16,dezessete:17,dezoito:18,dezenove:19,
    vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90,cem:100,cento:100,duzentos:200,duzentas:200,trezentos:300,trezentas:300,quatrocentos:400,quatrocentas:400,quinhentos:500,quinhentas:500,
    seiscentos:600,seiscentas:600,setecentos:700,setecentas:700,oitocentos:800,oitocentas:800,novecentos:900,novecentas:900};
  /* "vinte e cinco reais e cinquenta centavos" -> "25 reais e 50 centavos"; "mil e duzentos" -> "1200" */
  function palavrasParaNumeros(t){
    const ws=t.split(/(\s+)/);const out=[];let i=0;
    const ehNum=w=>UN[w]!=null||w==='mil';
    while(i<ws.length){
      const w=ws[i];
      if(!ehNum(w)){out.push(w);i++;continue}
      // "um"/"uma" sozinhos geralmente são artigos ("uma coxinha"): só vira número se vier antes de reais/mil/centavos
      let j=i,total=0,parte=0,usou=[];
      while(j<ws.length){
        const x=ws[j];
        if(/^\s+$/.test(x)){j++;continue}
        if(x==='mil'){parte=(parte||1)*1000;total+=parte;parte=0;usou.push(j);j++;continue}
        if(UN[x]!=null){parte+=UN[x];usou.push(j);j++;continue}
        if(x==='e'){ // continua só se depois vier outro número
          let k=j+1;while(k<ws.length&&/^\s+$/.test(ws[k]))k++;
          if(k<ws.length&&ehNum(ws[k])){j=k;continue}
        }
        break}
      const fim=usou[usou.length-1]+1;
      const prox=(ws.slice(fim).join('').trim().split(/\s+/)[0]||'');
      const sozinho=usou.length===1&&(w==='um'||w==='uma')&&!/^(real|reais|mil|centavo|centavos|conto|contos|pila|pilas)$/.test(prox);
      if(sozinho){out.push(w);i++;continue}
      out.push(String(total+parte));i=fim}
    return out.join('')}
  const num=s=>{s=String(s).trim();if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s))return+s.replace(/\./g,'').replace(',','.');return+s.replace(',','.')};
  /* acha o valor em reais; devolve {valor, ini, fim} */
  function acharValor(t){
    const pads=[
      /r\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/,
      /(\d{1,3}(?:\.\d{3})+|\d+)(?:\s*(?:reais|real|conto|contos|pila|pilas))\s*(?:e\s*(\d{1,2})\s*(?:centavos?)?)?/,
      /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}|\d+\.\d{1,2}(?!\d))(?!\s*(?:\/|h\b|%))/,
    ];
    for(let n=0;n<pads.length;n++){const m=t.match(pads[n]);if(!m)continue;
      let v=num(m[1]);if(n===1&&m[2])v+=+m[2]/100;
      if(v>0)return{valor:Math.round(v*100)/100,ini:m.index,fim:m.index+m[0].length}}
    // último recurso: um número solto que não é dia/hora/quantidade
    const re=/(?<![\/\d])(\d+)(?![\/\d])/g;let m,ult=null;
    while((m=re.exec(t))){const antes=t.slice(Math.max(0,m.index-5),m.index);if(/dia\s*$|as\s*$|x\s*$/.test(antes))continue;const depois=t.slice(m.index+m[0].length,m.index+m[0].length+8);if(/^\s*(x|vez|vezes|unid|h\b|hora|%|de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))/.test(depois))continue;ult=m}
    if(ult)return{valor:+ult[1],ini:ult.index,fim:ult.index+ult[0].length,chute:true};
    return null}
  const MESES=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const pad=n=>String(n).padStart(2,'0');
  function acharData(t,hoje){
    const d0=new Date(hoje+'T12:00:00');const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    const menos=n=>{const d=new Date(d0);d.setDate(d.getDate()-n);return iso(d)};
    let m;
    if(/\banteontem\b/.test(t))return{data:menos(2),txt:/anteontem/};
    if(/\bontem\b/.test(t))return{data:menos(1),txt:/ontem/};
    if((m=t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))){let a=m[3]?+m[3]:d0.getFullYear();if(a<100)a+=2000;const mm=+m[2],dd=+m[1];if(!m[3]&&new Date(`${a}-${pad(mm)}-${pad(dd)}T12:00:00`)<new Date(d0.getTime()-60*864e5))a++;if(mm>=1&&mm<=12&&dd>=1&&dd<=31)return{data:`${a}-${pad(mm)}-${pad(dd)}`,dia:dd,txt:new RegExp(m[0].replace(/\//g,'\\/'))}}
    if((m=t.match(new RegExp(`\\b(?:dia\\s*)?(\\d{1,2})\\s*de\\s*(${MESES.join('|')})(?:\\s*de\\s*(\\d{4}))?`)))){const mm=MESES.indexOf(m[2])+1;let a=m[3]?+m[3]:d0.getFullYear();if(!m[3]&&new Date(`${a}-${pad(mm)}-${pad(+m[1])}T12:00:00`)<new Date(d0.getTime()-60*864e5))a++;return{data:`${a}-${pad(mm)}-${pad(+m[1])}`,dia:+m[1],txt:new RegExp(m[0])}}
    if((m=t.match(/\bdia\s*(\d{1,2})\b/))){const dd=+m[1];if(dd>=1&&dd<=31){return{data:`${d0.getFullYear()}-${pad(d0.getMonth()+1)}-${pad(dd)}`,dia:dd,txt:new RegExp(m[0])}}}
    if(/\bhoje\b/.test(t))return{data:hoje,txt:/hoje/};
    return{data:hoje,padrao:true}}
  const CATS=[
    ['Alimentação',/coxinha|lanche|almoc|janta|cafe\b|cafezinho|paste(l|is)\b|pizza|hamburg|mercado|padaria|comida|acai|refri|salgad|marmita|restaurante|sorvete|bolo|pao\b|agua de coco|ifood|bebida|cerveja|suco/],
    ['Água, luz e internet',/\bluz\b|energia|conta de agua|internet|wi-?fi|\bgas\b|botijao/],
    ['Transporte',/gasolina|combustivel|etanol|alcool|uber|\b99 ?(pop|taxi|corrida)\b|onibus|estacionamento|mototaxi|passagem|pedagio|oficina|pneu|oleo do carro|moto\b|carro\b/],
    ['Telefone',/celular|recarga|credito do celular|plano do celular|telefone/],
    ['Moradia',/aluguel|condominio|iptu|casa\b/],
    ['Marketing e divulgação',/impulsion|anuncio|instagram|facebook|panfleto|cartao de visita|divulga|trafego|banner|adesivo/],
    ['Embalagens',/sacola|embalage|laco|caixinha|caixa de presente|papel de presente|fita/],
    ['Empréstimo / cartão',/fatura|emprestimo|cartao de credito|juros|parcela do cartao/],
    ['Pró-labore / retirada',/pro-?labore|retirada|salario meu/],
  ];
  const categoria=t=>{for(const[c,re]of CATS)if(re.test(t))return c;return'Outros'};
  function tipo(t){
    if(/\b(recebi|ganhei|entrou|entraram|me pagou|me pagaram|pagou pra mim|pagaram|caiu na conta|caiu o pix|pix recebido|transferencia recebida|bonus|comissao|lucro da|vendi)\b/.test(t))return'entrada';
    if(/\b(todo mes|todos os meses|todo dia \d|mensal|mensalmente|por mes|ao mes|mensalidade|conta fixa|fixo|fixa)\b/.test(t))return'fixa';
    return'despesa'}
  const VERBOS=/^(eu\s+)?(hoje\s+|ontem\s+|anteontem\s+)?(eu\s+)?(comprei|gastei( com)?|paguei|pago|vou pagar|tenho que pagar|tive que pagar|recebi|ganhei|vendi|lancar|lanca|anota|anotar|coloca|colocar|registrar|registra|foi|deu|teve|conta fixa( de)?|despesa( de)?|gasto( com| de)?|entrada( de)?)\s+/;
  const RUIDO=/\b(dia|no valor de|valor de|que custou|custou|pelo preco de|por|de|da|do|com|reais|real|centavos|conto|contos|pila|pilas|todo mes|todos os meses|por mes|ao mes|mensal(mente)?|hoje|ontem|anteontem|no pix|no dinheiro|no cartao|em dinheiro)\s*$/;
  function descricao(orig,t,cortes){
    // corta os trechos do valor e da data no texto sem acento (mesmas posições do original normalizado)
    let s=orig.normalize('NFC');
    const base=tira(s);if(base.length!==s.length){s=base} // se a normalização mudou o tamanho, segue sem acento
    cortes.sort((a,b)=>b[0]-a[0]).forEach(([a,b])=>{s=s.slice(0,a)+' '+s.slice(b)});
    s=s.replace(/\s+/g,' ').trim();
    let low=tira(s);
    for(let k=0;k<4;k++){const m=low.match(VERBOS);if(!m)break;s=s.slice(m[0].length);low=low.slice(m[0].length)}
    s=s.replace(/^(um|uma|uns|umas|o|a|os|as|na|no|em)\s+/i,'').replace(/^(no pix|pix|no dinheiro|no cartao|no cartão)\s+(pro|pra|para|ao|a|o)?\s*/i,'');
    for(let k=0;k<5;k++){const l=tira(s);const m=l.match(RUIDO);if(!m||!m[0].trim())break;s=s.slice(0,l.length-m[0].length).trim()}
    s=s.replace(/^(de|da|do|com)\s+/i,'').replace(/[\s,.;:-]+$/,'').trim();
    if(s.length>48)s=s.slice(0,48).replace(/\s\S*$/,'')+'…';
    return s?s[0].toUpperCase()+s.slice(1):''}
  function lerFrase(orig,hoje){
    let t=tira(orig).replace(/[!?]/g,' ');
    t=palavrasParaNumeros(t);
    const v=acharValor(t),d=acharData(t,hoje),tp=tipo(t);
    // descrição: tira valor e data do texto já com números
    const cortes=[];if(v)cortes.push([v.ini,v.fim]);if(d.txt){const m=t.match(d.txt);if(m)cortes.push([m.index,m.index+m[0].length])}
    const desc=descricao(t,t,cortes)||(tp==='entrada'?'Entrada':'Gasto');
    // reaproveita acentos do original quando a descrição aparece nele
    const origLow=tira(orig);const pos=origLow.indexOf(tira(desc).replace(/…$/,''));
    const descBonita=pos>=0?orig.substr(pos,desc.replace(/…$/,'').length).replace(/^./,c=>c.toUpperCase())+(desc.endsWith('…')?'…':''):desc;
    const futuro=/vou pagar|tenho que pagar|preciso pagar|vai vencer|vence|a pagar|falta pagar/.test(t)||d.data>hoje;
    return{kind:tp,pago:!futuro,nome:descBonita,valor:v?v.valor:0,chute:!!(v&&v.chute),data:d.data,dia:d.dia||0,dataPadrao:!!d.padrao,categoria:tp==='entrada'?'':categoria(t),texto:orig.trim()}}
  /* várias anotações: uma por linha, ou separadas por "e também", ";" ou ponto */
  function lerTexto(texto,hoje){
    const partes=String(texto||'').split(/\n+|;|(?<=\D)\.\s+|\s+e\s+tambem\s+|\s+e\s+também\s+|\s+depois\s+(?=comprei|paguei|gastei|recebi)/i).map(s=>s.trim()).filter(s=>s.length>1);
    const itens=[];
    partes.forEach(p=>{const it=lerFrase(p,hoje);
      // linha sem valor e sem verbo logo depois de outra: junta como observação
      if(!it.valor&&itens.length&&!/comprei|paguei|gastei|recebi|ganhei/.test(tira(p))){itens[itens.length-1].texto+=' '+p;return}
      itens.push(it)});
    return itens}
  /* texto lido de uma foto de cupom/nota/comprovante */
  function lerCupom(txt,hoje){
    const linhas=String(txt||'').split(/\n/).map(l=>l.trim()).filter(Boolean);const t=tira(txt);
    const valores=[];const re=/(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})/g;
    linhas.forEach((l,ix)=>{const ll=tira(l);let m;while((m=re.exec(l))){valores.push({v:num(m[1]),total:/total|valor pago|valor a pagar|a pagar|valor:|valor do pix|valor da transferencia|pago\b/.test(ll),ix})}});
    let v=0;const tot=valores.filter(x=>x.total);if(tot.length)v=tot[tot.length-1].v;else if(valores.length)v=Math.max(...valores.map(x=>x.v));
    const d=acharData(t,hoje);
    const nomeLinha=linhas.find(l=>/[a-zA-ZÀ-ú]{3,}/.test(l)&&!/cupom|fiscal|cnpj|cpf|extrato|comprovante|documento|nfc|data|hora|sat\b|danfe|consumidor|^\W/i.test(l))||'';
    const entrada=/pix recebido|transferencia recebida|voce recebeu|recebeu um pix|credito em conta/.test(t);
    const quem=(txt.match(/(?:para|destino|recebedor|favorecido)\s*:?\s*\n?\s*([A-ZÀ-Ú][^\n]{2,40})/i)||[])[1];
    const nome=entrada?'Pix recebido':(quem&&/pix|transfer/.test(t)?'Pix para '+quem.trim():nomeLinha.replace(/\s{2,}/g,' ').slice(0,40));
    return{kind:entrada?'entrada':'despesa',nome:nome||'Compra (foto)',valor:v,data:d.data,dataPadrao:!!d.padrao,categoria:entrada?'':categoria(t),texto:linhas.slice(0,6).join(' · ')}}
  return{lerTexto,lerFrase,lerCupom,palavrasParaNumeros,tira}
})();
if(typeof module!=='undefined')module.exports=FL;
