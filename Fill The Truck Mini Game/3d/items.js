/* ============================================================
   ITEMS: every household good, built from code.
   Sizes are in feet, weights in pounds.
   cap    = pounds it can carry on top before it gives
   price  = [first damage, second damage]
   ============================================================ */
const TEX={}, MATS={};
const hexOf=c=>new THREE.Color(c);
function mat(color,o={}){
  const k=color+JSON.stringify(o);
  if(MATS[k])return MATS[k];
  const p={color:hexOf(color),roughness:o.r??.7,metalness:o.m??0,envMapIntensity:o.e??.8};
  if(o.t)p.map=TEX[o.t];
  return MATS[k]=new THREE.MeshStandardMaterial(p);
}
const oak=()=>mat('#f0b878',{t:'wood',r:.55}), walnut=()=>mat('#a8714f',{t:'wood',r:.45}), dark=()=>mat('#74483a',{t:'wood',r:.42});
const steel=()=>mat('#c9ced2',{t:'metal',r:.3,m:.75}), white=()=>mat('#f4f3ef',{r:.32}), black=()=>mat('#1f1e22',{r:.4}), brass=()=>mat('#d9a441',{r:.28,m:.85});
const chrome=()=>mat('#e6e8ea',{r:.16,m:.95}), cloth=c=>mat(c,{t:'fabric',r:.95,e:.4});

/* Rounded box with texture scaled to real size */
const geoCache={};
function rbGeo(w,h,d,r=.05){
  const key=[w,h,d,r].map(v=>v.toFixed(3)).join();
  if(geoCache[key])return geoCache[key];
  const s=5,hs=.5/s,g=new THREE.BoxGeometry(1,1,1,s,s,s).toNonIndexed(),p=g.attributes.position,nA=g.attributes.normal,uv=g.attributes.uv;
  r=Math.min(r,Math.min(w,h,d)/2-.001);
  const n=new THREE.Vector3(),f=new THREE.Vector3(),b=[w/2-r,h/2-r,d/2-r];
  for(let i=0;i<p.count;i++){
    const q=[p.getX(i),p.getY(i),p.getZ(i)];f.fromBufferAttribute(nA,i);
    n.set(...q.map(v=>v-Math.sign(v)*hs)).normalize();
    const o=[n.x,n.y,n.z].map((v,j)=>b[j]*Math.sign(q[j])+v*r);
    p.setXYZ(i,...o);nA.setXYZ(i,n.x,n.y,n.z);
    const [a,c]=Math.abs(f.x)>.5?[o[2],o[1]]:Math.abs(f.y)>.5?[o[0],o[2]]:[o[0],o[1]];
    uv.setXY(i,a/3+.5,c/3+.5);
  }
  return geoCache[key]=g;
}
function add(g,geo,m,x=0,y=0,z=0){const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;g.add(o);return o}
const B=(g,w,h,d,m,x,y,z,r)=>add(g,rbGeo(w,h,d,r),m,x,y,z);
const C=(g,a,b,h,m,x,y,z,n=20)=>add(g,new THREE.CylinderGeometry(a,b,h,n),m,x,y,z);
const Cz=(g,a,h,m,x,y,z,n=24)=>{const o=C(g,a,a,h,m,x,y,z,n);o.rotation.x=Math.PI/2;return o};
const Tz=(g,R,t,m,x,y,z)=>add(g,new THREE.TorusGeometry(R,t,10,32),m,x,y,z);
function rod(g,x1,y1,x2,y2,t,m,z=0){const o=C(g,t,t,Math.hypot(x2-x1,y2-y1),m,(x1+x2)/2,(y1+y2)/2,z,10);o.rotation.z=Math.atan2(y2-y1,x2-x1)-Math.PI/2;return o}
const keep=o=>{o.userData.keep=true;return o};
const sub=(g,x=0,y=0,z=0)=>{const s=keep(new THREE.Group());s.position.set(x,y,z);g.add(s);return s};

/* Join parts that share a material, so phones draw far fewer pieces */
function merge(g){
  const by=new Map();
  for(const o of [...g.children]){
    if(o.isGroup){merge(o);continue}
    if(o.userData.keep||Array.isArray(o.material))continue;
    o.updateMatrix();(by.get(o.material)||by.set(o.material,[]).get(o.material)).push(o);
  }
  for(const [m,list] of by){
    if(list.length<2)continue;
    const P=[],N=[],U=[];
    for(const o of list){
      const q=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(o.matrix);
      for(const [a,A] of [[q.attributes.position,P],[q.attributes.normal,N],[q.attributes.uv,U]])for(let i=0;i<a.array.length;i++)A.push(a.array[i]);
      g.remove(o);
    }
    const q=new THREE.BufferGeometry();
    q.setAttribute('position',new THREE.Float32BufferAttribute(P,3));q.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));q.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));
    add(g,q,m);
  }
  return g;
}

/* ---------- Cartons ---------- */
const NAMES={small:['BOOKS','MORE BOOKS','TOOLS','CANS'],medium:['KITCHEN','BATHROOM','MISC','CABLES ??','OFFICE'],large:['BEDDING','KIDS TOYS','XMAS','GARAGE','TOWELS'],ward:['CLOTHES'],dish:['FRAGILE!','GOOD CHINA']};
function cardFace(w,h,label,front){
  const S=96,c=document.createElement('canvas');c.width=w*S|0;c.height=h*S|0;
  const x=c.getContext('2d'),W=c.width,H=c.height;
  x.drawImage(TEX.cardboard.image,0,0,W,H);
  x.fillStyle='#c98f4f30';x.fillRect(0,0,W,H);
  x.strokeStyle='#7a4f2566';x.lineWidth=3;x.strokeRect(2,2,W-4,H-4);
  x.fillStyle='#e9d6a8d8';
  if(front==='top'){x.fillRect(0,H/2-13,W,26);x.fillStyle='#6b431c99';x.fillRect(0,H/2-1,W,2)}
  else{
    x.fillRect(W/2-14,0,28,Math.min(36,H*.22));
    x.fillStyle='#3a2415';
    const a=S*.13,ax=W-a*3.4,ay=H-a*2.9;
    for(const i of [0,1]){const q=ax+i*a*1.5;x.beginPath();x.moveTo(q,ay);x.lineTo(q+a*.6,ay+a*.8);x.lineTo(q-a*.6,ay+a*.8);x.fill();x.fillRect(q-a*.18,ay+a*.7,a*.36,a)}
    x.fillRect(ax-a*.8,ay+a*1.95,a*3.1,3);
    if(front){
      let s=S*.46;x.fillStyle=label.includes('FRAG')||label.includes('CHINA')?'#b3201c':'#2a2233';
      do x.font=`${s}px "Permanent Marker",cursive`;while(x.measureText(label).width>W*.84&&(s-=2)>8);
      x.textAlign='center';x.textBaseline='middle';x.save();x.translate(W/2,H*.5);x.rotate(-.05);x.fillText(label,0,0);x.restore();
    }
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
  return new THREE.MeshStandardMaterial({map:t,roughness:.9,envMapIntensity:.4});
}
const cardCache={};
function carton(type){return (g,w,h,d)=>{
  const L=NAMES[type],label=L[Math.random()*L.length|0],k=type+label;
  const f=cardCache[k]||(cardCache[k]=[cardFace(d,h,'',0),cardFace(w,d,'','top'),cardFace(w,h,label,1)]);
  const m=add(g,new THREE.BoxGeometry(w,h,d,12,10,6),[f[0],f[0],f[1],f[1],f[2],f[2]]);
  m.userData.keep=true;g.userData.card=m;
}}
/* Crumple a carton: squash it along one axis and fold the walls */
function crumple(g,w,h,stage,axis){
  const m=g.userData.card;
  if(!m.userData.own){m.geometry=m.geometry.clone();m.material=m.material.map(q=>{q=q.clone();q.flatShading=true;return q});m.userData.own=m.geometry.attributes.position.array.slice();m.userData.folds=Array.from({length:9},()=>{const a=Math.random()*6.28,b=Math.random()*3.14-1.57;return [Math.cos(a)*Math.cos(b),Math.sin(a)*Math.cos(b),Math.sin(b)*.7,.45+Math.random()*.5,Math.random()*3]})}
  const o=m.userData.own,p=m.geometry.attributes.position,F=m.userData.folds,amp=stage===1?.11:.15,kx=w/m.geometry.parameters.width,ky=h/m.geometry.parameters.height;
  for(let i=0;i<p.count;i++){
    const x=o[i*3],y=o[i*3+1],z=o[i*3+2];
    const n=(...k)=>k.reduce((v,q)=>{const f=F[q],u=(x*f[0]+y*f[1]+z*f[2])*f[3]+f[4];return v+Math.abs(((u%1)+1)%1-.5)*4-1},0)*.5;  // straight folds, like real cardboard
    const bulge=stage===1?1.03:1.1;
    p.setXYZ(i,x*kx*(axis?bulge:1)+n(0,1,2)*amp,y*ky*(axis?1:bulge)+n(3,4,5)*amp*(axis?.7:1),z*(stage===1?1.04:1.16)+n(6,7,8)*amp*1.5);
  }
  p.needsUpdate=true;m.geometry.computeVertexNormals();
  m.material.forEach(q=>q.color.set(stage===1?'#e8d8c4':'#cdb89e'));
}

/* ---------- Furniture builders ---------- */
function drawers(g,w,h,d,cols,rows,m,top){
  B(g,w-.08,h-.26,d-.1,m,0,.04,-.05,.04);B(g,w,.13,d,m,0,h/2-.065,0,.05);
  for(const s of [-1,1])B(g,.16,.24,.16,dark(),s*(w/2-.16),-h/2+.12,d/2-.2,.03);
  const iw=(w-.24)/cols,ih=(h-.5)/rows;
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){
    const x=-w/2+.12+iw*(c+.5),y=-h/2+.27+ih*(r+.5);
    B(g,iw-.07,ih-.07,.1,top||m,x,y,d/2-.07,.03);add(g,new THREE.SphereGeometry(.055,10,8),brass(),x,y,d/2+.02);
  }
}
function sofa(seats,col){return (g,w,h,d)=>{
  const m=cloth(col),p=cloth(new THREE.Color(col).offsetHSL(0,0,.06).getStyle()),a=.46,iw=w-a*2;
  B(g,w-.1,.75,d-.2,m,0,-h/2+.55,0,.12);B(g,w-.2,h-.3,.75,m,0,.12,-d/2+.45,.25);
  for(const s of [-1,1]){B(g,a,h*.56,d-.05,m,s*(w/2-a/2),-h/2+.18+h*.28,0,.2);B(g,.16,.2,.16,dark(),s*(w/2-.25),-h/2+.1,d/2-.3,.03)}
  for(let i=0;i<seats;i++){const x=-iw/2+iw/seats*(i+.5);B(g,iw/seats-.04,.42,d-.8,p,x,-h/2+1.12,.2,.16);const b=B(g,iw/seats-.06,h*.46,.5,p,x,h/2-h*.27,-d/2+1,.2);b.rotation.x=-.14}
}}
const KIND={
  fridge:{name:'Fridge',w:3,h:5.7,d:2.6,lb:260,cap:420,mat:'metal',price:[120,420],wt:1,build(g,w,h,d){
    B(g,w,h,d-.25,mat('#70767b',{r:.5,m:.4}),0,0,-.12,.06);
    for(const s of [-1,1]){B(g,w/2-.05,h*.6,.22,steel(),s*(w/4),h*.19,d/2-.12,.05);B(g,.08,h*.42,.1,chrome(),s*.14,h*.18,d/2+.08,.04)}
    B(g,w-.06,h*.35,.22,steel(),0,-h*.31,d/2-.12,.05);B(g,w*.7,.08,.1,chrome(),0,-h*.17,d/2+.08,.04);B(g,.42,.6,.03,black(),-.75,h*.24,d/2,.01)}},
  washer:{name:'Washer',w:2.4,h:3.2,d:2.4,lb:180,cap:420,mat:'metal',price:[90,300],wt:.8,build(g,w,h,d){
    B(g,w,h,d,white(),0,0,0,.1);B(g,w-.1,.5,.06,mat('#d9dadb',{r:.3}),0,h/2-.33,d/2,.02);B(g,.75,.24,.05,black(),.62,h/2-.33,d/2+.03,.02);Cz(g,.13,.12,chrome(),-.05,h/2-.33,d/2+.05);
    Tz(g,.78,.11,chrome(),0,-.28,d/2+.02);const k=add(g,new THREE.SphereGeometry(.74,24,16),mat('#2a3946',{r:.08,m:.5,e:1.4}),0,-.28,d/2-.02);k.scale.z=.3}},
  dryer:{name:'Dryer',w:2.4,h:3.2,d:2.4,lb:130,cap:420,mat:'metal',price:[90,260],wt:.7,build(g,w,h,d){
    B(g,w,h,d,white(),0,0,0,.1);B(g,w-.1,.5,.06,mat('#d9dadb',{r:.3}),0,h/2-.33,d/2,.02);Cz(g,.13,.12,chrome(),.7,h/2-.33,d/2+.05);Cz(g,.13,.12,chrome(),.3,h/2-.33,d/2+.05);
    B(g,1.75,1.6,.1,mat('#e3e4e4',{r:.35}),0,-.3,d/2+.02,.12);B(g,.1,.6,.1,chrome(),-.72,-.3,d/2+.1,.04)}},
  micro:{name:'Microwave',w:1.8,h:1.1,d:1.3,lb:35,cap:160,mat:'metal',price:[60,140],wt:.9,build(g,w,h,d){
    B(g,w,h,d,white(),0,0,0,.07);B(g,1.16,.8,.05,mat('#15171c',{r:.12,e:1.3}),-.24,0,d/2,.05);B(g,.06,.7,.1,chrome(),.4,0,d/2+.05,.02);B(g,.34,.16,.04,mat('#123f33',{r:.3}),.66,.3,d/2+.01,.02);
    for(let i=0;i<9;i++)B(g,.08,.08,.03,mat('#b9babd'),.55+(i%3)*.11,.08-(i/3|0)*.14,d/2+.01,.01)}},
  piano:{name:'Upright piano',w:4.8,h:4.1,d:2.1,lb:480,cap:420,mat:'wood',price:[350,1200],wt:.5,build(g,w,h,d){
    const m=dark();B(g,w-.1,h-.2,d-.9,m,0,0,-.4,.05);B(g,w,.14,d-.7,m,0,h/2-.07,-.35,.04);B(g,w,.16,d-.05,m,0,-.32,0,.04);
    for(const s of [-1,1]){B(g,.22,h-.2,d-.7,m,s*(w/2-.11),0,-.3,.05);B(g,.24,.5,.9,m,s*(w/2-.12),-.05,.5,.06);B(g,.2,1.65,.2,m,s*(w/2-.14),-h/2+.83,d/2-.15,.04)}
    B(g,w-.5,.1,.62,white(),0,-.19,.62,.01);for(let i=0;i<25;i++)if(![2,6].includes(i%7))B(g,.09,.08,.36,black(),-2.05+i*.17,-.11,.5,.01);
    B(g,w-.5,.12,.3,m,0,.15,.3,.03);B(g,w-.9,1,.05,walnut(),0,1.1,.24,.03);B(g,w-.9,1,.05,walnut(),0,-1.1,.24,.03);B(g,1.4,.5,.05,mat('#f5eedc'),0,.52,.36,.01);
    for(const x of [-.16,.16])B(g,.14,.07,.35,brass(),x,-h/2+.16,.4,.03)}},
  dresser:{name:'Dresser',w:5,h:2.7,d:1.6,lb:150,cap:420,mat:'wood',price:[95,340],wt:.9,build(g,w,h,d){drawers(g,w,h,d,3,3,walnut())}},
  chest:{name:'Chest of drawers',w:2.8,h:4.2,d:1.6,lb:115,cap:380,mat:'wood',price:[85,300],wt:.9,build(g,w,h,d){drawers(g,w,h,d,1,5,oak())}},
  night:{name:'Nightstand',w:1.9,h:2,d:1.5,lb:40,cap:260,mat:'wood',price:[45,130],wt:1.1,build(g,w,h,d){drawers(g,w,h,d,1,2,oak())}},
  clock:{name:"Grandpa's clock",w:1.7,h:5.6,d:1.2,lb:100,cap:220,mat:'wood',price:[220,900],wt:.5,build(g,w,h,d){
    const m=dark();B(g,1.25,2.9,d-.3,m,0,-.35,0,.05);B(g,w,.95,d,m,0,-h/2+.48,0,.06);B(g,w-.05,1.4,d-.1,m,0,1.75,0,.06);B(g,w,.16,d,m,0,2.5,0,.05);B(g,.9,.3,d-.3,m,0,h/2-.15,0,.12);
    Cz(g,.52,.06,mat('#f7efd9'),0,1.72,d/2-.03);Tz(g,.53,.05,brass(),0,1.72,d/2);rod(g,0,1.72,.02,2.08,.025,black(),d/2+.02);rod(g,0,1.72,.24,1.6,.025,black(),d/2+.02);
    B(g,.8,2.2,.05,mat('#2b1712',{r:.15,e:1.2}),0,-.35,d/2-.14,.02);rod(g,0,.6,0,-.9,.025,brass(),d/2-.08);Cz(g,.2,.05,brass(),0,-.95,d/2-.07)}},
  table:{name:'Dining table',w:5.2,h:2.5,d:3,lb:95,cap:260,mat:'wood',price:[180,450],wt:.9,
    fix:[[0,1.13,5.2,.24],[-2.3,-.12,.3,2.26],[2.3,-.12,.3,2.26]],build(g,w,h,d){const m=oak();B(g,w,.2,d,m,0,h/2-.1,0,.06);B(g,w-.7,.28,d-.5,m,0,h/2-.33,0,.03);
      for(const s of [-1,1]){const L=s>0?(g.userData.leg=sub(g)):g;for(const z of [-1,1])B(L,.3,h-.2,.3,m,s*(w/2-.3),-.1,z*(d/2-.25),.05)}},legFix:2},
  coffee:{name:'Coffee table',w:3.6,h:1.5,d:2.2,lb:45,cap:220,mat:'wood',price:[70,190],wt:.9,
    fix:[[0,.64,3.6,.22],[-1.5,-.11,.24,1.28],[1.5,-.11,.24,1.28]],build(g,w,h,d){const m=walnut();B(g,w,.2,d,m,0,h/2-.1,0,.08);
      for(const s of [-1,1]){const L=s>0?(g.userData.leg=sub(g)):g;for(const z of [-1,1])B(L,.24,h-.15,.24,m,s*(w/2-.3),-.07,z*(d/2-.25),.05)}},legFix:2},
  chair:{name:'Dining chair',w:1.7,h:3.2,d:1.6,lb:16,cap:150,mat:'wood',price:[45,110],wt:1.4,
    fix:[[0,-.85,1.7,1.5],[-.72,.75,.26,1.7]],build(g,w,h,d){const m=oak();B(g,w,.18,d,m,0,-.14,0,.06);B(g,w-.3,.16,d-.2,cloth('#c65b3e'),.06,-.02,0,.07);
      for(const z of [-1,1]){B(g,.17,h-.04,.17,m,-.74,0,z*(d/2-.1),.04);B(g,.1,.1,.1,m,0,-.9,z*.6,.02)}
      for(const y of [1.35,.95,.55])B(g,.1,.24,d-.3,m,-.74,y,0,.03);const L=g.userData.leg=sub(g);for(const z of [-1,1])B(L,.16,1.4,.16,m,.72,-.9,z*(d/2-.1),.04)}},
  couch:{name:'Couch',w:6.6,h:2.8,d:3,lb:185,cap:380,mat:'fabric',price:[150,420],wt:1,build:sofa(3,'#2f8f8a')},
  love:{name:'Loveseat',w:4.8,h:2.7,d:3,lb:130,cap:340,mat:'fabric',price:[130,340],wt:.8,build:sofa(2,'#d9a083')},
  arm:{name:'Armchair',w:3.1,h:2.9,d:2.9,lb:80,cap:300,mat:'fabric',price:[95,240],wt:1,build:sofa(1,'#d8703f')},
  otto:{name:'Ottoman',w:2.1,h:1.5,d:2,lb:28,cap:260,mat:'fabric',price:[50,120],wt:.9,build(g,w,h,d){const m=cloth('#d8703f');B(g,w,h-.45,d,m,0,-.05,0,.16);B(g,w-.04,.42,d-.04,cloth('#e2855a'),0,h/2-.21,0,.18);for(const s of [-1,1])B(g,.16,.22,.16,dark(),s*.8,-h/2+.11,.75,.03)}},
  bed:{name:'Mattress',w:6.4,h:.95,d:4.2,lb:85,cap:600,mat:'fabric',price:[120,280],wt:1,build(g,w,h,d){B(g,w,h,d,cloth('#eceaf2'),0,0,0,.2);for(const y of [-.33,.33]){const t=B(g,w+.03,.07,d+.03,mat('#7d87c9'),0,y,0,.03)}for(let i=-5;i<6;i++)B(g,.035,.5,.03,mat('#c9cbe0'),i*.56,0,d/2+.005,.01)}},
  tv:{name:'Big TV',w:4.2,h:2.7,d:.9,lb:45,cap:45,mat:'glass',price:[250,650],wt:1,glass:[0,.15,3.9,2.15,.13],
    fix:[[0,.15,4.2,2.4],[0,-1.2,1.9,.3]],build(g,w,h,d){B(g,w,2.4,.2,black(),0,.15,0,.06);B(g,3.95,2.2,.03,mat('#0b1420',{r:.07,m:.3,e:1.7}),0,.16,.1,.01);B(g,.3,.35,.14,black(),0,-1.1,0,.03);B(g,1.9,.1,d,black(),0,-h/2+.05,0,.04)}},
  mirror:{name:'Mirror',w:2.1,h:4.2,d:.4,lb:32,cap:30,mat:'glass',price:[140,290],wt:.8,glass:[0,0,1.75,3.85,.09],build(g,w,h,d){for(const s of [-1,1]){B(g,.2,h,.3,brass(),s*(w/2-.1),0,0,.05);B(g,w,.2,.3,brass(),0,s*(h/2-.1),0,.05)}B(g,w-.2,h-.2,.1,mat('#dcebf0',{r:.03,m:1,e:1.6}),0,0,.02,.01)}},
  lamp:{name:'Floor lamp',w:1.5,h:5,d:1.5,lb:14,cap:30,mat:'plastic',price:[45,95],wt:.8,fix:[[0,2,1.5,1],[0,-.45,.22,4],[0,-2.4,1.2,.2]],build(g,w,h,d){
      C(g,.58,.62,.14,black(),0,-h/2+.08,0,28);const t=g.userData.bend=sub(g,0,-1.2,0);C(g,.05,.05,1.3,brass(),0,-1.8,0,10);C(t,.05,.05,2.9,brass(),0,1.4,0,10);C(t,.48,.75,1,mat('#fff0cf',{r:.9}),0,3.2,0,28).material.emissive?.set('#6b4a1a')}},
  plant:{name:'House plant',w:1.7,h:2.8,d:1.7,lb:28,cap:25,mat:'ceramic',price:[65,110],wt:1.1,fix:[[0,-.85,1.1,1.1],[0,.5,1.5,1.7]],build(g,w,h,d){
      const t=mat('#c8643a',{r:.8});C(g,.56,.4,.95,t,0,-.92,0,24);C(g,.62,.62,.2,t,0,-.45,0,24);C(g,.53,.53,.06,mat('#3d2617',{r:1}),0,-.36,0,20);
      const f=g.userData.leaves=sub(g,0,-.35,0),cols=['#3f9a4b','#5fb65a','#2f7f43'];
      const lg=new THREE.SphereGeometry(.34,8,6);lg.scale(.5,1,.16);lg.translate(0,.34,0);
      for(let i=0;i<30;i++){const a=i*2.4,t2=.15+(i/30)*1.15,o=add(f,lg,mat(cols[i%3],{r:.6}),Math.cos(a)*.16,.1+(1-i/30)*.95,Math.sin(a)*.16);o.rotation.set(0,-a,-t2,'YXZ');o.scale.setScalar(.95+((i*7)%5)*.07)}}},
  tools:{name:'Toolbox',w:1.9,h:1.2,d:1,lb:75,cap:300,mat:'metal',price:[20,45],wt:1.2,build(g,w,h,d){const m=mat('#d2261f',{r:.3,m:.25});B(g,w,.62,d,m,0,-h/2+.31,0,.06);B(g,w+.02,.32,d+.03,m,0,.18,0,.08);B(g,.22,.3,.06,chrome(),0,.03,d/2+.02,.02);
      for(const s of [-1,1])B(g,.1,.26,.14,chrome(),s*.42,.44,0,.03);B(g,.95,.13,.2,black(),0,h/2-.07,0,.06)}},
  weights:{name:'Dumbbells',w:2.2,h:1.1,d:1.5,lb:140,cap:500,mat:'metal',price:[10,25],wt:1.1,build(g,w,h,d){for(const z of [-.4,.4]){const b=C(g,.1,.1,1.4,chrome(),0,0,z,12);b.rotation.z=Math.PI/2;
      for(const s of [-1,1])for(const [x,r] of [[.5,.55],[.72,.55],[.95,.44]]){const o=C(g,r,r,.19,mat('#33343b',{r:.45,m:.5}),s*x,0,z,8);o.rotation.set(Math.PI/8*0,0,Math.PI/2)}}}},
  bbq:{name:'Grill',w:3.9,h:3.6,d:1.9,lb:95,cap:200,mat:'metal',price:[60,190],wt:.8,fix:[[0,.95,2.2,1.7],[0,.35,3.9,.3],[0,-1,2,1.6]],build(g,w,h,d){const k=mat('#26262b',{r:.35,m:.4});
      B(g,2.2,.7,d-.2,k,0,.35,0,.1);B(g,2.2,1,d-.1,mat('#b8261f',{r:.25,m:.3}),0,1.25,0,.4);B(g,1.2,.09,.1,chrome(),0,1.05,d/2+.06,.04);Cz(g,.17,.04,chrome(),0,1.45,d/2-.04);
      for(const s of [-1,1]){B(g,.9,.14,d-.5,steel(),s*1.5,.42,0,.03);B(g,.14,1.9,.14,k,s*.9,-.85,.6,.02);Cz(g,.1,.1,chrome(),s*.55,.3,d/2-.06)}
      B(g,2,.12,1.4,k,0,-1.3,0,.03);Cz(g,.3,.18,black(),-.9,-h/2+.3,.72);Cz(g,.3,.18,black(),.9,-h/2+.3,.72);C(g,.36,.36,.85,white(),.1,-.82,0,20)}},
  bike:{name:'Bicycle',w:5,h:3.1,d:1.2,lb:30,cap:60,mat:'metal',price:[70,210],wt:.8,circ:[[-1.55,-.6,.93],[1.55,-.6,.93]],poly:[[-.9,.2],[.1,-.75],[1.5,.1],[1.1,1.45],[-.9,1.15]],build(g,w,h,d){
      const r=mat('#d63a2f',{r:.3,m:.2}),wheel=(p,x)=>{const s=sub(p,x,-.6,0);Tz(s,.86,.075,black(),0,0,0);Tz(s,.77,.025,chrome(),0,0,0);for(let i=0;i<8;i++){const a=i*Math.PI/8;rod(s,Math.cos(a)*.78,Math.sin(a)*.78,-Math.cos(a)*.78,-Math.sin(a)*.78,.01,chrome())}return s};
      wheel(g,-1.55);g.userData.wheel=wheel(g,1.55);
      rod(g,-1.55,-.6,-.2,-.7,.05,r);rod(g,-1.55,-.6,-.6,.75,.045,r);rod(g,-.2,-.7,-.65,1.05,.065,r);rod(g,-.6,.75,1,.85,.07,r);rod(g,-.2,-.7,1.05,.7,.07,r);rod(g,1.55,-.6,.95,1.2,.06,r);
      B(g,.75,.14,.35,black(),-.72,1.15,0,.06);B(g,.35,.1,1.1,black(),.95,1.3,0,.04);Cz(g,.24,.06,chrome(),-.2,-.7,.12);rod(g,-.2,-.7,.1,-1.15,.035,chrome(),.18);B(g,.3,.07,.2,black(),.12,-1.17,.24,.02)}},
  tote:{name:'Storage tote',w:2.6,h:1.6,d:1.7,lb:45,cap:260,mat:'plastic',price:[20,45],wt:1.3,build(g,w,h,d){const k=mat('#2c2d33',{r:.5}),y=mat('#f5c21a',{r:.4});B(g,w-.24,h-.25,d-.2,k,0,-.12,0,.1);for(let i=-3;i<4;i++)B(g,.1,h-.55,.06,k,i*.31,-.18,d/2-.08,.02);B(g,w,.28,d,y,0,h/2-.14,0,.07);for(const s of [-1,1])B(g,.24,.2,.5,y,s*(w/2-.1),h/2-.3,0,.04)}},
  small:{name:'Book box',w:1.6,h:1.3,d:1.4,lb:50,cap:230,mat:'carton',price:[15,30],wt:2.4,build:carton('small')},
  medium:{name:'Medium carton',w:1.8,h:1.7,d:1.6,lb:32,cap:150,mat:'carton',price:[25,50],wt:2.6,build:carton('medium')},
  large:{name:'Large carton',w:2.4,h:2,d:1.7,lb:34,cap:110,mat:'carton',price:[40,75],wt:2.2,build:carton('large')},
  dish:{name:'Dish pack',w:1.8,h:2.5,d:1.7,lb:60,cap:170,mat:'carton',price:[110,260],wt:1.5,build:carton('dish')},
  ward:{name:'Wardrobe box',w:2,h:4,d:1.7,lb:45,cap:110,mat:'carton',price:[45,90],wt:1,build:carton('ward')},
};
/* Words for the bill: [first, second] */
const HURT={carton:['Crushed','Pancaked'],wood:['Scratched','Split'],fabric:['Torn','Shredded'],glass:['Cracked','Shattered'],metal:['Dented','Bashed in'],ceramic:['Dumped','Smashed'],plastic:['Bent','Snapped']};

/* ---------- Damage marks, drawn once on small canvases ---------- */
const MARK={};
function markTex(kind){
  if(MARK[kind])return MARK[kind];
  const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d'),R=Math.random;x.lineCap='round';x.lineJoin='round';
  const jag=(x1,y1,x2,y2,n,a)=>{x.beginPath();x.moveTo(x1,y1);for(let i=1;i<=n;i++)x.lineTo(x1+(x2-x1)*i/n+(i<n?(R()-.5)*a:0),y1+(y2-y1)*i/n+(i<n?(R()-.5)*a:0));x.stroke()};
  if(kind==='scratch')for(let i=0;i<9;i++){const y=50+i*17+R()*12,s=25+R()*50;x.lineWidth=2+R()*5;x.strokeStyle=i%3?'#f7dcb4':'#3b1d10';jag(s,y+25,s+90+R()*80,y-35,5,9)}
  if(kind==='split'){x.strokeStyle='#22100a';x.lineWidth=15;jag(20,70,240,190,9,42);x.strokeStyle='#f3cf9c';x.lineWidth=4;jag(25,60,235,182,9,42);x.strokeStyle='#22100a';x.lineWidth=6;jag(120,120,170,30,5,24);jag(130,140,90,230,5,24)}
  if(kind==='crack'||kind==='shatter'){
    const n=kind==='crack'?9:18;x.strokeStyle='#ffffffe8';for(let i=0;i<n;i++){const a=i/n*6.28+R()*.3,l=(kind==='crack'?70:110)+R()*50;x.lineWidth=1+R()*2.6;jag(128,128,128+Math.cos(a)*l,128+Math.sin(a)*l,5,17)}
    for(const r of kind==='crack'?[22,46]:[20,42,68,98]){x.lineWidth=1.3;x.beginPath();for(let i=0;i<=12;i++){const a=i/12*6.28,q=r*(.8+R()*.45);x.lineTo(128+Math.cos(a)*q,128+Math.sin(a)*q)}x.stroke()}
    if(kind==='shatter'){x.fillStyle='#05070a';x.beginPath();for(let i=0;i<11;i++){const a=i/11*6.28,q=20+R()*34;x.lineTo(128+Math.cos(a)*q,128+Math.sin(a)*q)}x.fill();x.fillStyle='#ffffff38';for(let i=0;i<9;i++){x.beginPath();for(let j=0;j<3;j++)x.lineTo(20+R()*216,20+R()*216);x.fill()}}}
  if(kind==='tear'){x.fillStyle='#2c1a18';x.beginPath();x.moveTo(20,120);for(let i=1;i<8;i++)x.lineTo(20+i*27,120-30*Math.sin(i/8*3.14)-R()*14);x.lineTo(238,132);for(let i=7;i>0;i--)x.lineTo(20+i*27,140+30*Math.sin(i/8*3.14)+R()*14);x.fill();x.fillStyle='#fffaf0';for(let i=0;i<26;i++){x.beginPath();x.arc(50+R()*156,130+(R()-.5)*44,7+R()*11,0,7);x.fill()}}
  if(kind==='dent')for(let i=0;i<2;i++){const px=100+i*62,py=112+i*40,r=74-i*26,g=x.createRadialGradient(px-9,py-11,3,px,py,r);g.addColorStop(0,'#000000a8');g.addColorStop(.55,'#00000050');g.addColorStop(.78,'#ffffff80');g.addColorStop(1,'#ffffff00');x.fillStyle=g;x.fillRect(0,0,256,256)}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  return MARK[kind]=new THREE.MeshStandardMaterial({map:t,transparent:true,depthWrite:false,roughness:.8,polygonOffset:true,polygonOffsetFactor:-3});
}
function buildItem(k){const K=KIND[k],g=new THREE.Group();K.build(g,K.w,K.h,K.d);return merge(g)}
