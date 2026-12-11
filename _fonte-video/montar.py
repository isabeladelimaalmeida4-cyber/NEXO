js='\n'.join(open(f).read() for f in ['r2.js','r3.js','r4.js','luzes.js','rdrv.js'])
vids=''.join(f'<video id="v-{n}" muted playsinline preload="auto" src="assets/projetos/{f}.webm"></video>' for n,f in [('orbita','orbita'),('torno','torno'),('parcelas','parcelas'),('celular','torno-celular')])
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>html,body{{margin:0;background:#1F090B;overflow:hidden}}canvas{{display:block}}video{{position:fixed;left:-9999px;width:2px;height:2px}}</style></head>
<body><canvas id="gl"></canvas>{vids}
<script src="lib/three/package/build/three.min.js"></script>
<script>window.addEventListener('load',()=>{{const vs=[...document.querySelectorAll('video')];Promise.all(vs.map(v=>v.readyState>=2?1:new Promise(r=>{{v.addEventListener('loadeddata',r,{{once:true}});setTimeout(r,8000);}}))).then(()=>{{(()=>{{\n{js}\n}})();}});}});</script></body></html>'''
open('/tmp/site/render.html','w').write(html)
