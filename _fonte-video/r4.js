/* ===== p4: pós-processamento próprio (profundidade de campo, bloom, ACES, grão) ===== */
const post={};
if(GL_OK){
  const tri=new THREE.BufferGeometry();tri.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
  const camQ=new THREE.Camera();const cenaQ=new THREE.Scene();const quad=new THREE.Mesh(tri);quad.frustumCulled=false;cenaQ.add(quad);
  const VS=`varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
  const mat=(fs,u)=>new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:fs,uniforms:u,depthTest:false,depthWrite:false});
  const rt=(w,h,o={})=>new THREE.WebGLRenderTarget(Math.max(1,w),Math.max(1,h),Object.assign({type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false},o));
  let W=1,Hh=1,rtS,rtD,rtF,B=[],U=[];
  const depthMat=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});

  const mDof=mat(`#include <packing>
    varying vec2 vUv;uniform sampler2D tCol,tDep;uniform float uNear,uFar,uFoco,uAp,uMaxR;uniform vec2 uRes;
    float zAt(vec2 uv){return -perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(tDep,uv)),uNear,uFar);}
    float coc(float z){return clamp(uAp*abs(z-uFoco)/z,0.,1.);}
    void main(){float z0=zAt(vUv),c0=coc(z0);vec3 acc=texture2D(tCol,vUv).rgb;float ws=1.;
      for(int i=0;i<30;i++){float fi=float(i);float r=sqrt((fi+.5)/30.);float a=fi*2.39996;vec2 o=vec2(cos(a),sin(a))*r*uMaxR/uRes;
        vec2 uv=vUv+o;float zs=zAt(uv);float cs=coc(zs);float cv=zs>z0?min(cs,c0):cs;float w=clamp((cv-r)*14.+1.,0.,1.);
        vec3 s=texture2D(tCol,uv).rgb;float l=dot(s,vec3(.3,.59,.11));w*=1.+smoothstep(1.,4.,l)*2.;acc+=s*w;ws+=w;}
      gl_FragColor=vec4(acc/ws,c0);}`,
    {tCol:{value:null},tDep:{value:null},uNear:{value:4},uFar:{value:6000},uFoco:{value:900},uAp:{value:.5},uMaxR:{value:6},uRes:{value:new THREE.Vector2()}});
  const mBright=mat(`varying vec2 vUv;uniform sampler2D t;uniform vec2 uPx;uniform float uThr,uKnee;
    vec3 f(vec3 c){float b=max(max(c.r,c.g),c.b);float s=clamp(b-uThr+uKnee,0.,2.*uKnee);s=s*s/(4.*uKnee+1e-4);return c*max(s,b-uThr)/max(b,1e-4);}
    void main(){vec3 c=f(texture2D(t,vUv+uPx*vec2(-1,-1)).rgb)+f(texture2D(t,vUv+uPx*vec2(1,-1)).rgb)+f(texture2D(t,vUv+uPx*vec2(-1,1)).rgb)+f(texture2D(t,vUv+uPx*vec2(1,1)).rgb);
      gl_FragColor=vec4(min(c*.25,vec3(40.)),1.);}`,{t:{value:null},uPx:{value:new THREE.Vector2()},uThr:{value:2.2},uKnee:{value:.7}});
  const mDown=mat(`varying vec2 vUv;uniform sampler2D t;uniform vec2 uPx;
    void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=texture2D(t,vUv+uPx*vec2(-1,-1)).rgb+texture2D(t,vUv+uPx*vec2(1,-1)).rgb+texture2D(t,vUv+uPx*vec2(-1,1)).rgb+texture2D(t,vUv+uPx*vec2(1,1)).rgb;gl_FragColor=vec4(c/8.,1.);}`,
    {t:{value:null},uPx:{value:new THREE.Vector2()}});
  const mUp=mat(`varying vec2 vUv;uniform sampler2D t,tAdd;uniform vec2 uPx;
    void main(){vec3 c=texture2D(t,vUv+uPx*vec2(-2,0)).rgb+texture2D(t,vUv+uPx*vec2(2,0)).rgb+texture2D(t,vUv+uPx*vec2(0,-2)).rgb+texture2D(t,vUv+uPx*vec2(0,2)).rgb;
      c+=(texture2D(t,vUv+uPx*vec2(-1,-1)).rgb+texture2D(t,vUv+uPx*vec2(1,-1)).rgb+texture2D(t,vUv+uPx*vec2(-1,1)).rgb+texture2D(t,vUv+uPx*vec2(1,1)).rgb)*2.;
      gl_FragColor=vec4(c/12.+texture2D(tAdd,vUv).rgb,1.);}`,{t:{value:null},tAdd:{value:null},uPx:{value:new THREE.Vector2()}});
  const mFinal=mat(`varying vec2 vUv;uniform sampler2D tS,tF,tB;uniform vec2 uRes;uniform float uMaxR,uExp,uT,uBloom,uCA,uFade,uLift;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec2 d=vUv-.5;float r2=dot(d,d);vec2 o=d*r2*uCA;
      vec3 s=vec3(texture2D(tS,vUv-o).r,texture2D(tS,vUv).g,texture2D(tS,vUv+o).b);
      vec4 f=texture2D(tF,vUv);vec3 c=mix(s,f.rgb,smoothstep(.8,2.6,f.a*uMaxR));
      c+=texture2D(tB,vUv).rgb*uBloom;c*=uExp;c=aces(c);c=pow(c,vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.22);
      float l=dot(c,vec3(.299,.587,.114));c+=vec3(.022,.008,-.012)*smoothstep(.45,1.,l);c+=vec3(uLift*.55,uLift*.12,uLift*.14)*(1.-smoothstep(0.,.25,l));
      vec2 q=d*vec2(uRes.x/uRes.y,1.);c*=mix(1.,smoothstep(1.2,.3,length(q)),.72);
      c+=(h(vUv*uRes+fract(uT)*91.)-.5)*.03;c=clamp(c,0.,1.);c=1.-(1.-c)*(1.-vec3(.1216,.0353,.0431));gl_FragColor=vec4(c,1.);}`,
    {tS:{value:null},tF:{value:null},tB:{value:null},uRes:{value:new THREE.Vector2()},uMaxR:{value:12},uExp:{value:1.5},uT:{value:0},uBloom:{value:.16},uCA:{value:.012},uFade:{value:0},uLift:{value:0}});
  post.final=mFinal;post.dof=mDof;post.bright=mBright;

  const pass=(m,target)=>{quad.material=m;renderer.setRenderTarget(target);renderer.render(cenaQ,camQ);};
  post.resize=(w,h)=>{W=Math.round(w);Hh=Math.round(h);[rtS,rtD,rtF,...B,...U].forEach(r=>r&&r.dispose());
    rtS=rt(W,Hh,{depthBuffer:true,samples:4});
    rtD=new THREE.WebGLRenderTarget(W>>1,Hh>>1,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:true});
    rtF=rt(W>>1,Hh>>1);B=[1,2,3,4].map(k=>rt(W>>k,Hh>>k));U=[1,2,3].map(k=>rt(W>>k,Hh>>k));
    mDof.uniforms.uRes.value.set(W>>1,Hh>>1);mFinal.uniforms.uRes.value.set(W,Hh);window.__refl.rt.setSize(W>>1,Hh>>1);};
  const mirCam=new THREE.PerspectiveCamera();const vd=new THREE.Vector3();
  post.render=(st)=>{
    // cena
    renderer.shadowMap.needsUpdate=true;
    // reflexo no piso: câmera espelhada
    const FY=window.__FY;mirCam.copy(camera);mirCam.position.set(camera.position.x,2*FY-camera.position.y,camera.position.z);
    camera.getWorldDirection(vd);const tg=camera.position.clone().addScaledVector(vd,100);tg.y=2*FY-tg.y;mirCam.up.set(0,-1,0);mirCam.lookAt(tg);
    mirCam.clearViewOffset();mirCam.fov=Math.min(100,camera.fov*2.4);mirCam.updateMatrixWorld();mirCam.updateProjectionMatrix();
    window.__refl.texM.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(mirCam.projectionMatrix).multiply(mirCam.matrixWorldInverse);
    const vis=[floor,pathLine,poeira,...stepDots].map(o=>[o,o.visible]);vis.forEach(([o])=>o.visible=false);
    renderer.setRenderTarget(window.__refl.rt);renderer.render(scene,mirCam);vis.forEach(([o,v])=>o.visible=v);
    renderer.setRenderTarget(rtS);renderer.render(scene,camera);
    // profundidade (sem poeira)
    const pv=poeira&&poeira.visible;if(poeira)poeira.visible=false;const bg=scene.background,fg=scene.fog;scene.background=null;scene.fog=null;
    scene.overrideMaterial=depthMat;renderer.setClearColor(0xffffff,1);renderer.setRenderTarget(rtD);renderer.clear();renderer.render(scene,camera);
    scene.overrideMaterial=null;scene.background=bg;scene.fog=fg;if(poeira)poeira.visible=pv;
    // profundidade de campo em meia resolução
    const mr=Math.max(1,.012*Hh*st.apMul);
    mDof.uniforms.tCol.value=rtS.texture;mDof.uniforms.tDep.value=rtD.texture;mDof.uniforms.uFoco.value=st.foco;mDof.uniforms.uAp.value=st.ap;mDof.uniforms.uMaxR.value=mr*.5;
    mDof.uniforms.uNear.value=camera.near;mDof.uniforms.uFar.value=camera.far;pass(mDof,rtF);
    // bloom
    mBright.uniforms.t.value=rtS.texture;mBright.uniforms.uPx.value.set(1/W,1/Hh);pass(mBright,B[0]);
    for(let i=1;i<4;i++){mDown.uniforms.t.value=B[i-1].texture;mDown.uniforms.uPx.value.set(1/B[i-1].width,1/B[i-1].height);pass(mDown,B[i]);}
    let src=B[3];for(let i=2;i>=0;i--){mUp.uniforms.t.value=src.texture;mUp.uniforms.tAdd.value=B[i].texture;mUp.uniforms.uPx.value.set(1/src.width,1/src.height);pass(mUp,U[i]);src=U[i];}
    // final
    mFinal.uniforms.tS.value=rtS.texture;mFinal.uniforms.tF.value=rtF.texture;mFinal.uniforms.tB.value=U[0].texture;mFinal.uniforms.uMaxR.value=mr;
    mFinal.uniforms.uExp.value=st.exp;mFinal.uniforms.uT.value=st.t;mFinal.uniforms.uBloom.value=st.bloom;mFinal.uniforms.uFade.value=st.fade;
    renderer.setClearColor(0x000000,1);pass(mFinal,null);
  };
}
