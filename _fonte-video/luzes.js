function luzes(cam,tgt){const az=Math.atan2(cam.x-tgt.x,cam.z-tgt.z);
  const pos=(l,a,el,d)=>{l.position.set(tgt.x+Math.sin(a)*Math.cos(el)*d,tgt.y+Math.sin(el)*d,tgt.z+Math.cos(a)*Math.cos(el)*d);l.target.position.copy(tgt);l.target.updateMatrixWorld();};
  pos(keyLight,az-.5,.82,1300);pos(rimLight,az+2.5,.45,1300);pos(lowLight,az+.9,.12,1300);}
