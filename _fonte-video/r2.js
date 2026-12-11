/* ===== p2: renderer, estúdio, materiais e o N ===== */
const H=document.documentElement;
const calmo=H.classList.contains('calmo');
const toque=matchMedia('(hover:none),(pointer:coarse)').matches;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const inOut=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const hermite=(p0,p1,m0,m1,t)=>{const t2=t*t,t3=t2*t;return(2*t3-3*t2+1)*p0+(t3-2*t2+t)*m0+(-2*t3+3*t2)*p1+(t3-t2)*m1;};

let GL_OK=false,renderer=null;
const canvas=document.getElementById('gl');
try{
  const ctx=canvas.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(ctx&&window.THREE){renderer=new THREE.WebGLRenderer({canvas,context:ctx,antialias:false});GL_OK=true;}
}catch(e){GL_OK=false;}
if(!GL_OK){H.classList.add('no-gl');}

const C={vp:0x1F090B,vn:0x2B1014,vm:0x3A181D,ch:0xC6A16A,mf:0xF4EEE8};
let scene,camera,N,nGroup,floor,pathLine,pathPts,stepDots=[],keyLight,rimLight,lowLight,hemi;
let DPR=Math.min(window.__PR||devicePixelRatio||1,toque?1.25:1.5);

if(GL_OK){
  THREE.ColorManagement.legacyMode=false;
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.outputEncoding=THREE.LinearEncoding;

  scene=new THREE.Scene();
  scene.background=new THREE.Color(C.vp).convertSRGBToLinear();
  scene.fog=new THREE.FogExp2(new THREE.Color(0x1a0709).convertSRGBToLinear(),.00036);
  camera=new THREE.PerspectiveCamera(30,innerWidth/innerHeight,4,6000);

  /* estúdio: painéis emissivos viram o mapa de ambiente */
  (function(){
    const s=new THREE.Scene();s.background=new THREE.Color(0x0b0304);
    const painel=(w,h,cor,int,pos,look)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(cor).multiplyScalar(int),side:THREE.DoubleSide}));m.position.set(...pos);m.lookAt(...look);s.add(m);};
    painel(900,500,0xfff1e0,3.2,[0,700,0],[0,0,0]);           // softbox em cima
    painel(160,900,0xffcf9a,2.4,[-650,120,180],[0,0,0]);      // tira quente
    painel(160,900,0xd9d4ff,1.1,[650,80,-120],[0,0,0]);       // tira fria
    painel(700,260,0xffb070,1.8,[0,180,-700],[0,0,0]);        // contraluz quente
    painel(800,220,0x5a2028,1.0,[0,-420,300],[0,0,0]);        // rebatedor vinho
    const pm=new THREE.PMREMGenerator(renderer);
    scene.environment=pm.fromScene(s,.015,.1,1400).texture;pm.dispose();
  })();

  /* luzes que seguem o plano da câmera */
  hemi=new THREE.HemisphereLight(0xffe9d6,0x2b0b10,.18);scene.add(hemi);
  keyLight=new THREE.DirectionalLight(0xfff0de,2.6);keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(toque?1024:2048,toque?1024:2048);
  const sc=keyLight.shadow.camera;sc.left=-420;sc.right=420;sc.top=420;sc.bottom=-420;sc.near=10;sc.far=2600;
  keyLight.shadow.bias=-.0004;keyLight.shadow.normalBias=1.2;keyLight.shadow.radius=6;
  scene.add(keyLight,keyLight.target);
  rimLight=new THREE.DirectionalLight(0xffc98f,2.2);scene.add(rimLight,rimLight.target);
  lowLight=new THREE.DirectionalLight(0xc9b8ff,.5);scene.add(lowLight,lowLight.target);

  /* materiais */
  const ruido=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');const d=x.createImageData(w,h);for(let i=0;i<d.data.length;i+=4){const v=f(i/4%w,Math.floor(i/4/w));d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255;}x.putImageData(d,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;};
  // escovado: listras finas ao longo da barra
  const escovado=ruido(512,64,(x,y)=>110+Math.sin(y*1.7+Math.sin(x*.05)*2)*14+(Math.random()*36-18));escovado.repeat.set(1,3);
  const marfim=new THREE.MeshPhysicalMaterial({color:new THREE.Color(0xEDE3D6).convertSRGBToLinear().multiplyScalar(.62),roughness:.42,metalness:0,clearcoat:.55,clearcoatRoughness:.18,sheen:.5,sheenRoughness:.5,sheenColor:new THREE.Color(0xffdcb8),envMapIntensity:.7});
  const ouro=new THREE.MeshPhysicalMaterial({color:new THREE.Color(C.ch).convertSRGBToLinear(),metalness:1,roughness:.34,roughnessMap:escovado,clearcoat:.3,clearcoatRoughness:.2,envMapIntensity:.85});
  const ouroPolido=new THREE.MeshPhysicalMaterial({color:new THREE.Color(0xd2ae75).convertSRGBToLinear(),metalness:1,roughness:.16,clearcoat:1,clearcoatRoughness:.06,envMapIntensity:.9});
  window.__mats={marfim,ouro,ouroPolido};

  /* o N: duas colunas de marfim, a diagonal e os dois pontos em ouro */
  nGroup=new THREE.Group();scene.add(nGroup);
  N=new THREE.Group();nGroup.add(N);
  const R=10,ALT=240;
  const barra=(a,b,mat,rr=R)=>{const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),len=va.distanceTo(vb);
    const g=new THREE.CapsuleGeometry(rr,len,12,48);const m=new THREE.Mesh(g,mat);m.position.copy(va).add(vb).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),vb.clone().sub(va).normalize());m.castShadow=true;m.receiveShadow=true;N.add(m);return m;};
  barra([-100,-120,0],[-100,120,0],marfim);
  barra([100,-120,0],[100,120,0],marfim);
  const diag=barra([-100,120,0],[100,-120,0],ouro,8.5);
  const esfera=(p)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(27,96,64),ouroPolido);m.position.set(...p);m.castShadow=true;m.receiveShadow=true;N.add(m);return m;};
  const pA=esfera([-100,-120,0]),pB=esfera([100,120,0]);
  N.userData={diag,pA,pB};

  /* piso vinho brilhante, com sombra de contato */
  const FY=-230;
  const matPiso=new THREE.MeshPhysicalMaterial({color:new THREE.Color(0x120405).convertSRGBToLinear(),roughness:.8,metalness:0,specularIntensity:.12,clearcoat:.12,clearcoatRoughness:.6,envMapIntensity:.08});
  window.__refl={rt:new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:true}),texM:new THREE.Matrix4()};
  matPiso.onBeforeCompile=sh=>{sh.uniforms.tRefl={value:window.__refl.rt.texture};sh.uniforms.uTexM={value:window.__refl.texM};sh.uniforms.uK={value:window.__RK===undefined?.3:window.__RK};
    sh.vertexShader='uniform mat4 uTexM;varying vec4 vRP;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvRP=uTexM*modelMatrix*vec4(transformed,1.);');
    sh.fragmentShader='uniform sampler2D tRefl;uniform float uK;varying vec4 vRP;\n'+sh.fragmentShader.replace('#include <dithering_fragment>',
      'vec2 ru=vRP.xy/vRP.w;float lod=clamp(2.+vRP.w*.0016,2.,5.);vec3 rc=(texture2DLodEXT(tRefl,ru+vec2(.004,0.),lod).rgb+texture2DLodEXT(tRefl,ru-vec2(.004,0.),lod).rgb+texture2DLodEXT(tRefl,ru+vec2(0.,.006),lod).rgb+texture2DLodEXT(tRefl,ru-vec2(0.,.006),lod).rgb)*.25;'+
      'float fr=.12+.88*pow(1.-clamp(dot(normalize(-vViewPosition),normal),0.,1.),3.);gl_FragColor.rgb+=rc*uK*fr;\n#include <dithering_fragment>');};
  floor=new THREE.Mesh(new THREE.PlaneGeometry(9000,9000),matPiso);
  floor.rotation.x=-Math.PI/2;floor.position.y=FY;floor.receiveShadow=true;scene.add(floor);

  /* o caminho no piso: uma linha champagne que se desenha com a história */
  const curva=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,FY+1,300),new THREE.Vector3(-50,FY+1,40),new THREE.Vector3(-40,FY+1,-380),
    new THREE.Vector3(120,FY+1,-900),new THREE.Vector3(-120,FY+1,-1300),new THREE.Vector3(120,FY+1,-1700),new THREE.Vector3(0,FY+1,-2400)]);
  pathPts=curva;
  const tubo=new THREE.TubeGeometry(curva,600,1.6,8,false);
  pathLine=new THREE.Mesh(tubo,new THREE.MeshBasicMaterial({color:new THREE.Color(C.ch).convertSRGBToLinear().multiplyScalar(3.2),fog:true}));
  pathLine.geometry.setDrawRange(0,0);scene.add(pathLine);
  [.06,.38,.66,.97].forEach((t,i)=>{const d=new THREE.Mesh(new THREE.SphereGeometry(11,24,16),new THREE.MeshBasicMaterial({color:new THREE.Color(C.ch).convertSRGBToLinear().multiplyScalar(4)}));
    d.position.copy(curva.getPointAt(t));d.position.y=FY+6;d.scale.setScalar(.001);d.userData.t=t;scene.add(d);stepDots.push(d);});
  window.__FY=FY;
}
