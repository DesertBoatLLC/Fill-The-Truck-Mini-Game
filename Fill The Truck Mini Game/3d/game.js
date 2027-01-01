{
/* ============================================================
   TUNING: change these numbers to change how the game feels
   ============================================================ */
const W=15, H=15.6;               // inside of the truck: width and load-line height, in feet
const LOWER_START=2.8, LOWER_ADD=.08, LOWER_MAX=4.6;   // lowering speed, and how much faster each item gets
const GRAVITY=26;
const STURDY=2.3;                 // raises or lowers how much weight everything can carry
const TRIP=180;                   // what an extra truck trip costs
const WORTH=K=>round5(K.price[1]*.8+25);  // what it costs to replace something you leave behind
// Each home is a set shipment. 'needs' is how much of the truck it takes up. Win in one trip to move up.
const HOMES=[['Studio apartment',.45],['One-bedroom',.54],['Two-bedroom',.61],['Three-bedroom',.66],['Big house',.70]];
const homeOf=l=>l<HOMES.length?HOMES[l]:['Bigger house',HOMES[HOMES.length-1][1]+.02*(l-HOMES.length+1)];
const LIMIT={small:6,medium:7,large:6,dish:3,ward:3,chair:4,night:2,lamp:2,plant:2,tote:3,arm:2,toys:2};  // most of each per home, otherwise 1
// How hard each material hits
const HARD={metal:1.5,wood:1,glass:.7,ceramic:.8,plastic:.55,rubber:.08,spring:.08,carton:.42,fabric:.18,floor:.8};
// How hard a hit each material takes: [first damage, second damage]
const TOUGH={metal:[150,340],wood:[115,260],fabric:[105,250],glass:[38,65],ceramic:[40,75],plastic:[110,230],rubber:[190,400],spring:[260,520],carton:[92,200]};
const FRAIL={dish:.55,lamp:.4,bike:.45,clock:.7,piano:1.1,bean:99,paint:.42,tank:1.3};   // exceptions: lower breaks easier
const SQUASH=[1,.74,.42];         // carton height after each crush
const THEMES={
  rental:{body:'#0f7c80',trim:'#fff1dc',sign:'DIY RENTAL'},
  scobey:{body:'#16653a',trim:'#f4f6f9',sign:'SCOBEY'},
  central:{body:'#14539e',trim:'#f4f6f9',sign:'CENTRAL'}
};
let brand='rental';try{const b=new URLSearchParams(location.search).get('brand');if(THEMES[b])brand=b}catch{}
const THEME=THEMES[brand];

const $=i=>document.getElementById(i), {sin,cos,abs,min,max,PI,random,hypot,round,sign}=Math;
const clamp=(v,a,b)=>min(b,max(a,v)), money=n=>(n<0?'−$':'$')+abs(round(n)).toLocaleString('en-US');
const low=K=>K.name[0].toLowerCase()+K.name.slice(1);
const round5=n=>Math.round(n/5)*5;
const calmMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
const say=(type,o)=>{try{if(window.parent!==window)window.parent.postMessage({type:'fillTheTruck:'+type,...o},'*')}catch{}};

/* ---------- Scene ---------- */
let R,scene,cam,sun,sc=1,view={};
function setupScene(){
  R=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  R.setPixelRatio(min(devicePixelRatio||1,2));R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
  R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.18;
  $('stage').appendChild(R.domElement);
  scene=new THREE.Scene();cam=new THREE.PerspectiveCamera(26,1,1,260);
  const c=document.createElement('canvas');c.width=4;c.height=256;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,256);
  g.addColorStop(0,'#ff9a76');g.addColorStop(.55,'#ffc598');g.addColorStop(1,'#ffe3bd');x.fillStyle=g;x.fillRect(0,0,4,256);
  const bt=new THREE.CanvasTexture(c);bt.colorSpace=THREE.SRGBColorSpace;scene.background=bt;
  // soft studio reflections, so steel and glass look like steel and glass
  const es=new THREE.Scene(),eb=(w,h,d,col,i,p)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(i),side:THREE.DoubleSide}));m.position.set(...p);es.add(m)};
  eb(40,40,40,'#d99a7a',.55,[0,0,0]);eb(12,.5,12,'#fff4e0',7,[0,16,4]);eb(.5,12,8,'#ffd9b0',5,[16,4,6]);eb(.5,12,6,'#bfe3ff',3,[-16,4,6]);eb(10,5,.5,'#ffffff',2.5,[0,6,17]);
  const pm=new THREE.PMREMGenerator(R);scene.environment=pm.fromScene(es,.03).texture;
  sun=new THREE.DirectionalLight('#fff0d8',2.5);sun.position.set(-5.5,30,31);sun.target.position.set(0,7.5,0);sun.castShadow=true;
  sun.shadow.mapSize.set(innerWidth<700?1024:2048,innerWidth<700?1024:2048);Object.assign(sun.shadow.camera,{left:-16,right:16,top:19,bottom:-17,near:5,far:80});sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;sun.shadow.radius=4;
  scene.add(sun,sun.target,new THREE.HemisphereLight('#ffe9d2','#8a5a52',.75));
  addEventListener('resize',fit);
}
function fit(){
  const w=innerWidth,h=innerHeight;if(!w||!h)return;
  R.setSize(w,h,false);cam.aspect=w/h;
  const top=92,bot=78,free=max(.4,1-(top+bot)/h),t=Math.tan(cam.fov*PI/360);
  const needH=(H+9.6)/free,needW=(W+2.7)/cam.aspect,vis=max(needH,needW);
  view.dist=vis/2/t;view.y=H/2+2.15+(top-bot)/h*vis/2;
  cam.updateProjectionMatrix();
}

/* ---------- Truck, driveway and neighborhood ---------- */
let door;
function signTex(txt,w,h,bg,fg,font){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle=bg;x.fillRect(0,0,w,h);x.fillStyle=fg;x.font=font;x.textAlign='center';x.textBaseline='middle';x.fillText(txt,w/2,h/2+2,w*.92);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshStandardMaterial({map:t,roughness:.6})}
function buildWorld(){
  const T=new THREE.Group(),body=mat(THEME.body,{r:.35,m:.1}),trim=mat(THEME.trim,{r:.5}),D=8.4,z0=2.5-D/2;
  const ply=new THREE.MeshStandardMaterial({map:TEX.wood.clone(),color:'#f2d6ae',roughness:.85,envMapIntensity:.35});ply.map.repeat.set(1,1);ply.map.needsUpdate=true;
  const wall=mat('#e9dcc8',{r:.85,e:.35});
  B(T,W+1.2,.5,D,ply,0,-.25,z0,.03);
  B(T,W+.6,H+.1,.3,wall,0,H/2,2.5-D,.02);
  for(const s of [-1,1]){
    B(T,.3,H+.1,D-.5,wall,s*(W/2+.16),H/2,z0-.2,.02);B(T,.32,H+.3,D,body,s*(W/2+.44),H/2-.1,z0,.05);
    B(T,.66,H+.75,.4,body,s*(W/2+.32),H/2-.2,2.55,.08);B(T,.3,H-1,.06,trim,s*(W/2+.34),H/2+.1,2.77,.02);
    for(const [y,c] of [[.5,'#e0262c'],[1.15,'#ff9a2b']]){B(T,.4,.5,.12,mat(c,{r:.25,e:1.3}),s*(W/2+.34),y,2.8,.06)}
    for(const wx of [0,.95]){const o=C(T,1.25,1.25,.8,mat('#25222a',{r:.85}),s*(W/2-.6-wx),-1.75,.2,28);o.rotation.z=PI/2}
    B(T,1.5,1.5,.1,black(),s*(W/2-.9),-1.5,1.9,.04);
  }
  for(let i=1;i<6;i++){B(T,W,.22,.1,mat('#c39a6c',{t:'wood',r:.8}),0,i*H/6,2.5-D+.2,.02);for(const s of [-1,1])B(T,.1,.22,D-.8,mat('#c39a6c',{t:'wood',r:.8}),s*(W/2-.03),i*H/6,z0-.2,.02)}
  B(T,W+1.5,.55,.6,mat('#4b4650',{r:.5,m:.5}),0,-.72,2.7,.06);B(T,W-.5,.35,.5,mat('#37333c',{r:.5,m:.5}),0,-1.65,2.75,.06);
  const pl=add(T,new THREE.BoxGeometry(1.7,.8,.06),signTex('DIY 4EVR',256,120,'#fffaf0',THEME.body,'900 54px Archivo,sans-serif'),0,-1.62,3.04);
  const sg=add(T,new THREE.BoxGeometry(3.6,.5,.05),signTex(THEME.sign,512,72,THEME.body,THEME.trim,'900 56px Archivo,sans-serif'),-W/2+2.6,-.72,3.03);
  // load line
  const lc=document.createElement('canvas');lc.width=256;lc.height=16;const lx=lc.getContext('2d');for(let i=0;i<8;i++){lx.fillStyle=i%2?'#fff':'#d21f2a';lx.fillRect(i*32,0,32,16)}
  const lt=new THREE.CanvasTexture(lc);lt.colorSpace=THREE.SRGBColorSpace;lt.wrapS=THREE.RepeatWrapping;lt.repeat.x=3;
  add(T,new THREE.BoxGeometry(W,.17,.05),new THREE.MeshStandardMaterial({map:lt,roughness:.6}),0,H,2.5-D+.3);
  for(const s of [-1,1])add(T,new THREE.BoxGeometry(.72,.2,.06),new THREE.MeshBasicMaterial({color:'#d21f2a'}),s*(W/2+.32),H,2.8);
  const rope=add(T,new THREE.BoxGeometry(W+.1,.07,.05),new THREE.MeshBasicMaterial({color:'#d21f2a'}),0,H,2.3);rope.castShadow=false;
  // roll-up door
  door=add(T,new THREE.BoxGeometry(W+.1,1,.16),trim,0,H,2.42);keep(door);door.visible=false;
  const ribs=new THREE.Group();door.add(ribs);for(let i=0;i<9;i++)add(ribs,new THREE.BoxGeometry(W+.1,.012,.22),body,0,-.5+(i+.5)/9,0);
  merge(T);scene.add(T);

  const N=new THREE.Group();
  const gr=add(N,new THREE.PlaneGeometry(240,120),mat('#8fae5a',{r:1,e:.3}),0,-3,-30);gr.rotation.x=-PI/2;
  const dr=add(N,new THREE.PlaneGeometry(22,80),mat('#d9b9a4',{r:1,e:.3}),0,-2.98,0);dr.rotation.x=-PI/2;
  const house=(x,z,c,rc)=>{B(N,20,11,14,mat(c,{r:.9}),x,2.5,z,.1);const r=add(N,new THREE.CylinderGeometry(.01,13.5,6.5,4),mat(rc,{r:.9}),x,11.2,z);r.rotation.y=PI/4;r.scale.set(1.15,1,.9);
    for(const o of [-5,5]){B(N,3.2,3.6,.3,mat('#fff6e6'),x+o,4,z+7,.05);B(N,2.7,3.1,.34,mat('#ffcf7a',{r:.2,e:1.3}),x+o,4,z+7.02,.03)}B(N,2.8,6,.3,mat('#a23a34'),x,0,z+7,.05)};
  house(-50,-38,'#f6d9bd','#9c4a48');house(50,-38,'#f0b59a','#6c4358');
  buildHouse();
  const ball=new THREE.IcosahedronGeometry(1,2);
  for(const [x,z,s] of [[-27,-14,4.2],[28,-15,4.5],[-37,-24,5],[39,-25,4.6],[-10.6,-5,1.5],[18.6,-5,1.6],[11.2,-5,1.5]]){if(s>2)C(N,.35,.5,5,mat('#7a4a36',{r:1}),x,-1,z,8);const o=add(N,ball,mat(s>2?'#6d9a4c':'#83ab4f',{r:1,e:.3}),x,s>2?1.5+s*.75:-2,z);o.scale.set(s,s*1.1,s)}
  merge(N);N.traverse(o=>{o.castShadow=false});scene.add(N);
}

/* ---------- The house: he is lowering everything off the second-floor deck ---------- */
function buildHouse(){
  const F=new THREE.Group(),bx=(w,h,d,m,x,y,z)=>add(F,new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const side=mat('#f2cf8f',{r:.9,e:.3}),trim=mat('#fff8ec',{r:.6}),fl=H+.42,z=-7.2,hw=21,ow=5.6,top=fl+8,eave=top+1.5;
  // clapboard siding, board by board, leaving the big doorway open
  for(let y=-2.6;y<eave;y+=.9){
    const open=y>fl-.2&&y<top;
    for(const s of open?[-1,1]:[0]){const w=open?hw-ow:hw*2,o=bx(w,.94,.14,side,s*(ow+(hw-ow)/2),y,z);o.rotation.x=-.11}
  }
  for(const s of [-1,1]){bx(.7,eave+3,.5,trim,s*hw,eave/2-1.5,z+.05);bx(.6,8.3,.5,trim,s*(ow+.2),fl+4.1,z+.12)}
  bx(ow*2+1.6,.7,.6,trim,0,top+.15,z+.14);bx(hw*2,.45,.35,trim,0,fl-.5,z+.12);
  // roof
  const roof=mat('#a14f4a',{r:.9,e:.3}),rf=bx(hw*2+3,.5,15,roof,0,eave+3.3,z-5.2);rf.rotation.x=.5;
  for(let i=0;i<7;i++){const o=bx(hw*2+3.1,.12,.3,mat('#8a3f3e',{r:.9}),0,eave+.35+i*1.02,z+1.2-i*1.86);o.rotation.x=.5}
  bx(hw*2+3,.6,.35,trim,0,eave-.05,z+1.55);bx(hw*2+2.6,.12,1.7,trim,0,eave-.28,z+.75);
  // the room behind him
  const wall=mat('#86aeb0',{r:.95,e:.35}),rd=9;
  bx(ow*2+4,9,.2,wall,0,fl+4,z-rd);for(const s of [-1,1])bx(.2,9,rd,wall,s*(ow+1.6),fl+4,z-rd/2);
  B(F,ow*2+4,.2,rd,mat('#c98d5c',{t:'wood',r:.7}),0,fl-.1,z-rd/2,.02);bx(ow*2+4,.2,rd,trim,0,top+.4,z-rd/2);bx(ow*2+3,.45,.14,trim,0,fl+.22,z-rd+.16);
  for(const [x,y,w,h,c] of [[-3.1,5.6,1.7,1.3,'#e8825a'],[-1.1,5.4,1,1.5,'#f3c95b'],[3.3,5.6,1.9,1.4,'#3f7f83']]){bx(w+.24,h+.24,.1,mat('#5b3b2e'),x,fl+y,z-rd+.17);bx(w,h,.1,mat(c,{r:.9}),x,fl+y,z-rd+.2)}
  // boxes still waiting upstairs
  for(const [k,x,y,dz,a] of [['ward',-4.7,2,-6.4,.15],['large',-4.5,1,-3.6,-.12],['small',-4.4,2.65,-3.6,.2],['medium',4.7,.85,-3.3,.14],['dish',4.5,1.25,-6,-.1],['medium',4.8,2.55,-3.4,-.16],['large',2.2,1,-7.2,.1],['golf',-2.9,2.1,-6.9,.3]]){
    const g=buildItem(k);g.position.set(x,fl+y,z+dz);g.rotation.y=a;g.traverse(o=>o.castShadow=false);scene.add(g)}
  // doors folded open against the wall, with curtains
  for(const s of [-1,1]){const x=s*(ow+1.95);bx(2.7,7.7,.16,trim,x,fl+3.95,z+.34);for(const y of [1.75,4.05,6.3])for(const q of [-.6,.6])bx(.98,2,.1,mat('#a9d3d8',{r:.08,m:.35,e:1.5}),x+q,fl+y,z+.4);
    for(let i=0;i<4;i++)C(F,.17,.2,7.6,mat('#fbe6cf',{r:1}),s*(ow-.15-i*.27),fl+3.9,z-.35,10);
    const lx=s*(ow+4.1);bx(.34,.5,.3,black(),lx,fl+5.7,z+.3);add(F,new THREE.SphereGeometry(.34,14,10),new THREE.MeshBasicMaterial({color:'#ffe9ae'}),lx,fl+5.25,z+.5)}
  // windows, upstairs and down, and the front door
  const win=(x,y,w,h)=>{bx(w+.7,h+.7,.3,trim,x,y,z+.14);bx(w,h,.12,mat('#ffd98c',{r:.15,e:1.2}),x,y,z+.3);bx(.14,h,.1,trim,x,y,z+.4);bx(w,.14,.1,trim,x,y,z+.4);for(const s of [-1,1])bx(1.1,h+.5,.2,mat(THEME.body,{r:.6}),x+s*(w/2+1),y,z+.2)};
  for(const s of [-1,1])win(s*15.3,fl+4.2,3,4.6);win(14.8,4.4,3.4,5);
  bx(4.2,8.6,.3,trim,-14.6,1.3,z+.14);bx(3.4,8,.25,mat('#b5352f',{r:.5}),-14.6,1.1,z+.25);add(F,new THREE.SphereGeometry(.16,10,8),brass(),-13.3,.9,z+.45);bx(6,.6,3.4,mat('#cdb5a5',{r:1}),-14.6,-2.8,z+1.7);
  // the deck he stands on
  const dw=W+4,d0=-1.85,dd=d0-z;
  for(let i=0;i<7;i++)B(F,dw,.2,dd/7-.05,mat('#d9a672',{t:'wood',r:.8}),0,fl-.1,z+dd*(i+.5)/7,.03);
  B(F,dw+.1,.36,.16,trim,0,fl-.16,d0+.02,.03);
  for(const s of [-1,1]){const x=s*(dw/2-.14);
    for(const q of [.15,.5,.85])B(F,.26,3.1,.26,trim,x,fl+1.5,z+dd*q,.04);B(F,.34,.2,dd,trim,x,fl+3.1,z+dd/2,.04);B(F,.2,.14,dd,trim,x,fl+.5,z+dd/2,.03);
    for(let i=0;i<8;i++)bx(.1,2.6,.1,trim,x,fl+1.8,z+dd*(i+.5)/8);
    const b=B(F,.34,.34,6.2,trim,s*(dw/2-.5),fl-2.4,z+2.1,.04);b.rotation.x=-.78}
  merge(F);F.traverse(o=>{o.castShadow=false});scene.add(F);
}

/* ---------- The DIY mover ---------- */
const guy={x:0,mood:'',t:0};
function buildGuy(){
  const g=guy.g=new THREE.Group(),skin=mat('#e9a983',{r:.7}),jean=mat('#3a5c96',{t:'fabric',r:.95}),boot=mat('#6b4028',{r:.8});
  const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#d8402f';x.fillRect(0,0,64,64);x.fillStyle='#3a142288';x.fillRect(0,0,64,20);x.fillRect(0,0,20,64);x.fillStyle='#ffe2b8';x.fillRect(0,40,64,3);x.fillRect(42,0,3,64);
  const pt=new THREE.CanvasTexture(c);pt.colorSpace=THREE.SRGBColorSpace;pt.wrapS=pt.wrapT=THREE.RepeatWrapping;pt.repeat.set(2.4,2.4);
  const plaid=new THREE.MeshStandardMaterial({map:pt,roughness:.95,envMapIntensity:.4});
  const cap=(p,r,l,m,x,y,z)=>add(p,new THREE.CapsuleGeometry(r,l,6,14),m,x,y,z);
  guy.legs=[-1,1].map(s=>{const L=new THREE.Group();L.position.set(s*.34,2.35,0);g.add(L);cap(L,.3,1.5,jean,0,-.95,0);B(L,.46,.36,.85,boot,0,-2.17,.14,.14);return L});
  const b=guy.b=new THREE.Group();b.position.y=2.3;g.add(b);
  const t=cap(b,.66,1,plaid,0,1.05,0);t.scale.z=.78;const belly=add(b,new THREE.SphereGeometry(.62,18,14),plaid,0,.55,.14);belly.scale.set(1.08,.85,.95);B(b,1.2,.2,.98,mat('#4a2a1c',{r:.6}),0,.08,.02,.08);B(b,.26,.22,.06,brass(),0,.08,.5,.03);
  const h=guy.h=new THREE.Group();h.position.y=2.5;b.add(h);
  const hd=add(h,new THREE.SphereGeometry(.52,24,18),skin,0,.28,0);hd.scale.set(.94,1.05,.95);
  for(const s of [-1,1]){add(h,new THREE.SphereGeometry(.075,10,8),mat('#1f1518',{r:.2}),s*.18,.34,.46);add(h,new THREE.SphereGeometry(.12,10,8),skin,s*.5,.26,0)}
  guy.brows=[-1,1].map(s=>B(h,.2,.055,.06,mat('#4a2a1c'),s*.19,.49,.47,.02));
  add(h,new THREE.SphereGeometry(.1,10,8),mat('#dc9069'),0,.23,.52);const st=B(h,.44,.12,.12,mat('#4a2a1c',{r:1}),0,.1,.47,.05);
  guy.mouth=add(h,new THREE.SphereGeometry(.09,12,8),mat('#571c1c'),0,-.05,.45);guy.mouth.scale.set(1,.3,.4);
  const cc=mat(THEME.body,{r:.8});const dome=add(h,new THREE.SphereGeometry(.56,24,12,0,PI*2,0,PI/2),cc,0,.5,0);dome.scale.set(1,.85,1);const br=C(h,.52,.52,.07,cc,0,.56,.38,24);br.scale.set(.85,1,1.05);br.rotation.x=.16;B(h,.42,.26,.05,mat(THEME.trim),0,.76,.5,.04).rotation.x=-.3;
  guy.arms=[-1,1].map(s=>{const o=new THREE.Group();const a=add(o,new THREE.CylinderGeometry(.2,.17,1,12),plaid);a.position.y=-.5;const hn=add(o,new THREE.SphereGeometry(.2,12,10),mat('#f2c14e',{r:.9}));hn.position.y=-1;g.add(o);return {o,a,hn,s,p:new THREE.Vector3(s*.8,3,1)}});
  g.position.set(0,H+.42,-2.6);scene.add(g);
  const sm=mat('#ff8a1f',{r:.8});guy.straps=[0,1].map(()=>{const m=add(scene,new THREE.BoxGeometry(.17,1,.05),sm);m.castShadow=false;return m});
  guy.loops=[0,1].map(()=>{const m=add(scene,new THREE.BoxGeometry(1,1,1),sm);m.castShadow=false;return m});
}
const V=(x,y,z)=>new THREE.Vector3(x,y,z),UP=V(0,-1,0),q1=new THREE.Quaternion(),v1=V(0,0,0),v2=V(0,0,0);
function stretch(m,a,b){v1.subVectors(b,a);const l=v1.length()||.01;m.position.addVectors(a,b).multiplyScalar(.5);m.scale.y=l;m.quaternion.setFromUnitVectors(V(0,1,0),v1.normalize())}
function moveGuy(dt){
  const a=act,held=a&&(a.mode==='hold'||a.mode==='lower'),want=a?clamp(a.body.getPosition().x,-W/2+.6,W/2-.6):guy.x;
  const ox=guy.x;guy.x+=(want-guy.x)*min(1,dt*9);const v=(guy.x-ox)/max(dt,.001);guy.t+=dt;if(guy.hold>0)guy.hold-=dt;else if(state!=='over')guy.mood='';
  guy.walk=(guy.walk||0)+abs(v)*dt*2.2;const k=min(1,abs(v)/3);
  guy.legs.forEach((L,i)=>{L.rotation.x=sin(guy.walk*2+i*PI)*.5*k;L.rotation.z=0});
  const oh=guy.mood==='ouch',yay=guy.mood==='yay';
  guy.g.position.x=guy.x;guy.g.position.y=H+.42+(yay?abs(sin(guy.t*9))*.35:abs(sin(guy.walk*2))*.06*k);
  guy.b.rotation.x=held?.16+.03*sin(guy.t*5):oh?-.08:0;guy.b.rotation.z=-clamp(v*.03,-.18,.18);
  guy.h.rotation.x=held?.25:oh?.2:0;guy.h.rotation.y=oh?sin(guy.t*16)*.22:sin(guy.t*.9)*.12;
  guy.mouth.scale.set(oh?1.1:yay?1.5:1,oh?1.3:yay?.8:.3,.4);guy.brows.forEach((b,i)=>{b.rotation.z=(i?1:-1)*(oh?-.5:held?.18:0);b.position.y=oh?.58:.49});
  let A=null;if(held){A=box(a);}
  guy.arms.forEach((r,i)=>{
    const sh=V(r.s*.74,4.1,.05);let t;
    if(held){const reach=clamp((A.x1-A.x0)/2-.25,.35,.95);t=V(r.s*reach+(a.body.getPosition().x-guy.x)*.4,3.1+.1*sin(guy.t*7+i*2),1.15)}
    else if(oh)t=V(r.s*.42,5.55,.35);else if(yay)t=V(r.s*1.25,5.9,.1);else t=V(r.s*.98,2.35,.45);
    r.p.lerp(t,min(1,dt*13));v2.subVectors(r.p,sh);const l=v2.length();r.o.position.copy(sh);r.o.quaternion.setFromUnitVectors(UP,v2.normalize());r.a.scale.y=l;r.a.position.y=-l/2;r.hn.position.y=-l;
    const st=guy.straps[i],lp=guy.loops[i];st.visible=lp.visible=!!held;
    if(held){const off=clamp((A.x1-A.x0)*.28,.12,1.5)*r.s,cx=(A.x0+A.x1)/2+off,d=a.K.d*.5;
      stretch(st,V(guy.x+r.p.x,guy.g.position.y+r.p.y,guy.g.position.z+r.p.z),V(cx,A.y1+.03,-d*.5));
      lp.visible=!a.K.fix&&!a.K.circ;lp.position.set(cx,(A.y0+A.y1)/2,0);lp.scale.set(.17,A.y1-A.y0+.07,a.K.d+.09)}
  });
}
function mood(m,t){guy.mood=m;guy.hold=t}

/* ---------- Sound, made on the fly ---------- */
let ac,noiseB,soundOn=true;
function wake(){if(!ac)try{ac=new (window.AudioContext||window.webkitAudioContext)();noiseB=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);const d=noiseB.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=random()*2-1}catch{}ac?.resume?.()}
function env(v,a,d,at=0){const g=ac.createGain(),t=ac.currentTime+at;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(max(.0002,v),t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);g.connect(ac.destination);return g}
function tone(f,f2,v,d,type='sine',at=0){const o=ac.createOscillator(),t=ac.currentTime+at;o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f2,t+d);o.connect(env(v,.004,d,at));o.start(t);o.stop(t+d+.05)}
function hiss(f,q,v,d,type='bandpass',at=0){const s=ac.createBufferSource(),b=ac.createBiquadFilter();s.buffer=noiseB;s.loop=true;b.type=type;b.frequency.value=f;b.Q.value=q;s.connect(b);b.connect(env(v,.003,d,at));s.start(ac.currentTime+at,random());s.stop(ac.currentTime+at+d+.05)}
function play(n,v=1){if(!ac||!soundOn||ac.state!=='running')return;
  if(n==='thud'){tone(120-50*v,38,.5*v,.2);hiss(260,.7,.35*v,.1,'lowpass')}
  if(n==='clank'){for(const f of [523,811,1290,2110])tone(f*(.97+random()*.06),f*.98,.09*v,.45,'triangle')}
  if(n==='carton'){for(let i=0;i<5;i++)hiss(500+random()*900,1.2,.4,.06,'bandpass',i*.035);tone(90,45,.4,.16)}
  if(n==='wood'){hiss(1700,1,.6,.05);tone(210,70,.5,.12,'square');hiss(900,2,.4,.08,'bandpass',.06)}
  if(n==='fabric'){for(let i=0;i<7;i++)hiss(1500+i*330,2.5,.26,.05,'bandpass',i*.032)}
  if(n==='glass'||n==='ceramic'){hiss(5200,.6,.5,.2,'highpass');for(let i=0;i<9;i++)tone(2300+random()*3600,2000+random()*2600,.07,.25,'sine',i*.035)}
  if(n==='metal'){tone(190,120,.4,.3,'square');for(const f of [440,733,1180])tone(f,f*.9,.1,.5,'triangle')}
  if(n==='plastic'){hiss(2400,2,.5,.05);tone(420,160,.25,.09,'square')}
  if(n==='rubber'){tone(700,90,.6,.09,'square');hiss(1500,.6,.6,.35)}
  if(n==='spill'){for(let i=0;i<9;i++){tone(500+random()*900,300+random()*300,.11,.07,'triangle',i*.06);hiss(1800,2,.14,.04,'bandpass',i*.06)}}
  if(n==='spring'){hiss(1400,2,.5,.14);tone(300,90,.4,.2,'triangle')}
  if(n==='water'){for(let i=0;i<9;i++)hiss(700+random()*900,.8,.32,.16,'bandpass',i*.045);hiss(3800,.5,.3,.5)}
  if(n==='splat'){hiss(420,1,.8,.16,'lowpass');tone(260,60,.5,.16);for(let i=0;i<4;i++)hiss(900,2,.3,.05,'bandpass',.1+i*.05)}
  if(n==='squish')hiss(480,.7,.4,.3,'lowpass');
  if(n==='boing')tone(150,330,.22*v,.16);
  if(n==='turn')hiss(900,1,.14,.09);if(n==='no')tone(150,120,.16,.13,'square');
  if(n==='creak')tone(170,240,.1,.3,'sawtooth');
  if(n==='cash'){tone(880,880,.1,.1);tone(1320,1320,.1,.2,'sine',.08)}
  if(n==='door'){for(let i=0;i<14;i++)hiss(700,1,.22,.05,'bandpass',i*.045);tone(80,40,.6,.3,'sine',.66)}
}

/* ---------- Bits that fly off ---------- */
const BN=260,bits=[];let bitMesh,bi=0;const dm=new THREE.Object3D();
function setupBits(){const g=new THREE.TetrahedronGeometry(1,0);bitMesh=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({roughness:.6,flatShading:true}),BN);bitMesh.frustumCulled=false;
  for(let i=0;i<BN;i++){bits.push({l:0});dm.scale.setScalar(0);dm.updateMatrix();bitMesh.setMatrixAt(i,dm.matrix);bitMesh.setColorAt(i,hexOf('#fff'))}scene.add(bitMesh)}
const BIT={water:[46,['#4fb6e0','#9bdcf5','#d8f3ff'],[.13,.13,.13],8],spring:[14,['#24252b','#ff7a3d','#c9ced2'],[.14,.1,.03],7],glass:[34,['#e8f6ff','#bfe0ee','#ffffff'],[.13,.15,.03],9],wood:[20,['#e0a868','#8a4a2c','#f3cf9c'],[.05,.3,.05],8],fabric:[24,['#fffaf0','#f4ead9','#ffffff'],[.16,.16,.16],4],carton:[14,['#d6a264','#b98549','#e9d6a8'],[.16,.12,.03],6],metal:[12,['#dfe3e6','#ffd98a','#8f979d'],[.06,.06,.06],10],ceramic:[26,['#c8643a','#3d2617','#4f9a4b'],[.11,.1,.08],6],rubber:[22,['#ee5d8f','#ff8db3','#c93f72'],[.16,.13,.03],9],plastic:[14,['#f5c21a','#2c2d33','#fff0cf'],[.1,.12,.04],7]};
function burst(m,x,y,z,mult=1){const [n,c,s,sp]=BIT[m];for(let i=0;i<n*mult;i++){const a=random()*6.28,v=sp*(.35+random()*.8),b=bits[bi];
  Object.assign(b,{l:1.1+random()*.6,soft:m==='fabric',x:x+(random()-.5)*.7,y:y+(random()-.5)*.5,z:z+random()*.3,vx:cos(a)*v*.7,vy:abs(sin(a))*v+1.5,vz:random()*v*.55,rx:random()*9,ry:random()*9,s:s.map(q=>q*(.6+random()*.9))});
  bitMesh.setColorAt(bi,hexOf(c[random()*c.length|0]));bi=(bi+1)%BN}bitMesh.instanceColor.needsUpdate=true}
function moveBits(dt){for(let i=0;i<BN;i++){const b=bits[i];if(b.l<=0)continue;b.l-=dt;b.vy-=(b.soft?7:24)*dt;if(b.soft){b.vx*=1-dt*2;b.vz*=1-dt*2;b.vy=max(b.vy,-3)}b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;const k=b.l<=0?0:min(1,b.l*2.5);dm.position.set(b.x,b.y,b.z);dm.rotation.set(b.rx+b.l*9,b.ry+b.l*7,0);dm.scale.set(b.s[0]*k,b.s[1]*k,b.s[2]*k);dm.updateMatrix();bitMesh.setMatrixAt(i,dm.matrix)}bitMesh.instanceMatrix.needsUpdate=true}

/* ---------- Physics ---------- */
const P=planck;let world,floorB,items=[],act=null,queue=[],state='intro',T=0,tx=0,nextK='',bag=[],level=0,stats={},shake=0,acc=0,winT=0;
const KG=lb=>clamp(lb,12,300);           // keeps a piano from making the physics unstable
function setupWorld(){
  world=new P.World({gravity:{x:0,y:-GRAVITY},allowSleep:true});
  floorB=world.createBody();const e=(x1,y1,x2,y2,f)=>floorB.createFixture({shape:new P.Edge({x:x1,y:y1},{x:x2,y:y2}),friction:f});
  e(-W/2-1,0,W/2+1,0,.8);e(-W/2,-1,-W/2,H+30,.15);e(W/2,-1,W/2,H+30,.15);
  world.on('begin-contact',touch);world.on('post-solve',press);
  world.on('pre-solve',c=>{const a=c.getFixtureA().getBody(),b=c.getFixtureB().getBody();if((a.own&&a.own===b.it)||(b.own&&b.own===a.it))c.setEnabled(false);else if(a.part&&b.part&&a.own===b.own)c.setEnabled(false)}); // spilled bits pass their own container
}
function touch(c){
  const a=c.getFixtureA().getBody(),b=c.getFixtureB().getBody();if((a.own&&a.own===b.it)||(b.own&&b.own===a.it))return;
  const m=c.getWorldManifold(null);if(!m||!m.points.length)return;
  const n=m.normal,p=m.points[0],va=a.getLinearVelocityFromWorldPoint(p),vb=b.getLinearVelocityFromWorldPoint(p);
  const v=(va.x-vb.x)*n.x+(va.y-vb.y)*n.y,I=a.it,J=b.it;
  for(const [X,ny] of [[I,n.y],[J,-n.y]])if(X&&X===act&&(X.mode==='lower'||X.mode==='drop')&&ny<-.5)X.land=true;
  if(v<1.2||a.own||b.own)return; // spilled bits get in the way, but they do no damage
  if(v>5&&(I?.K.bounce||J?.K.bounce||I?.K.mat==='rubber'||J?.K.mat==='rubber'))queue.push({boing:v});
  const sa=hypot(va.x,va.y),sb=hypot(vb.x,vb.y),fast=!I?J:!J?I:sa>sb?I:J,mm=Math.sqrt(KG(fast.K.lb));
  if(v>4)queue.push({snd:1,v,m:fast.K.lb,metal:I?.K.mat==='metal'&&(!J||J.K.mat==='metal'||J.K.mat==='wood')});
  for(const [X,O] of [[I,J],[J,I]])if(X&&T>(X.cool||0)){
    const hit=v*mm*HARD[O?O.K.mat:'floor']*(X===fast?.55:1),t=TOUGH[X.K.mat],f=FRAIL[X.k]||1;
    X.top=max(X.top||0,hit);
    if(hit>t[0]*f)queue.push({it:X,to:hit>t[1]*f?2:1,by:O,x:p.x,y:p.y,why:O&&X!==fast?'hit by '+low(O.K):'dropped'});
  }
}
function press(c,imp){ // adds up the weight each item is carrying
  const a=c.getFixtureA().getBody().it,b=c.getFixtureB().getBody().it;if(!a&&!b)return;
  const n=c.getWorldManifold(null)?.normal;if(!n)return;let j=0;for(const q of imp.normalImpulses)j+=q||0;
  if(b&&n.y<-.4)b.sum+=j*-n.y;if(a&&n.y>.4)a.sum+=j*n.y;
  if(b&&n.y>.4)b.awake=1;if(a&&n.y<-.4)a.awake=1;
}
function shapeUp(it){
  for(const f of it.fx)it.body.destroyFixture(f);it.fx=[];const K=it.K,S=[];it.area=0;
  if(K.bean){const X=it.w/2,Y=it.h/2,c=min(X,Y)*.35;S.push(new P.Polygon([[-X,c-Y],[c-X,-Y],[X-c,-Y],[X,c-Y],[X,Y-c],[X-c,Y],[c-X,Y],[-X,Y-c]].map(([x,y])=>({x,y}))));it.area=it.w*it.h*.94}else
  if(K.fix){K.fix.forEach(([x,y,w,h,c],i)=>{if((it.legOff&&i===K.legFix)||(it.spilled&&i===K.spill.fix))return;const X=w/2,Y=h/2;S.push(c?new P.Polygon([[-X,-Y],[X,-Y],[X,Y-c],[X-c,Y],[c-X,Y],[-X,Y-c]].map(q=>({x:x+q[0],y:y+q[1]}))):new P.Box(X,Y,{x,y},0));it.area+=w*h})}
  else if(it.flat){S.push(new P.Box(1,.12));it.area=.5}
  else if(K.circ){for(const [x,y,r] of K.circ){S.push(new P.Circle({x,y},r));it.area+=PI*r*r}if(K.poly){S.push(new P.Polygon(K.poly.map(([x,y])=>({x,y}))));it.area+=3.2}}
  else{S.push(new P.Box(it.w/2,it.h/2));it.area=it.w*it.h}
  for(const s of S)it.fx.push(it.body.createFixture({shape:s,density:KG(K.lb)/it.area,friction:K.slick===S.indexOf(s)?0:K.mat==='fabric'||K.mat==='carton'?.7:.5,restitution:K.bounce&&!it.stage?K.bounce:K.mat==='rubber'&&!it.flat?.74:K.mat==='fabric'?.08:.02}));
}
function box(it){let x0=99,x1=-99,y0=99,y1=-99;for(const f of it.fx){const a=f.getAABB(0);const s=f.getShape(),bb={lowerBound:{x:0,y:0},upperBound:{x:0,y:0}};const aa=new P.AABB();s.computeAABB(aa,it.body.getTransform(),0);x0=min(x0,aa.lowerBound.x);x1=max(x1,aa.upperBound.x);y0=min(y0,aa.lowerBound.y);y1=max(y1,aa.upperBound.y)}return {x0,x1,y0,y1}}
function makeItem(k,x,y,ang=0){
  const K=KIND[k],it={k,K,w:K.w,h:K.h,stage:0,cost:0,fx:[],sum:0,load:0,over:0,mode:'rest',sq:0,sv:0,va:ang};
  it.g=buildItem(k);it.in=it.g;const o=new THREE.Group();o.add(it.g);it.g=o;it.inner=it.in;scene.add(o);
  it.body=world.createBody({type:'dynamic',position:{x,y},angle:ang,angularDamping:K.roll?.3:1.2,linearDamping:.05});it.body.it=it;shapeUp(it);items.push(it);
  if(K.pull)it.dr=it.inner.userData.goods.map(s=>{ // real drawers on real runners
    const at=it.body.getWorldPoint({x:s.position.x,y:s.position.y}),w=K.w-.34,h=(K.h-.5)/4-.1,b=world.createBody({type:'dynamic',position:at,angle:ang});b.own=it;b.part=true;
    b.createFixture({shape:new P.Box(w/2,h/2),density:7/(w*h),friction:.4,restitution:0});
    const z=s.position.z;it.inner.remove(s);s.position.set(0,0,z);scene.add(s);
    const j=world.createJoint(new P.PrismaticJoint({enableLimit:true,lowerTranslation:0,upperTranslation:K.pull,enableMotor:true,motorSpeed:0,maxMotorForce:7*GRAVITY*.45},it.body,b,at,it.body.getWorldVector({x:1,y:0})));
    return {body:b,g:s,j}});
  return it;
}
const areaOf=K=>K.fix?K.fix.reduce((s,f)=>s+f[2]*f[3],0):K.circ?K.circ.reduce((s,c)=>s+PI*c[2]*c[2],0)+(K.poly?3.2:0):K.w*K.h;
function packHome(){ // choose the household: weighted toward cartons, big pieces usually come out first
  const need=homeOf(level)[1]*W*H,cnt={},list=[];let sum=0,pool=[];
  for(const k in KIND)for(let i=0;i<round(KIND[k].wt*4);i++)pool.push(k);
  for(let i=0;i<900&&sum<need;i++){const k=pool[random()*pool.length|0];if((cnt[k]||0)>=(LIMIT[k]||1))continue;cnt[k]=(cnt[k]||0)+1;list.push(k);sum+=areaOf(KIND[k])}
  return list.map(k=>({k,o:random()-areaOf(KIND[k])/22})).sort((a,b)=>b.o-a.o).map(q=>q.k); // taken from the end
}
function spawn(){
  const k=bag.pop();nextK=bag[bag.length-1]||'';
  $('next').classList.toggle('last',!nextK);if(nextK){$('nimg').src=thumb(nextK);$('nimg').alt=KIND[nextK].name}
  const K=KIND[k];tx=clamp(guy.x,-W/2+K.w/2+.1,W/2-K.w/2-.1);
  const it=act=makeItem(k,tx,H+.35+K.h/2);it.mode='hold';it.t=0;it.body.setGravityScale(0);it.body.setFixedRotation(true);it.body.setBullet(true);hud();
}
function tick(dt){
  T+=dt;const a=act;
  if(a&&state==='play'){
    const p=a.body.getPosition(),v=a.body.getLinearVelocity();a.t+=dt;
    if(a.mode==='hold'&&a.t>.55)a.mode='lower';
    if(a.mode==='hold'||a.mode==='lower'){
      const bb=box(a),l=p.x-bb.x0,r=bb.x1-p.x;tx=clamp(tx,-W/2+l+.03,W/2-r-.03);
      let vx=clamp((tx-p.x)*14,-17,17);
      for(let ce=a.body.getContactList();ce;ce=ce.next){const c=ce.contact;if(!c.isTouching()||!ce.other.it)continue;const n=c.getWorldManifold(null)?.normal;if(!n)continue;const nx=c.getFixtureA().getBody()===a.body?n.x:-n.x;if(abs(nx)>.5&&sign(nx)===sign(vx))vx=0}
      a.body.setLinearVelocity({x:vx,y:a.mode==='hold'?0:-min(LOWER_MAX,LOWER_START+LOWER_ADD*stats.n)});a.body.setAngularVelocity(0);a.body.setAwake(true);
    }
  }
  world.step(dt,12,8);
  // Wedged: nothing is under it, but it has stopped moving down. That counts as landed too.
  if(a&&state==='play'&&a.mode!=='hold'){const y=a.body.getPosition().y;if(a.lowY===undefined||y<a.lowY-.12){a.lowY=y;a.stuck=0}else if((a.stuck+=dt)>.35)a.land=true}
  if(a&&a.land){a.land=false;a.mode='rest';a.body.setGravityScale(1);a.body.setFixedRotation(false);a.body.setBullet(false);a.landT=T;a.calm=0;a.sv-=2.2;act=null;last=a;if(state==='play')play('thud',.35);
    if(a.K.scoot){const p=a.body.getPosition().x,d=abs(p)>W/2-2?-sign(p):random()<.5?-1:1;a.body.setLinearVelocity({x:d*(5+random()*3),y:0})}
    if(a.K.bean)a.squish=.001}
  spills(dt);beans(dt);
  // weight on top
  winT+=dt;
  if(winT>=.1){for(const it of items){if(it.awake||it.sum){it.load=it.load*.45+.55*it.sum/winT/GRAVITY}it.sum=0;it.awake=0;
      const cap=it.K.cap*STURDY*(it.stage?1.8:1);
      if(it.stage<2&&it!==act&&it.load>cap){it.over+=winT;if(it.over>.35){it.over=0;const q=it.body.getPosition();queue.push({it,to:it.stage+1,x:q.x,y:q.y,why:'too much weight on top'})}}
      else{it.over=max(0,it.over-winT);if(!it.warn&&!it.stage&&state==='play'&&it.load>cap*.78&&it.load<cap){it.warn=1;it.sv+=1.2;play('creak');pop('Creak…',it.body.getPosition().x,it.body.getPosition().y,1)}}}winT=0}
  let loud=null;for(const q of queue){if(q.boing){if(state==='play')play('boing',clamp(q.boing/16,.3,1))}else if(q.snd){if(!loud||q.v*q.m>loud.v*loud.m)loud=q}else hurt(q)}queue=[];
  if(loud&&state==='play'){const f=clamp(loud.v*Math.sqrt(loud.m)/240,.15,1);play(loud.metal?'clank':'thud',f);if(loud.metal)play('thud',f*.7);if(!calmMotion)shake=max(shake,f*.4)}
  if(last&&state==='play')settle(dt);
}
/* ---------- Spilling: tip it over, or break it, and everything inside comes out ---------- */
let loose=[];
function spills(dt){
  for(const it of items){
    const tp=it.K.tip;if(tp&&!it.tipped&&(it.stage||Math.acos(clamp(cos(it.body.getAngle()),-1,1))>tp.at)){it.tipped=true;tp.act==='flood'?flood(it):splat(it)}
    if(it.dr&&!it.opened&&it.dr.some(d=>d.j.getJointTranslation()>.7)){it.opened=true;const p=it.body.getPosition();if(state==='play'){pop('Drawers!',p.x,p.y+1,1);play('wood');stats.spills=(stats.spills||0)+1}}
    const S=it.K.spill;if(!S)continue;
    if(!it.spilled){if(Math.acos(clamp(cos(it.body.getAngle()),-1,1))<S.at&&!it.stage)continue;
      it.spilled=true;it.out=0;it.wait=.05;if(S.fix!==undefined)shapeUp(it);play('spill');const p=it.body.getPosition();if(state==='play'){pop(S.say,p.x,p.y+1,1);mood('ouch',.9);stats.spills=(stats.spills||0)+1}}
    if(it.out<S.parts.length&&(it.wait-=dt)<=0){it.wait=.075;toss(it,S.parts[it.out],it.out);it.out++}
  }
}
function flood(it){ // the water goes down, and cardboard hates water
  const b=box(it),p=it.body.getPosition();if(it.inner.userData.water)it.inner.userData.water.visible=false;
  for(const q of [-.8,0,.8])burst('water',p.x+q,p.y,.6);play('water');if(state==='play'){pop('Splash!',p.x,p.y+1,1);mood('ouch',1);stats.spills=(stats.spills||0)+1}
  for(const o of items){if(o===act||o.K.mat!=='carton'||o.stage>1)continue;const q=box(o);if(q.x1>b.x0-1.4&&q.x0<b.x1+1.4&&q.y0<b.y0+.3){o.word='Soaked';queue.push({it:o,to:o.stage+1,x:(q.x0+q.x1)/2,y:q.y1,why:'under the fish tank'})}}
}
function splat(it){ // stains whatever is close by
  const p=it.body.getPosition(),c=it.inner.userData.paint;BIT.paint=[40,[c,c,'#ffffff'],[.14,.14,.14],9];burst('paint',p.x,p.y,1,1);play('splat');
  if(state==='play'){pop('Splat!',p.x,p.y+1,1);mood('ouch',1);stats.spills=(stats.spills||0)+1}
  const near=items.filter(o=>o!==it&&!o.stain).map(o=>{const b=box(o);return {o,x:clamp(p.x,b.x0,b.x1),y:clamp(p.y,b.y0,b.y1)}}).map(q=>({...q,d:hypot(q.x-p.x,q.y-p.y)})).filter(q=>q.d<2.6).sort((a,b)=>a.d-b.d).slice(0,3);
  for(const q of [...near,{o:it,x:p.x,y:p.y}]){const m=decal(q.o,'paint',q.x,q.y,2);if(m){m.material=m.material.clone();m.material.color.set(c)}if(q.o===it)continue;q.o.stain=30;if(state==='play'){stats.dmg+=30;hud()}}
}
function beans(dt){ // after landing, the bean bag spreads out to fill the gap it is in
  for(const it of items){if(!it.squish)continue;
    const p=it.body.getPosition();
    if(it.squish===.001){const b=box(it),reach=d=>{let g=3;for(const t of [.12,.5,.85]){const y=b.y0+(b.y1-b.y0)*t;world.rayCast({x:p.x,y},{x:p.x+d*5,y},(f,q,n,fr)=>{const o=f.getBody();if(o===it.body||(o.own&&!o.part))return -1;g=min(g,abs(q.x-p.x));return fr})}return g};
      const l=reach(-1),r=reach(1),w0=b.x1-b.x0,h0=b.y1-b.y0,A=w0*h0,w1=clamp(l+r-.04,min(w0,1.6),4.4),cw=max(w0,w1);
      it.w=w0;it.h=h0;const flip=abs(cos(it.body.getAngle()))<.7;if(flip)it.inner.scale.set(1,1,1);
      it.body.setTransform({x:p.x,y:(b.y0+b.y1)/2},0);it.body.setFixedRotation(true);it.sqz={w0,w1:cw,A,x0:p.x,x1:clamp(p.x+(r-l)/2,p.x-(cw-w0)/2-.02,p.x+(cw-w0)/2+.02),y0:b.y0};shapeUp(it);if(state==='play')play('squish')}
    it.squish+=dt;const q=it.sqz,t=min(1,it.squish/.4),e=t*t*(3-2*t),w=q.w0+(q.w1-q.w0)*e,ow=it.w,oh=it.h;
    if((it.n=(it.n||0)+1)%4===0||t>=1){it.w=w;it.h=max(.95,q.A/w);const c=it.body.getPosition();shapeUp(it);it.body.setTransform({x:c.x+(q.x1-q.x0)*((w-ow)/max(.001,q.w1-q.w0)),y:c.y-(oh-it.h)/2},0);it.body.setAwake(true)}
    it.inner.scale.set(it.w/it.K.w,it.h/it.K.h,1);
    if(t>=1){it.squish=0;it.body.setFixedRotation(false)}
  }
}
function toss(it,k,i){
  const S=it.K.spill,L=LOOSE(k),b=it.body,a=b.getAngle(),good=it.inner.userData.goods[i],ux=-sin(a),uy=cos(a);if(good)good.visible=false;
  const half=L.r||L.box[0][3]/2,at=S.mouth!==undefined?b.getWorldPoint({x:(random()-.5)*.4,y:S.mouth+(k[0]==='c'?.7:.15)}):b.getWorldPoint({x:good.position.x,y:good.position.y});
  const ex=L.r||max(.25,abs(ux)*half+.15),ey=L.r||max(.25,abs(uy)*half+.15),v=b.getLinearVelocity(),go=S.mouth!==undefined?4.5:1.2;
  const body=world.createBody({type:'dynamic',position:{x:clamp(at.x,-W/2+ex+.04,W/2-ex-.04),y:max(at.y,ey+.04)},angle:a,angularDamping:L.r?.3:.8});body.own=it;
  const shapes=L.r?[new P.Circle(L.r)]:L.box.map(([x,y,w,h])=>new P.Box(w/2,h/2,{x,y},0)),area=L.r?PI*L.r*L.r:L.box.reduce((s,q)=>s+q[2]*q[3],0);
  for(const s of shapes)body.createFixture({shape:s,density:L.lb/area,friction:.4,restitution:L.bounce||.1});
  body.setLinearVelocity({x:v.x*.5+ux*go*(.7+random()*.6)+(random()-.5)*2,y:v.y*.5+uy*go*.6+(S.mouth!==undefined?1:0)});body.setAngularVelocity((random()-.5)*5);
  const z=S.mouth!==undefined?-.3+random()*1.2:it.K.d/2+.1+random()*.4;L.g.position.z=z;scene.add(L.g);loose.push({body,g:L.g});
}

let last=null;
function settle(dt){
  let still=true;for(const it of items){const v=it.body.getLinearVelocity();if(it!==act&&it.body.isAwake()&&(hypot(v.x,v.y)>.3||abs(it.body.getAngularVelocity())>.25)){still=false;break}}
  last.calm=still?last.calm+dt:0;const since=T-last.landT;if(last.squish)return;
  if(since<.35||(last.calm<.18&&since<2.6))return;
  const it=last,out=items.filter(o=>box(o).y1>H+.06);last=null;
  if(out.length){for(const o of out){o.in_=false;if(o!==it)stats.n--;bag.push(o.k)}hud();return finish()}
  it.in_=true;stats.n++;hud();play('cash',.5);
  const q=it.body.getPosition();
  if(snug(it)){stats.snug++;pop('Snug fit!',q.x,q.y,2);mood('yay',.7)}else pop('+'+max(1,round(it.area/(W*H)*100))+'% full',q.x,q.y,2);
  say('itemPacked',{itemsPacked:stats.n,efficiency:fillPct(),elapsedSeconds:round(T-stats.t0)});
  bag.length?spawn():finish();
}
function snug(it){ // touching, or nearly, on both sides
  const b=box(it),gap=(x,d)=>{let g=9;for(const t of [.3,.55,.8]){const y=b.y0+(b.y1-b.y0)*t;world.rayCast({x,y},{x:x+d*3,y},(f,p,n,fr)=>{if(f.getBody()===it.body||f.getBody().own===it)return -1;g=min(g,abs(p.x-x));return fr})}return g};
  return b.x1-b.x0<W*.9&&gap(b.x0+.05,-1)<.5&&gap(b.x1-.05,1)<.5;
}
const fillPct=()=>round(items.reduce((s,i)=>s+(i.in_?i.area:0),0)/(W*H)*100);

/* ---------- Damage ---------- */
const ray=new THREE.Raycaster();
function decal(it,kind,x,y,size){
  const o=it.inner;it.g.updateMatrixWorld(true);
  const bb=box(it),tries=[[clamp(x,bb.x0+.3,bb.x1-.3),clamp(y,bb.y0+.35,bb.y1-.35)]];for(let i=0;i<7;i++)tries.push([bb.x0+(bb.x1-bb.x0)*(.25+random()*.5),bb.y0+(bb.y1-bb.y0)*(.25+random()*.5)]);
  for(const [px,py] of tries){ray.set(V(px,py,12),V(0,0,-1));const h=ray.intersectObject(o,true).filter(q=>!q.object.userData.mark&&q.face&&q.face.normal.z>-2)[0];if(!h)continue;
    const s=min(size,min(bb.x1-bb.x0,bb.y1-bb.y0)*.85),m=new THREE.Mesh(new THREE.PlaneGeometry(s,s),markTex(kind));m.userData.mark=1;const q=it.g.worldToLocal(h.point.clone());
    const hw=it.w/2-s*.42,hh=it.h/2-s*.42;m.position.set(hw>0?clamp(q.x,-hw,hw):0,hh>0?clamp(q.y,-hh,hh):0,q.z+.045);m.rotation.z=(random()-.5)*(kind==='tear'?.5:1.2);it.inner.add(m);return m}
}
function hurt({it,to,x,y,why}){
  if(to<=it.stage||(state!=='play'&&state!=='demo'))return;
  if(it.K.mat==='rubber')to=2;
  const from=it.stage;it.stage=to;it.cool=T+.5;it.why=why;const K=it.K,mt=K.mat,old=it.cost;it.cost=K.price[to-1];
  const d=it.cost-old,word=it.k==='ward'||mt!=='carton'?HURT[mt][to-1]:HURT.carton[to-1],p=it.body.getPosition();
  const zf=K.d/2+.1;
  if(mt==='carton'){
    const c=abs(cos(it.body.getAngle()))>.7?1:0,r=SQUASH[to]/SQUASH[from],o=c?it.h:it.w,nw=o*r;if(c)it.h=nw;else it.w=nw;
    shapeUp(it);it.body.setPosition({x:p.x,y:p.y-(o-nw)/2});crumple(it.inner,it.w,it.h,to,c);it.sv-=3;
    for(const o of items)o.body.setAwake(true);
  }
  if(mt==='spring'){const n=it.inner.userData.net;if(to>1){it.inner.scale.y=.6;n.visible=false}else{n.rotation.z=.16;n.position.y-=.18}for(const f of it.fx)f.setRestitution(.1)}
  if(mt==='rubber'){const y0=box(it).y0;it.flat=true;shapeUp(it);it.body.setTransform({x:p.x,y:y0+.13},0);it.body.setAngularVelocity(0);it.inner.scale.set(.88,.1,.8);it.inner.rotation.set(0,0,0);for(const o of items)o.body.setAwake(true)}
  if(mt==='wood'){if(from<1)decal(it,'scratch',x,y,1.7);if(to>1){decal(it,'split',x,y,2.3);const L=it.inner.userData.leg;
    if(L&&K.legFix){it.legOff=true;L.visible=false;shapeUp(it);burst('wood',p.x+1.5,p.y-.4,.9);it.body.setAwake(true)}else if(L){L.rotation.z=.5;L.position.x=.5}}}
  if(mt==='fabric'){const n=to-from;for(let i=0;i<n+(to>1?1:0);i++){const m=decal(it,'tear',x+(i?(random()-.5)*2.5:0),y,1.5+to*.25);if(m)for(let j=0;j<5;j++){const s=new THREE.Mesh(puff,mat('#fffaf0',{r:1}));s.castShadow=true;s.userData.mark=1;s.scale.setScalar(.11+random()*.1);s.position.set(m.position.x+(random()-.5)*.75,m.position.y+(random()-.5)*.2,m.position.z+.05);it.inner.add(s)}}}
  if(mt==='glass'){const G=K.glass;it.inner.children.filter(o=>o.userData.mark).forEach(o=>it.inner.remove(o));const s=to>1?max(G[2],G[3]):min(G[2],G[3]);const m=new THREE.Mesh(new THREE.PlaneGeometry(to>1?G[2]:s,to>1?G[3]:s),markTex(to>1?'shatter':'crack'));m.userData.mark=1;m.position.set(G[0]+(to>1?0:(random()-.5)*(G[2]-s)),G[1]+(to>1?0:(random()-.5)*(G[3]-s)),G[4]+.02);it.inner.add(m)}
  if(mt==='metal'){if(it.inner.userData.wheel){const w=it.inner.userData.wheel;w.scale.x=to>1?.55:.78;w.rotation.y=to>1?.9:.5;w.rotation.z=.4}else{decal(it,'dent',x,y,1.5);if(to>1){decal(it,'dent',x+.6,y-.5,1.9);it.inner.scale.set(1,.965,1);it.inner.rotation.z=.03}}}
  if(it.inner.userData.bend){it.inner.userData.bend.rotation.z=to>1?-.75:-.3}else if(mt==='plastic')decal(it,'split',x,y,1.3);
  if(it.inner.userData.leaves){const f=it.inner.userData.leaves;f.rotation.z=to>1?1.2:.55;f.scale.set(1,to>1?.5:.8,1);if(to>1)decal(it,'split',p.x,p.y-.9,.9)}
  burst(mt,clamp(x,-W/2,W/2),y,zf,to>1?1.4:.8);play(mt);
  if(state==='play'){stats.dmg+=d;hud();pop(`${it.word||word}! ${money(d)}`,clamp(p.x,-W/2+1.6,W/2-1.6),clamp(p.y+.6,1,H+1));mood('ouch',1.2);if(!calmMotion)shake=max(shake,to*.22);try{navigator.vibrate?.(to*35)}catch{}}
}
const puff=new THREE.IcosahedronGeometry(1,1);

/* ---------- Screen text ---------- */
function pop(t,x,y,soft){if(state!=='play')return;const d=document.createElement('div');d.textContent=t;if(soft)d.className=soft===2?'good':'soft';const v=V(x,y,2).project(cam);d.style.left=clamp((v.x+1)/2*innerWidth,90,innerWidth-90)+'px';d.style.top=(1-v.y)/2*innerHeight+'px';let top=parseFloat(d.style.top),L=parseFloat(d.style.left);for(const o of [...$('pops').children].reverse())if(abs(o.L-L)<170&&abs(o.T-top)<36)top=o.T-38;top=max(104,top);d.T=top;d.L=L;d.style.top=top+'px';$('pops').append(d);setTimeout(()=>d.remove(),1600)}
function hud(){
  const f=fillPct(),up=bag.length+(act?1:0),rest=(bag.reduce((t,k)=>t+areaOf(KIND[k]),0)+(act?areaOf(act.K):0))/(W*H)*100;
  $('full').textContent=f+'%';$('left').textContent=up;$('dmg').textContent=money(stats.dmg);$('bar').style.width=f+'%';$('need').style.width=min(100,f+rest)+'%';
}
const thumbs={};
function thumb(k){
  if(thumbs[k])return thumbs[k];
  const K=KIND[k],s=new THREE.Scene(),c=new THREE.PerspectiveCamera(24,1.36,.1,80),g=buildItem(k),sz=R.getSize(new THREE.Vector2()),pr=R.getPixelRatio();
  s.environment=scene.environment;s.background=new THREE.Color('#f3dfc6');const l=new THREE.DirectionalLight('#fff',2.2);l.position.set(-3,6,8);s.add(g,l,new THREE.HemisphereLight('#fff','#a87a66',.8));
  const q=max(K.h*1.12,K.w*.86)*2.75;c.position.set(q*.3,q*.16,q);c.lookAt(0,0,0);
  R.setPixelRatio(1);R.setSize(228,168,false);R.render(s,c);thumbs[k]=R.domElement.toDataURL('image/png');R.setPixelRatio(pr);R.setSize(sz.x,sz.y,false);return thumbs[k];
}

/* ---------- Round ---------- */
function clear(){for(const it of items)for(const d of it.dr||[]){scene.remove(d.g);world.destroyBody(d.body)}for(const l of loose){scene.remove(l.g);world.destroyBody(l.body)}loose=[];for(const it of items){scene.remove(it.g);world.destroyBody(it.body)}items=[];act=last=null;queue=[]}
function ready(){state='play';door.visible=false;guy.x=0;mood('',0);for(const i of ['intro','full1','end'])$(i).hidden=true;$('hud').hidden=$('pad').hidden=false}
function start(){
  wake();clear();bag=packHome();stats={n:0,dmg:0,t0:T,turns:0,drops:0,snug:0,trucks:[],bill:[],total:bag.length,home:homeOf(level)[0]};
  ready();spawn();pop(`${stats.home}: ${stats.total} things, one truck`,0,H*.55,1);say('gameStart',{});
}
let doorT=0;
function finish(){
  state='closing';act=null;stats.trucks.push(fillPct());
  for(const i of items){if(i.cost)stats.bill.push({label:`${i.word||HURT[i.K.mat][i.stage-1]} ${low(i.K)}`,reason:i.why,price:i.cost});if(i.stain)stats.bill.push({label:`Painted ${low(i.K)}`,reason:'too close to the paint',price:i.stain})}
  doorT=0;door.visible=true;play('door');mood(bag.length?'ouch':'yay',99);$('pad').hidden=true;
  setTimeout(bag.length?showFull:()=>showEnd(0),1500);
}
function showFull(){ // the truck is full and things are still upstairs
  state='full';const n=bag.length,cost=bag.reduce((t,k)=>t+WORTH(KIND[k]),0),f=stats.trucks[stats.trucks.length-1];
  $('fhead').textContent=`${n} ${n===1?'thing':'things'} still upstairs`;
  $('fnote').textContent=`Truck ${stats.trucks.length} is ${f}% full and it won't take another piece. What now?`;
  const el=$('fitems');el.textContent='';for(const k of [...bag].reverse()){const i=new Image();i.src=thumb(k);i.alt=KIND[k].name;el.append(i)}
  $('trip').textContent=`Make another trip: ${money(TRIP)}`;$('leave').textContent=`Leave ${n===1?'it':'them'} behind: ${money(cost)}`;
  $('full1').hidden=false;$('hud').hidden=true;
}
function nextTrip(){wake();clear();ready();spawn();pop(`Trip ${stats.trucks.length+1}: ${bag.length+1} to go`,0,H*.55,1)}
function showEnd(left){
  state='over';const trips=stats.trucks.length,won=trips===1&&!left,lost=left?bag.reduce((t,k)=>t+WORTH(KIND[k]),0):0,extra=(trips-1)*TRIP,total=stats.dmg+lost+extra,avg=round(stats.trucks.reduce((a,b)=>a+b,0)/trips);
  let best=0;try{best=+localStorage.getItem('ftt3d-onetrip')||0;if(won&&stats.trucks[0]>best)localStorage.setItem('ftt3d-onetrip',best=stats.trucks[0])}catch{}
  $('head').textContent=won?(stats.dmg?'Whole house, one truck!':'Whole house, one truck, not a scratch!'):left?`You left ${bag.length} ${bag.length===1?'thing':'things'} behind`:`It took you ${trips} trips`;
  $('note').textContent=won?`${stats.home}: all ${stats.total} things in, with ${stats.snug} snug fits. Ready for more stuff?`:left?'Pack tighter and everything comes with you.':'Fewer gaps and it all goes in one.';
  const tr=$('trucks');tr.textContent='';stats.trucks.forEach((f,i)=>{const d=document.createElement('div'),a=document.createElement('span'),b=document.createElement('i'),c=document.createElement('b');a.textContent=trips>1?`Truck ${i+1}`:'Space used';b.style.setProperty('--f',f+'%');c.textContent=f+'%';d.append(a,b,c);tr.append(d)});
  const el=$('bill');el.textContent='';const line=(a,b,c)=>{const d=document.createElement('div');d.className=c;for(const t of [a,b]){const s=document.createElement('span');s.textContent=t;d.append(s)}el.append(d)};
  if(extra)line(`${trips-1} extra ${trips===2?'trip':'trips'}`,money(extra),'m');if(lost)line('Replacing what you left',money(lost),'m');
  stats.bill.sort((a,b)=>b.price-a.price);stats.bill.slice(0,5).forEach(i=>line(`${i.label}, ${i.reason}`,money(i.price),'m'));
  const more=stats.bill.slice(5);if(more.length)line(`${more.length} more broken`,money(more.reduce((t,i)=>t+i.price,0)),'m');
  line('What it cost you',money(total),'t');if(best)line('Your fullest one-trip truck',best+'%','');
  $('again').textContent=won?`Next: ${homeOf(level+1)[0].toLowerCase()}`:'Try this home again';
  $('full1').hidden=true;$('end').hidden=false;$('hud').hidden=true;
  say('complete',{items:stats.n,efficiency:avg,trips,leftBehind:left?bag.length:0,home:stats.home,timeSeconds:round(T-stats.t0),rotations:stats.turns,manualDrops:stats.drops,gameOverReason:won?'one_trip':left?'left_behind':'extra_trips',packMode:'diy',damageBill:stats.dmg,damagedItems:stats.bill});
  if(won){level++;saveLevel()}
}
function saveLevel(){try{localStorage.setItem('ftt3d-level',level)}catch{}}
function showIntro(){const [n]=homeOf(level);$('start').textContent='Load the '+n.toLowerCase();$('reset').hidden=!level}

/* ---------- Controls ---------- */
const canMove=()=>state==='play'&&act&&(act.mode==='hold'||act.mode==='lower');
function turn(){
  if(!canMove())return;const b=act.body,o=b.getAngle(),p=b.getPosition(),ox=p.x,oy=p.y,n=o-PI/2;
  const dl=(act.dr||[]).map(d=>({b:d.body,l:b.getLocalPoint(d.body.getPosition())})),carry=()=>dl.forEach(({b:q,l})=>q.setTransform(b.getWorldPoint(l),b.getAngle()));
  b.setTransform({x:ox,y:oy},n);let bb=box(act);const nx=clamp(ox,ox-bb.x0-W/2+.03,W/2-(bb.x1-ox)-.03);
  let y=oy;if(act.mode==='hold')y=oy+(H+.35-bb.y0);b.setTransform({x:nx,y},n);bb=box(act);
  const clash=items.some(i=>{if(i===act)return false;const q=box(i);return q.x0<bb.x1-.05&&q.x1>bb.x0+.05&&q.y0<bb.y1-.05&&q.y1>bb.y0+.05});
  if(clash){b.setTransform({x:ox,y:oy},o);play('no');pop('No room to turn',ox,oy,1);return}
  carry();act.turned=(act.turned||0)+PI/2;tx=nx;stats.turns++;play('turn');
}
function letGo(){if(!canMove())return;const a=act;a.mode='drop';a.body.setGravityScale(1);a.body.setLinearVelocity({x:a.body.getLinearVelocity().x*.15,y:-3});stats.drops++}
const keys={};
function bind(){
  const st=$('stage');let d=null;const perPx=()=>2*view.dist*Math.tan(cam.fov*PI/360)/innerHeight;
  st.addEventListener('pointerdown',e=>{d={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),far:0};try{st.setPointerCapture(e.pointerId)}catch{}});
  st.addEventListener('pointermove',e=>{if(!d)return;if(canMove())tx+=(e.clientX-d.x)*perPx()*1.25;d.far=max(d.far,hypot(e.clientX-d.x0,e.clientY-d.y0));d.x=e.clientX;d.y=e.clientY});
  st.addEventListener('pointerup',e=>{if(!d)return;const ms=performance.now()-d.t,dy=e.clientY-d.y0,dx=abs(e.clientX-d.x0);if(d.far<10&&ms<350)turn();else if(dy>70&&dy>dx*1.8&&ms<450)letGo();d=null});
  st.addEventListener('pointercancel',()=>d=null);
  $('turn').onclick=turn;$('go').onclick=letGo;$('start').onclick=$('again').onclick=start;$('trip').onclick=nextTrip;$('leave').onclick=()=>showEnd(1);$('reset').onclick=()=>{level=0;saveLevel();showIntro()};
  $('snd').onclick=()=>{soundOn=!soundOn;$('snd').setAttribute('aria-pressed',soundOn);$('wav').style.opacity=soundOn?1:0;wake()};
  addEventListener('keydown',e=>{const k=e.key;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(k)&&state==='play'){e.preventDefault();if(e.target.blur&&e.target!==document.body)e.target.blur()}keys[k]=1;if(e.repeat)return;if(k==='ArrowUp')turn();if(k==='ArrowDown'||k===' ')letGo()});
  addEventListener('keyup',e=>{keys[e.key]=0});
}

/* ---------- Landing guide ---------- */
let guide;
function setupGuide(){guide=new THREE.Mesh(new THREE.BoxGeometry(1,1,.02),new THREE.MeshBasicMaterial({color:'#fff6ea',transparent:true,opacity:.3,depthWrite:false}));guide.edge=new THREE.Mesh(new THREE.BoxGeometry(1,.09,2.2),new THREE.MeshBasicMaterial({color:'#c81f2b'}));scene.add(guide,guide.edge)}
function moveGuide(){
  const on=canMove();guide.visible=guide.edge.visible=!!on;if(!on)return;
  const b=box(act),w=b.x1-b.x0;let y=0;for(let i=0;i<=10;i++){const x=b.x0+.06+(w-.12)*i/10;world.rayCast({x,y:b.y0+.02},{x,y:-.1},(f,p,n,fr)=>{const o=f.getBody();if(o===act.body||o.own===act||(!o.it&&!o.own&&p.y>.1))return -1;y=max(y,p.y);return fr})}
  y=min(y,b.y0);guide.position.set((b.x0+b.x1)/2,(b.y0+y)/2,-1.9);guide.scale.set(w,max(.01,b.y0-y),1);guide.edge.position.set((b.x0+b.x1)/2,y+.05,0);guide.edge.scale.x=w;
}

/* ---------- Frame ---------- */
function slosh(it,dt){ // keeps the water level while the tank moves
  const w=it.inner.userData.water;if(!w||!w.visible)return;const v=it.body.getLinearVelocity(),a=(v.x-(it.pv||0))/max(dt,.008);it.pv=v.x;
  const tilt=-(it.body.getAngle()+(it.turned||0));it.ws=(it.ws||0)+((clamp(sin(tilt),-.6,.6)-(it.wa||0))*90-(it.ws||0)*2.2-clamp(a,-40,40)*.35)*dt;it.wa=clamp((it.wa||0)+it.ws*dt,-.55,.55);
  const p=w.geometry.attributes.position;for(let i=0;i<p.count;i++)if(i>=0){const x=p.getX(i);if(w.userData.top===undefined)w.userData.top=[...Array(p.count).keys()].map(j=>p.getY(j)>0);if(w.userData.top[i])p.setY(i,clamp(.42+x*it.wa+sin(x*4+T*3)*.02,-.7,.86));else p.setY(i,-.74)}p.needsUpdate=true;
}
let lt=0;
function frame(t){
  requestAnimationFrame(frame);const dt=min(.05,(t-lt)/1000||.016);lt=t;
  if(canMove()){if(keys.ArrowLeft)tx-=9*dt;if(keys.ArrowRight)tx+=9*dt}
  acc+=dt;let n=0;while(acc>=1/120&&n++<7){tick(1/120);acc-=1/120}if(n>7)acc=0;
  paint(dt);
}
function paint(dt){
  for(const it of items){
    const p=it.body.getPosition();it.g.position.set(p.x,p.y,0);
    if(it.turned){it.turned*=Math.exp(-dt*20);if(it.turned<.01)it.turned=0}
    it.g.rotation.z=it.body.getAngle()+(it.turned||0);
    const soft=it.K.mat==='rubber'?(it.flat?0:1.6):it.K.mat==='fabric'?1.5:it.K.mat==='carton'?.9:.35;it.sv+=(-it.sq*260-it.sv*13)*dt;it.sq+=it.sv*dt;const q=clamp(it.sq*soft,-.16,.1),up=abs(cos(it.body.getAngle()))>.7;
    it.g.scale.set(1+(up?-q*.6:q),1+(up?q:-q*.6),1);if(q&&up)it.g.position.y+=q*it.h/2;
  }
  for(const it of items){slosh(it,dt);for(const d of it.dr||[]){const p=d.body.getPosition();d.g.position.x=p.x;d.g.position.y=p.y;d.g.rotation.z=d.body.getAngle()+(it.turned||0);if(it.turned){const c=it.body.getPosition(),x=p.x-c.x,y=p.y-c.y,k=it.turned;d.g.position.x=c.x+x*cos(k)-y*sin(k);d.g.position.y=c.y+x*sin(k)+y*cos(k)}}}
  for(const l of loose){const p=l.body.getPosition();l.g.position.x=p.x;l.g.position.y=p.y;l.g.rotation.z=l.body.getAngle()}
  moveGuy(dt);moveBits(dt);moveGuide();
  if(door.visible){doorT=min(1,doorT+dt*1.5);const h=H*doorT*doorT;door.scale.y=max(.01,h);door.position.y=H-h/2}
  shake=max(0,shake-dt*1.3);const s=shake*shake*2.4,ax=(act?act.body.getPosition().x:0)*.32;view.x=(view.x||0)+(ax-(view.x||0))*min(1,dt*3);
  cam.position.set(view.x+(random()-.5)*s,view.y+4.2+(random()-.5)*s,view.dist);cam.lookAt(view.x*.25,view.y,0);
  R.render(scene,cam);
}
function demo(){ // a loaded truck behind the title
  state='demo';[['fridge',-5.8,2.9],['couch',-.6,1.5],['dresser',-1.2,4.3],['washer',-5.9,7.4],['ward',6.3,2.1],['tv',-1.3,7.1],['small',-5.8,9.8],['plant',6.2,5.6],['love',3.2,5.6]].forEach(([k,x,y])=>makeItem(k,x,y));
  for(let i=0;i<260;i++)tick(1/120);
  const c=makeItem('dish',4,2);for(let i=0;i<200;i++)tick(1/120);guy.x=2.4;state='intro';
}
async function boot(){
  if(!window.THREE||!window.planck){$('wait').textContent='The game files did not load. Check your connection and reload.';return}
  const L=new THREE.TextureLoader();
  await Promise.all([...['wood','cardboard','fabric','metal'].map(n=>L.loadAsync(`tex/${n}.jpg`).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;TEX[n]=t})),
    Promise.race([Promise.all([document.fonts.load('40px "Permanent Marker"'),document.fonts.load('900 40px Archivo')]),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})]);
  setupScene();fit();buildWorld();setupBits();buildGuy();setupWorld();setupGuide();bind();demo();
  try{level=clamp(+localStorage.getItem('ftt3d-level')|0,0,12)}catch{}showIntro();$('wait').remove();$('intro').hidden=false;requestAnimationFrame(frame);
}
window.game={get items(){return items},get act(){return act},get state(){return state},get stats(){return stats},start,turn,letGo,tick,paint,box,hurt:q=>hurt(q),setX:x=>tx=x,make:makeItem,clear,fillPct,H,W,set state(s){state=s},get bag(){return bag},get loose(){return loose},set level(l){level=l},get level(){return level},nextTrip,leave:()=>showEnd(1),cam:()=>cam,info:()=>R.info.render};
boot().catch(e=>{console.error(e);$('wait').textContent='Something went wrong starting the game. Please reload.'});
}
