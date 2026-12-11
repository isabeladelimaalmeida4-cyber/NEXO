/* ===== roteiro do vídeo em loop: câmera numa curva fechada ===== */
const MODO=window.__MODO||'d';
const LOOP=window.__LOOP||18;
const S1=[260,0,-900],S2=[-260,10,-1300],S3=[260,0,-1700],SV=[0,-20,-2500];
const KD=[
 {pos:[-110,-40,860],  tgt:[0,0,0],        f:[0,0,0],       ap:.3, sh:[-.17,0]},
 {pos:[-270,-80,700],  tgt:[0,-10,0],      f:[0,0,0],       ap:.4, sh:[-.16,0]},
 {pos:[170,-150,540],  tgt:[-30,-40,0],    f:[0,0,0],       ap:.55,sh:[-.12,0]},
 {pos:[-30,-70,230],   tgt:[-50,-55,-400], f:[-50,-55,-300],ap:.5, sh:[-.05,0],m:0},
 {pos:[-50,-55,-80],   tgt:[0,-30,-700],   f:S1,            ap:.4, sh:[-.05,0],m:0},
 {pos:[-18,0,-324],    tgt:S1,             f:S1,            ap:.38,sh:[-.17,0]},
 {pos:[18,10,-724],    tgt:S2,             f:S2,            ap:.38,sh:[-.1,0]},
 {pos:[-18,0,-1124],   tgt:S3,             f:S3,            ap:.38,sh:[-.17,0]},
 {pos:[40,170,-1560],  tgt:SV,             f:SV,            ap:.42,sh:[-.17,0]},
 {pos:[300,220,-1700], tgt:SV,             f:SV,            ap:.42,sh:[-.15,0]},
 {pos:[760,760,640],   tgt:[0,-190,-1150], f:[0,-150,-500], ap:.16,sh:[-.1,0]},
 {pos:[300,160,1300],  tgt:[0,0,0],        f:[0,0,0],       ap:.3, sh:[-.15,0]}
];
const K=KD.map(k=>MODO==='m'?Object.assign({},k,{pos:k.m===0?k.pos:k.pos.map((v,i)=>k.tgt[i]+(v-k.tgt[i])*1.5),sh:[0,.2]}):k);
// Catmull-Rom periódico (curva fechada, velocidade contínua na emenda)
function cr(p0,p1,p2,p3,t){const t2=t*t,t3=t2*t;return .5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3);}
function ev(t,get,dim){const n=K.length,x=t*n,i=Math.floor(x)%n;let u=x-Math.floor(x);u=u*u*(3-2*u)*.35+u*.65;
  const a=get(K[(i-1+n)%n]),b=get(K[i]),c=get(K[(i+1)%n]),d=get(K[(i+2)%n]);const out=[];for(let k=0;k<dim;k++)out.push(cr(a[k],b[k],c[k],d[k],u));return out;}

function tamanho(w,h){renderer.setSize(w,h,false);canvas.style.width=w+'px';canvas.style.height=h+'px';camera.aspect=w/h;camera.updateProjectionMatrix();post.resize(w,h);if(poeira)poeira.material.uniforms.uPx.value=1;}
tamanho(innerWidth,innerHeight);
const TAU=Math.PI*2;
window.renderAt=async function(i,NQ){
  const t=i/NQ,w=innerWidth,h=innerHeight;
  // vídeos das telas no instante certo
  await Promise.all(window.__vt.map(({t:tx,v})=>new Promise(res=>{const dur=v.duration||6;const alvo=((t*LOOP)%dur);
    if(Math.abs(v.currentTime-alvo)<1e-3){tx.needsUpdate=true;return res();}
    const ok=()=>{v.removeEventListener('seeked',ok);tx.needsUpdate=true;res();};v.addEventListener('seeked',ok);v.currentTime=alvo;setTimeout(ok,4000);})));
  const cp=ev(t,k=>k.pos,3),ct=ev(t,k=>k.tgt,3),cf=ev(t,k=>k.f,3),ap=ev(t,k=>[k.ap],1)[0],sh=ev(t,k=>k.sh,2);
  camera.position.set(...cp);camera.lookAt(new THREE.Vector3(...ct));camera.setViewOffset(w,h,sh[0]*w,sh[1]*h,w,h);
  luzes(camera.position,new THREE.Vector3(...ct));
  N.position.y=Math.sin(TAU*t*2)*5;N.rotation.y=Math.sin(TAU*t)*.09;
  telas.forEach(m=>{m.position.y=m.userData.base.y+Math.sin(TAU*t*3+m.userData.fase)*4;});
  servGroup.userData.anel.rotation.y=TAU*t;servGroup.userData.halo.rotation.z=TAU*t*2;servGroup.userData.halo.scale.setScalar(1+Math.sin(TAU*t*4)*.04);
  paineis.forEach(m=>{const wp=new THREE.Vector3();m.getWorldPosition(wp);m.lookAt(camera.position.x,wp.y,camera.position.z);});
  pathLine.geometry.setDrawRange(0,pathLine.geometry.index.count);
  stepDots.forEach((d,j)=>d.scale.setScalar(1+Math.sin(TAU*t*3+j)*.12));
  const foco=camera.position.distanceTo(new THREE.Vector3(...cf));
  if(poeira){poeira.material.uniforms.uT.value=TAU*t;poeira.material.uniforms.uFoco.value=foco;}
  keyLight.intensity=2.4;rimLight.intensity=2.4;
  post.render({foco,ap,apMul:1,exp:1.3,t:i*.137,bloom:.1,fade:1});
  return true;
};
window.__pronto=true;
