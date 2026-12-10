"""Telas atuais da demonstração para o vídeo de 40 s."""
import asyncio, json
from playwright.async_api import async_playwright
OUT='/home/claude/ad/cap/'; DEMO='file:///home/claude/nexo/atlantica-app/demo/index.html'
GO="""([r,extra])=>{const pick=(k,f)=>{const l=Object.values(S.data[k]).filter(f||(()=>true));return l[0]&&l[0].id};
 const ids={venda:pick('vendas',v=>(v.parcelas||[]).length>1),empresa:pick('empresas',e=>e.celular&&e.atividade)};
 closeSheet&&closeSheet();if(typeof fecharSacola==='function'&&S.sacolaAberta)fecharSacola();
 S.stack=[];go(r,ids[r]?{id:ids[r],...(extra||{})}:(extra||{}));window.scrollTo(0,0)}"""
BB="""(q)=>{let els=[...document.querySelectorAll(q.s)];if(q.t)els=els.filter(e=>(e.innerText||'').includes(q.t));const e=els[q.i||0];if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}"""
meta={}
# o vídeo é do app (Vendalia), não de uma empresa: tira o nome da marca das telas
NEUTRO="""()=>{const tr=t=>t.replace(/site oficial Atlântica Natural|site oficial Atlântica/g,'site da marca').replace(/Atlântica Natural/g,'Minha marca').replace(/Atlântica/g,'da marca');
 const MSG='Olá! Tudo bem? Sou a Maria, consultora aqui em Rondonópolis. Vi que vocês atendem muitas clientes e acho que a minha linha de cosméticos naturais combina com o seu público. Posso te mandar o catálogo?';
 document.querySelectorAll('textarea').forEach(t=>{if(/Atlântica/.test(t.value))t.value=MSG});
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(/Atlântica/.test(n.nodeValue)){if(n.parentNode&&n.parentNode.tagName==='TEXTAREA')continue;n.nodeValue=n.nodeValue.length>80?MSG:tr(n.nodeValue)}}}"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--lang=pt-BR'])
    ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,locale='pt-BR',is_mobile=True,has_touch=True)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.route('**/fonts.g*/**',lambda r:r.abort())
    await pg.goto(DEMO); await pg.wait_for_timeout(800)
    await pg.add_style_tag(content='*{caret-color:transparent!important}#toast,.toast,.demo-strip{display:none!important}')
    go=lambda r,extra=None: f"({GO})({json.dumps([r,extra])})"
    async def shot(name,js=None,wait=400,q=None):
      if js: await pg.evaluate(js)
      await pg.wait_for_timeout(wait)
      await pg.evaluate(NEUTRO)
      await pg.screenshot(path=OUT+name+'.jpg',type='jpeg',quality=92)
      bx={}
      for k,v in (q or {}).items():
        s,t,i=(list(v)+[None,0])[:3]; bx[k]=await pg.evaluate(BB,{'s':s,'t':t,'i':i or 0})
      meta[name]=bx; print(name,bx)
    await shot('inicio',go('inicio'),q={'hero':('.hero',None)})
    await shot('busca',go('busca'))
    await pg.click('[data-v="p:barbearias"]'); await pg.wait_for_timeout(250)
    await pg.click('#buscaForm button[type=submit]'); await pg.wait_for_timeout(1500)
    yl=await pg.evaluate("document.querySelector('.list').getBoundingClientRect().top+scrollY-150")
    await shot('busca_res',f'scrollTo(0,{yl})',q={'lista':('.list',None)})
    # empresa -> conferir mensagem
    await pg.evaluate(go('empresa')); await pg.wait_for_timeout(400)
    await pg.evaluate("()=>{const a=[...document.querySelectorAll('a[href^=\"https://wa.me/\"]')].find(x=>/text=/.test(x.getAttribute('href')));if(a)previewWa(a)}")
    await shot('conferir',None,wait=500,q={'msg':('#f_waMsg',None),'go':('#waPrevGo',None)})
    await pg.evaluate('closeSheet()')
    # nova venda com itens
    await pg.evaluate("()=>{S.draft=null;go('novaVenda')}"); await pg.wait_for_timeout(400)
    await pg.evaluate("""()=>{const ps=arr('produtos');const c=arr('clientes')[0];S.draft.clienteId=c.id;S.draft.itens=[{produtoId:ps[0].id,nome:ps[0].nome,qtd:2,preco:ps[0].preco},{produtoId:ps[2].id,nome:ps[2].nome,qtd:1,preco:ps[2].preco}];render()}""")
    await pg.evaluate("()=>{const d=document.querySelector('input[type=date]');if(d){const v=d.value.split('-');d.type='text';d.value=v[2]+'/'+v[1]+'/'+v[0]}}")
    await shot('novavenda',None)
    await shot('clientes',go('clientes'),q={'banner':('.vbanner',None),'venc':('.item.venc',None)})
    cid=await pg.evaluate("(()=>{const t=today();const v=arr('vendas').find(v=>(v.parcelas||[]).some(p=>!p.pagoEm&&p.venc<t));return v&&v.clienteId})()")
    await shot('cliente',f"go('cliente',{{id:{json.dumps(cid)}}})",q={'stats':('.grid4',None),'pago':('[data-a=baixa]',None)})
    await shot('cobranca',go('cobranca'))
    await shot('produtos',go('produtos'))
    await pg.evaluate("()=>{S.config.sacola=[]}")
    for i in [0,0,1,3]:
      await pg.locator('[data-a=sacolaAdd]').nth(i).click(); await pg.wait_for_timeout(60)
    await shot('sacola',"abrirSacola()",wait=500)
    await pg.evaluate("fecharSacola()")
    await shot('carreira',go('carreira'),q={'ev':('.card',' Escritório Virtual')})
    y=await pg.evaluate("(()=>{const e=[...document.querySelectorAll('.card h3')].find(h=>h.innerText.includes('Escritório Virtual'));return e?e.getBoundingClientRect().top+scrollY-90:0})()")
    await shot('carreira_ev',f'scrollTo(0,{y})')
    await shot('rede',go('rede'),wait=1400)
    yo=await pg.evaluate("document.getElementById('orgWrap').getBoundingClientRect().top+scrollY-90")
    await shot('rede_org',f'scrollTo(0,{yo})')
    await shot('metas',go('metas'))
    json.dump(meta,open('/home/claude/ad/meta.json','w'),indent=1); print('erros',errs); await b.close()
asyncio.run(main())
