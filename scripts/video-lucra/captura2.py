"""Telas para o comercial do Lucra (foco em rede e prospecção)."""
import asyncio, json
from playwright.async_api import async_playwright
OUT='/home/claude/ad2/cap/'; DEMO='file:///home/claude/nexo/atlantica-app/demo/index.html'
GO="""([r,extra])=>{const pick=(k,f)=>{const l=Object.values(S.data[k]).filter(f||(()=>true));return l[0]&&l[0].id};
 const ids={empresa:pick('empresas',e=>e.celular&&e.atividade)};
 closeSheet&&closeSheet();if(typeof fecharSacola==='function'&&S.sacolaAberta)fecharSacola();
 S.stack=[];go(r,ids[r]?{id:ids[r],...(extra||{})}:(extra||{}));window.scrollTo(0,0)}"""
BB="""(q)=>{let els=[...document.querySelectorAll(q.s)];if(q.t)els=els.filter(e=>(e.innerText||'').includes(q.t));const e=els[q.i||0];if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}"""
NEUTRO="""()=>{const MSG='Olá! Tudo bem? Sou a Maria, consultora aqui em Rondonópolis. Vi que vocês atendem muitas clientes e acho que a minha linha de cosméticos naturais combina com o seu público. Posso te mandar o catálogo?';
 const tr=t=>t.replace(/site oficial Atlântica Natural|site oficial Atlântica/g,'site da marca').replace(/Atlântica Natural/g,'Minha marca').replace(/Atlântica/g,'da marca');
 document.querySelectorAll('textarea').forEach(t=>{if(/Atlântica/.test(t.value))t.value=MSG});
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(/Atlântica/.test(n.nodeValue)){if(n.parentNode&&n.parentNode.tagName==='TEXTAREA')continue;n.nodeValue=n.nodeValue.length>80?MSG:tr(n.nodeValue)}}}"""
meta={}
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--lang=pt-BR'])
    ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,locale='pt-BR',is_mobile=True,has_touch=True)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.route('**/fonts.g*/**',lambda r:r.abort())
    await pg.goto(DEMO); await pg.wait_for_timeout(900)
    await pg.add_style_tag(content='*{caret-color:transparent!important}#toast,.toast,.demo-strip{display:none!important}')
    go=lambda r,extra=None: f"({GO})({json.dumps([r,extra])})"
    async def shot(name,js=None,wait=350,q=None):
      if js: await pg.evaluate(js)
      await pg.wait_for_timeout(wait); await pg.evaluate(NEUTRO)
      await pg.screenshot(path=OUT+name+'.jpg',type='jpeg',quality=92)
      bx={}
      for k,v in (q or {}).items():
        s,t,i=(list(v)+[None,0])[:3]; bx[k]=await pg.evaluate(BB,{'s':s,'t':t,'i':i or 0})
      meta[name]={'boxes':bx}; print(name,bx)
    async def serie(name,js_step,n,wait=40):
      fs=[]
      for k in range(n):
        await pg.evaluate(js_step,k/(n-1)); await pg.wait_for_timeout(wait)
        f=f'{OUT}{name}_{k:03d}.jpg'; await pg.screenshot(path=f,type='jpeg',quality=90); fs.append(f)
      meta[name]={'frames':fs}; print(name,n)
    # ---------- REDE
    await shot('rede_top',go('rede'),wait=1500,q={'pills':('.hero .row',None),'org':('#orgWrap',None)})
    yo=await pg.evaluate("document.getElementById('orgWrap').getBoundingClientRect().top+scrollY-120")
    await pg.evaluate(f'scrollTo(0,{yo})')
    # zoom maior para ler os nomes e passear pela rede
    await pg.evaluate("()=>{S.redeZoom=0.62;S.orgScroll=0;render()}"); await pg.wait_for_timeout(500)
    await pg.evaluate(f'scrollTo(0,{yo})'); await pg.evaluate(NEUTRO)
    await serie('rede_pan',"(a)=>{const w=document.getElementById('orgWrap');const e=a*a*(3-2*a);w.scrollLeft=(w.scrollWidth-w.clientWidth)*e}",48)
    meta['rede_pan']['boxes']={'org':await pg.evaluate(BB,{'s':'#orgWrap','t':None,'i':0}),'node':await pg.evaluate(BB,{'s':'.onode:not(.off):not(.root)','t':None,'i':0})}
    # pessoa conectada com meta
    pid=await pg.evaluate("(()=>{const l=(S.rede.rede||[]).filter(p=>p.meta_pct!=null&&p.ativa);l.sort((a,b)=>b.meta_pct-a.meta_pct);return l[0]&&l[0].user_id})()")
    await pg.evaluate("()=>{const w=document.getElementById('orgWrap');w.scrollLeft=(w.scrollWidth-w.clientWidth)/2}"); await pg.wait_for_timeout(200)
    nb=await pg.evaluate(f"(()=>{{const e=document.querySelector('.onode[data-id={json.dumps(pid)}]');if(!e)return null;e.scrollIntoView({{block:'center',inline:'center'}});const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}})()")
    await shot('rede_org',None,wait=300,q={'node':(f'.onode[data-id="{pid}"]',None)})
    await shot('rede_pessoa',f"redePessoa({json.dumps(pid)})",wait=600,q={'trilha':('.sheet .row.nowrap',None),'pills':('.sheet .pill',None),'meta':('.sheet .bar',None),'kv':('.sheet dl.kv',None)})
    await pg.evaluate('closeSheet()'); await pg.wait_for_timeout(250)
    yr=await pg.evaluate("(()=>{const h=[...document.querySelectorAll('.sec h3')].find(x=>x.innerText.includes('Resumo da equipe'));return h.getBoundingClientRect().top+scrollY-110})()")
    await shot('rede_resumo',f'scrollTo(0,{yr})',q={'media':('.grid4 .stat',None,0),'ativas':('.grid4 .stat',None,1),'usaram':('.grid4 .stat',None,2),'grads':('.card.flat',None)})
    # ---------- CARREIRA (pontos)
    await shot('carreira',go('carreira'),q={'hero':('.hero',None)})
    y=await pg.evaluate("(()=>{const e=[...document.querySelectorAll('.card h3')].find(h=>h.innerText.includes('Escritório Virtual'));return e?e.getBoundingClientRect().top+scrollY-90:0})()")
    await shot('carreira_ev',f'scrollTo(0,{y})',q={'vq':('.stat',None,3),'vp':('.stat',None,0)})
    # ---------- PROSPECÇÃO
    await shot('busca0',go('busca'),q={'chips':('.scrollx, .chips',None)})
    await pg.click('[data-v="p:barbearias"]'); await pg.wait_for_timeout(250)
    await shot('busca1',None,q={'barb':('[data-v="p:barbearias"]',None),'go':('#buscaForm button[type=submit]',None),'cidade':('#bCid',None)})
    await pg.click('#buscaForm button[type=submit]'); await pg.wait_for_timeout(1500)
    yl=await pg.evaluate("document.querySelector('.list').getBoundingClientRect().top+scrollY-150")
    await pg.evaluate(f'scrollTo(0,{yl})')
    y2=await pg.evaluate("document.querySelector('.list').getBoundingClientRect().bottom+scrollY-844")
    await serie('busca_res',f"(a)=>scrollTo(0,{yl}+({max(0,1)}*a*a*(3-2*a))*{max(0,1)}*({y2}-{yl})*0.8)",36)
    await shot('busca_res0',f'scrollTo(0,{yl})',q={'item':('.list .item',None,0),'zap':('.list .item a',None,0)})
    await pg.evaluate("()=>{S.stack=[];go('busca')}"); await pg.wait_for_timeout(250)
    await pg.click('[data-v="p:consultoras"]'); await pg.wait_for_timeout(250)
    await pg.click('#buscaForm button[type=submit]'); await pg.wait_for_timeout(1500)
    yl=await pg.evaluate("document.querySelector('.list').getBoundingClientRect().top+scrollY-170")
    await shot('busca_cons',f'scrollTo(0,{yl})',q={'item':('.list .item',None,0),'item2':('.list .item',None,1)})
    # ---------- VENDAS / COBRANÇA
    await pg.evaluate(go('empresa')); await pg.wait_for_timeout(400)
    await pg.evaluate("()=>{const a=[...document.querySelectorAll('a[href^=\"https://wa.me/\"]')].find(x=>/text=/.test(x.getAttribute('href')));if(a)previewWa(a)}")
    await shot('conferir',None,wait=500,q={'msg':('#f_waMsg',None),'go':('#waPrevGo',None)})
    await pg.evaluate('closeSheet()')
    await shot('clientes',go('clientes'),q={'banner':('.vbanner',None),'venc':('.item.venc',None)})
    await shot('inicio',go('inicio'),q={'hero':('.hero',None)})
    json.dump(meta,open('/home/claude/ad2/meta.json','w'),indent=1); print('erros',errs); await b.close()
asyncio.run(main())
