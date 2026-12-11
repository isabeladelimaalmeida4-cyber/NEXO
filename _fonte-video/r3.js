/* ===== p3: telas com os projetos, painéis dos serviços e poeira ===== */
const telas=[],paineis=[];let servGroup,poeira,carregados=0,aCarregar=0;
const marcaCarregou=()=>{carregados++;};

function retArredondado(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;
  s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
function planoUV(w,h,r){const g=new THREE.ShapeGeometry(retArredondado(w,h,r),12);const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);uv.needsUpdate=true;return g;}

window.__vt=[];function videoTex(id){const v=document.getElementById(id);const t=new THREE.VideoTexture(v);window.__vt.push({t,v});t.encoding=THREE.sRGBEncoding;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;return {t,v};}
function imgTex(src){aCarregar++;const t=new THREE.TextureLoader().load(src,()=>marcaCarregou(),undefined,()=>marcaCarregou());t.encoding=THREE.sRGBEncoding;t.anisotropy=4;return t;}

function moldura(w,h,mapa,brilho=1.25){
  const g=new THREE.Group();
  const bez=new THREE.Mesh(new THREE.ExtrudeGeometry(retArredondado(w+14,h+14,12),{depth:6,bevelEnabled:true,bevelThickness:1.6,bevelSize:1.6,bevelSegments:3,curveSegments:10}),
    new THREE.MeshPhysicalMaterial({color:new THREE.Color(0x140507).convertSRGBToLinear(),roughness:.32,metalness:.5,clearcoat:.8,clearcoatRoughness:.2,envMapIntensity:.8}));
  bez.position.z=-6;bez.castShadow=true;g.add(bez);
  const tela=new THREE.Mesh(planoUV(w,h,7),new THREE.MeshBasicMaterial({map:mapa,color:new THREE.Color(brilho,brilho,brilho)}));
  tela.position.z=1.8;tela.userData.tela=true;g.add(tela);
  // fio champagne na borda
  const borda=new THREE.Mesh(new THREE.ShapeGeometry((()=>{const s=retArredondado(w+16,h+16,13);s.holes.push(retArredondado(w+13,h+13,12));return s;})(),10),
    new THREE.MeshBasicMaterial({color:new THREE.Color(C.ch).convertSRGBToLinear().multiplyScalar(1.6)}));
  borda.position.z=1.9;g.add(borda);
  g.userData.tela=tela;return g;
}

if(GL_OK){
  /* corredor de projetos atrás do N */
  const defs=[{id:'v-orbita',pos:[260,0,-900],ry:-.45},{id:'v-torno',pos:[-260,10,-1300],ry:.45},{id:'v-parcelas',pos:[260,0,-1700],ry:-.45}];
  defs.forEach((d,i)=>{const {t,v}=videoTex(d.id);const W=270,Hh=169;const m=moldura(W,Hh,t,.88);m.position.set(...d.pos);m.rotation.y=d.ry;
    m.userData.base=new THREE.Vector3(...d.pos);m.userData.v=v;m.userData.fase=i*1.7;scene.add(m);telas.push(m);});

  /* serviços: quatro painéis girando em volta de um ponto de ouro, no fim do corredor */
  servGroup=new THREE.Group();servGroup.position.set(0,-20,-2500);scene.add(servGroup);
  const nucleo=new THREE.Mesh(new THREE.SphereGeometry(34,64,48),window.__mats.ouroPolido);nucleo.castShadow=true;servGroup.add(nucleo);
  const halo=new THREE.Mesh(new THREE.TorusGeometry(70,1.2,12,180),new THREE.MeshBasicMaterial({color:new THREE.Color(C.ch).convertSRGBToLinear().multiplyScalar(2.4)}));
  halo.rotation.x=Math.PI/2;servGroup.add(halo);servGroup.userData.halo=halo;
  const cel=videoTex('v-celular');
  const sdefs=[{map:imgTex('assets/exemplos/sis-agenda.webp'),w:190,h:119},{map:imgTex('assets/exemplos/auto-dados.webp'),w:190,h:119},
    {map:imgTex('assets/exemplos/agente.webp'),w:190,h:119},{map:cel.t,w:80,h:173,v:cel.v}];
  const anel=new THREE.Group();servGroup.add(anel);servGroup.userData.anel=anel;
  sdefs.forEach((d,i)=>{const a=i/sdefs.length*Math.PI*2+.4;const m=moldura(d.w,d.h,d.map,.85);
    const piv=new THREE.Group();piv.rotation.y=a;anel.add(piv);m.position.set(0,(i%2?26:-8),190);piv.add(m);
    m.userData.v=d.v;m.userData.fase=i*.9;paineis.push(m);});

  /* poeira: poucas partículas, fracas, com bokeh falso pelo tamanho */
  const NP=toque?80:130,pos=new Float32Array(NP*3),sz=new Float32Array(NP);
  for(let i=0;i<NP;i++){pos[i*3]=(Math.random()-.5)*1100;pos[i*3+1]=window.__FY+Math.random()*560;pos[i*3+2]=500-Math.random()*3000;sz[i]=.5+Math.random();}
  const gp=new THREE.BufferGeometry();gp.setAttribute('position',new THREE.BufferAttribute(pos,3));gp.setAttribute('s',new THREE.BufferAttribute(sz,1));
  poeira=new THREE.Points(gp,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{uT:{value:0},uPx:{value:1},uFoco:{value:900}},
    vertexShader:`attribute float s;uniform float uT,uPx,uFoco;varying float vA;
      void main(){vec3 p=position;p.y+=sin(uT+position.x*.01)*8.;p.x+=cos(uT+position.z*.01)*6.;
        vec4 mv=modelViewMatrix*vec4(p,1.);float d=-mv.z;float coc=clamp(abs(d-uFoco)/d*1.6,0.,1.);
        gl_PointSize=(2.+coc*22.)*s*uPx*(600./max(d,60.));vA=.22*(1.-coc*.75)/(1.+coc*3.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`varying float vA;void main(){float r=length(gl_PointCoord-.5);float a=smoothstep(.5,.3,r)*vA;gl_FragColor=vec4(vec3(1.,.86,.66)*a*2.2,a);}`}));
  poeira.frustumCulled=false;scene.add(poeira);
}
