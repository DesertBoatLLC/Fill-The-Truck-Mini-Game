{
/* ============================================================
   TUNING: change these numbers to change how the game feels
   ============================================================ */
const W=12.6, H=12.6;             // inside of the truck: width and load-line height, in feet
const LOWER_START=2.3, LOWER_ADD=.1, LOWER_MAX=4.5;   // lowering speed, and how much faster each item gets
const GRAVITY=26;
const STURDY=1.6;                 // raises or lowers how much weight everything can carry
const SAVED=c=>Math.round((30+c*1.6)/5)*5;            // dollars "saved" per item, from its cubic feet
// How hard each material hits
const HARD={metal:1.5,wood:1,glass:.7,ceramic:.8,plastic:.55,carton:.42,fabric:.18,floor:.8};
// How hard a hit each material takes: [first damage, second damage]
const TOUGH={metal:[150,340],wood:[115,260],fabric:[105,250],glass:[38,65],ceramic:[40,75],plastic:[110,230],carton:[92,200]};
const FRAIL={dish:.55,lamp:.4,bike:.45,clock:.7,piano:1.1};   // exceptions: lower breaks easier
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
  sun=new THREE.DirectionalLight('#fff0d8',2.5);sun.position.set(-4.5,24,25);sun.target.position.set(0,5,0);sun.castShadow=true;
  sun.shadow.mapSize.set(innerWidth<700?1024:2048,innerWidth<700?1024:2048);Object.assign(sun.shadow.camera,{left:-14,right:14,top:16,bottom:-14,near:5,far:66});sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;sun.shadow.radius=4;
  scene.add(sun,sun.target,new THREE.HemisphereLight('#ffe9d2','#8a5a52',.75));
  addEventListener('resize',fit);
}
function fit(){
  const w=innerWidth,h=innerHeight;if(!w||!h)return;
  R.setSize(w,h,false);cam.aspect=w/h;
  const top=84,bot=78,free=max(.4,1-(top+bot)/h),t=Math.tan(cam.fov*PI/360);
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
  // plank the mover walks on
  B(T,W+2.4,.22,1.5,mat('#e0a868',{t:'wood',r:.8}),0,H+.3,-2.6,.03);
  // roll-up door
  door=add(T,new THREE.BoxGeometry(W+.1,1,.16),trim,0,H,2.42);keep(door);door.visible=false;
  const ribs=new THREE.Group();door.add(ribs);for(let i=0;i<9;i++)add(ribs,new THREE.BoxGeometry(W+.1,.012,.22),body,0,-.5+(i+.5)/9,0);
  merge(T);scene.add(T);

  const N=new THREE.Group();
  const gr=add(N,new THREE.PlaneGeometry(240,120),mat('#8fae5a',{r:1,e:.3}),0,-3,-30);gr.rotation.x=-PI/2;
  const dr=add(N,new THREE.PlaneGeometry(22,80),mat('#d9b9a4',{r:1,e:.3}),0,-2.98,0);dr.rotation.x=-PI/2;
  const house=(x,z,c,rc)=>{B(N,20,11,14,mat(c,{r:.9}),x,2.5,z,.1);const r=add(N,new THREE.CylinderGeometry(.01,13.5,6.5,4),mat(rc,{r:.9}),x,11.2,z);r.rotation.y=PI/4;r.scale.set(1.15,1,.9);
    for(const o of [-5,5]){B(N,3.2,3.6,.3,mat('#fff6e6'),x+o,4,z+7,.05);B(N,2.7,3.1,.34,mat('#ffcf7a',{r:.2,e:1.3}),x+o,4,z+7.02,.03)}B(N,2.8,6,.3,mat('#a23a34'),x,0,z+7,.05)};
  house(-23,-26,'#f6d9bd','#9c4a48');house(23,-28,'#f0b59a','#6c4358');house(54,-34,'#f7e2c4','#9c4a48');house(-55,-34,'#e9a58d','#6c4358');
  const ball=new THREE.IcosahedronGeometry(1,2);
  for(const [x,z,s] of [[-13,-15,3.2],[13.5,-16,3],[-36,-20,4.4],[37,-22,4.6],[-10.6,-9,1.5],[10.8,-9,1.6],[-46,-24,4]]){if(s>2)C(N,.35,.5,5,mat('#7a4a36',{r:1}),x,-1,z,8);const o=add(N,ball,mat(s>2?'#6d9a4c':'#83ab4f',{r:1,e:.3}),x,s>2?1.5+s*.75:-2,z);o.scale.set(s,s*1.1,s)}
  merge(N);N.traverse(o=>{o.castShadow=false});scene.add(N);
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
      lp.visible=!a.K.fix;lp.position.set(cx,(A.y0+A.y1)/2,0);lp.scale.set(.17,A.y1-A.y0+.07,a.K.d+.09)}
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
  if(n==='turn')hiss(900,1,.14,.09);if(n==='no')tone(150,120,.16,.13,'square');
  if(n==='creak')tone(170,240,.1,.3,'sawtooth');
  if(n==='cash'){tone(880,880,.1,.1);tone(1320,1320,.1,.2,'sine',.08)}
  if(n==='door'){for(let i=0;i<14;i++)hiss(700,1,.22,.05,'bandpass',i*.045);tone(80,40,.6,.3,'sine',.66)}
}

/* ---------- Bits that fly off ---------- */
const BN=260,bits=[];let bitMesh,bi=0;const dm=new THREE.Object3D();
function setupBits(){const g=new THREE.TetrahedronGeometry(1,0);bitMesh=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({roughness:.6,flatShading:true}),BN);bitMesh.frustumCulled=false;
  for(let i=0;i<BN;i++){bits.push({l:0});dm.scale.setScalar(0);dm.updateMatrix();bitMesh.setMatrixAt(i,dm.matrix);bitMesh.setColorAt(i,hexOf('#fff'))}scene.add(bitMesh)}
const BIT={glass:[34,['#e8f6ff','#bfe0ee','#ffffff'],[.13,.15,.03],9],wood:[20,['#e0a868','#8a4a2c','#f3cf9c'],[.05,.3,.05],8],fabric:[24,['#fffaf0','#f4ead9','#ffffff'],[.16,.16,.16],4],carton:[14,['#d6a264','#b98549','#e9d6a8'],[.16,.12,.03],6],metal:[12,['#dfe3e6','#ffd98a','#8f979d'],[.06,.06,.06],10],ceramic:[26,['#c8643a','#3d2617','#4f9a4b'],[.11,.1,.08],6],plastic:[14,['#f5c21a','#2c2d33','#fff0cf'],[.1,.12,.04],7]};
function burst(m,x,y,z,mult=1){const [n,c,s,sp]=BIT[m];for(let i=0;i<n*mult;i++){const a=random()*6.28,v=sp*(.35+random()*.8),b=bits[bi];
  Object.assign(b,{l:1.1+random()*.6,soft:m==='fabric',x:x+(random()-.5)*.7,y:y+(random()-.5)*.5,z:z+random()*.3,vx:cos(a)*v*.7,vy:abs(sin(a))*v+1.5,vz:random()*v*.55,rx:random()*9,ry:random()*9,s:s.map(q=>q*(.6+random()*.9))});
  bitMesh.setColorAt(bi,hexOf(c[random()*c.length|0]));bi=(bi+1)%BN}bitMesh.instanceColor.needsUpdate=true}
function moveBits(dt){for(let i=0;i<BN;i++){const b=bits[i];if(b.l<=0)continue;b.l-=dt;b.vy-=(b.soft?7:24)*dt;if(b.soft){b.vx*=1-dt*2;b.vz*=1-dt*2;b.vy=max(b.vy,-3)}b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;const k=b.l<=0?0:min(1,b.l*2.5);dm.position.set(b.x,b.y,b.z);dm.rotation.set(b.rx+b.l*9,b.ry+b.l*7,0);dm.scale.set(b.s[0]*k,b.s[1]*k,b.s[2]*k);dm.updateMatrix();bitMesh.setMatrixAt(i,dm.matrix)}bitMesh.instanceMatrix.needsUpdate=true}

/* ---------- Physics ---------- */
const P=planck;let world,floorB,items=[],act=null,queue=[],state='intro',T=0,tx=0,nextK='',bag=[],stats={},shake=0,acc=0,winT=0;
const KG=lb=>clamp(lb,12,300);           // keeps a piano from making the physics unstable
function setupWorld(){
  world=new P.World({gravity:{x:0,y:-GRAVITY},allowSleep:true});
  floorB=world.createBody();const e=(x1,y1,x2,y2,f)=>floorB.createFixture({shape:new P.Edge({x:x1,y:y1},{x:x2,y:y2}),friction:f});
  e(-W/2-1,0,W/2+1,0,.8);e(-W/2,-1,-W/2,H+30,.15);e(W/2,-1,W/2,H+30,.15);
  world.on('begin-contact',touch);world.on('post-solve',press);
}
function touch(c){
  const a=c.getFixtureA().getBody(),b=c.getFixtureB().getBody(),m=c.getWorldManifold(null);if(!m||!m.points.length)return;
  const n=m.normal,p=m.points[0],va=a.getLinearVelocityFromWorldPoint(p),vb=b.getLinearVelocityFromWorldPoint(p);
  const v=(va.x-vb.x)*n.x+(va.y-vb.y)*n.y,I=a.it,J=b.it;
  for(const [X,ny] of [[I,n.y],[J,-n.y]])if(X&&X===act&&(X.mode==='lower'||X.mode==='drop')&&ny<-.5)X.land=true;
  if(v<1.2)return;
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
  if(K.fix){K.fix.forEach(([x,y,w,h],i)=>{if(it.legOff&&i===K.legFix)return;S.push(new P.Box(w/2,h/2,{x,y},0));it.area+=w*h})}
  else if(K.circ){for(const [x,y,r] of K.circ){S.push(new P.Circle({x,y},r));it.area+=PI*r*r}S.push(new P.Polygon(K.poly.map(([x,y])=>({x,y}))));it.area+=3.2}
  else{S.push(new P.Box(it.w/2,it.h/2));it.area=it.w*it.h}
  for(const s of S)it.fx.push(it.body.createFixture({shape:s,density:KG(K.lb)/it.area,friction:K.mat==='fabric'||K.mat==='carton'?.7:.5,restitution:K.mat==='fabric'?.08:.02}));
}
function box(it){let x0=99,x1=-99,y0=99,y1=-99;for(const f of it.fx){const a=f.getAABB(0);const s=f.getShape(),bb={lowerBound:{x:0,y:0},upperBound:{x:0,y:0}};const aa=new P.AABB();s.computeAABB(aa,it.body.getTransform(),0);x0=min(x0,aa.lowerBound.x);x1=max(x1,aa.upperBound.x);y0=min(y0,aa.lowerBound.y);y1=max(y1,aa.upperBound.y)}return {x0,x1,y0,y1}}
function makeItem(k,x,y,ang=0){
  const K=KIND[k],it={k,K,w:K.w,h:K.h,stage:0,cost:0,fx:[],sum:0,load:0,over:0,mode:'rest',sq:0,sv:0,va:ang};
  it.g=buildItem(k);it.in=it.g;const o=new THREE.Group();o.add(it.g);it.g=o;it.inner=it.in;scene.add(o);
  it.body=world.createBody({type:'dynamic',position:{x,y},angle:ang,angularDamping:1.2,linearDamping:.05});it.body.it=it;shapeUp(it);items.push(it);return it;
}
function draw1(){ // shuffled bag, weighted toward cartons like a real shipment
  if(!bag.length){for(const k in KIND)for(let i=0;i<round(KIND[k].wt*1.5);i++)bag.push(k);for(let i=bag.length-1;i>0;i--){const j=random()*(i+1)|0;[bag[i],bag[j]]=[bag[j],bag[i]]}}
  let k=bag.pop();if(k===nextK&&bag.length){bag.unshift(k);k=bag.pop()}return k;
}
function spawn(){
  const k=nextK||draw1();nextK=draw1();$('nimg').src=thumb(nextK);$('nimg').alt=KIND[nextK].name;
  const K=KIND[k];tx=clamp(guy.x,-W/2+K.w/2+.1,W/2-K.w/2-.1);
  const it=act=makeItem(k,tx,H+.35+K.h/2);it.mode='hold';it.t=0;it.body.setGravityScale(0);it.body.setFixedRotation(true);it.body.setBullet(true);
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
  if(a&&a.land){a.land=false;a.mode='rest';a.body.setGravityScale(1);a.body.setFixedRotation(false);a.body.setBullet(false);a.landT=T;a.calm=0;a.sv-=2.2;act=null;last=a;if(state==='play')play('thud',.35)}
  // weight on top
  winT+=dt;
  if(winT>=.1){for(const it of items){if(it.awake||it.sum){it.load=it.load*.45+.55*it.sum/winT/GRAVITY}it.sum=0;it.awake=0;
      const cap=it.K.cap*STURDY*(it.stage?1.8:1);
      if(it.stage<2&&it!==act&&it.load>cap){it.over+=winT;if(it.over>.35){it.over=0;const q=it.body.getPosition();queue.push({it,to:it.stage+1,x:q.x,y:q.y,why:'too much weight on top'})}}
      else{it.over=max(0,it.over-winT);if(!it.warn&&!it.stage&&state==='play'&&it.load>cap*.78&&it.load<cap){it.warn=1;it.sv+=1.2;play('creak');pop('Creak…',it.body.getPosition().x,it.body.getPosition().y,1)}}}winT=0}
  let loud=null;for(const q of queue){if(q.snd){if(!loud||q.v*q.m>loud.v*loud.m)loud=q}else hurt(q)}queue=[];
  if(loud&&state==='play'){const f=clamp(loud.v*Math.sqrt(loud.m)/240,.15,1);play(loud.metal?'clank':'thud',f);if(loud.metal)play('thud',f*.7);if(!calmMotion)shake=max(shake,f*.4)}
  if(last&&state==='play')settle(dt);
}
let last=null;
function settle(dt){
  let still=true;for(const it of items){const v=it.body.getLinearVelocity();if(it!==act&&it.body.isAwake()&&(hypot(v.x,v.y)>.3||abs(it.body.getAngularVelocity())>.25)){still=false;break}}
  last.calm=still?last.calm+dt:0;const since=T-last.landT;
  if(since<.35||(last.calm<.18&&since<2.6))return;
  const it=last,hi=items.find(o=>box(o).y1>H+.06);last=null;
  if(hi)return finish(it);
  it.in_=true;const s=SAVED(it.K.w*it.K.h*it.K.d);stats.n++;stats.saved+=s;hud();play('cash',.5);
  say('itemPacked',{itemsPacked:stats.n,efficiency:fillPct(),elapsedSeconds:round(T-stats.t0)});spawn();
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
  const from=it.stage;it.stage=to;it.cool=T+.5;it.why=why;const K=it.K,mt=K.mat,old=it.cost;it.cost=K.price[to-1];
  const d=it.cost-old,word=it.k==='ward'||mt!=='carton'?HURT[mt][to-1]:HURT.carton[to-1],p=it.body.getPosition();
  const zf=K.d/2+.1;
  if(mt==='carton'){
    const c=abs(cos(it.body.getAngle()))>.7?1:0,r=SQUASH[to]/SQUASH[from],o=c?it.h:it.w,nw=o*r;if(c)it.h=nw;else it.w=nw;
    shapeUp(it);it.body.setPosition({x:p.x,y:p.y-(o-nw)/2});crumple(it.inner,it.w,it.h,to,c);it.sv-=3;
    for(const o of items)o.body.setAwake(true);
  }
  if(mt==='wood'){if(from<1)decal(it,'scratch',x,y,1.7);if(to>1){decal(it,'split',x,y,2.3);const L=it.inner.userData.leg;
    if(L&&K.legFix){it.legOff=true;L.visible=false;shapeUp(it);burst('wood',p.x+1.5,p.y-.4,.9);it.body.setAwake(true)}else if(L){L.rotation.z=.5;L.position.x=.5}}}
  if(mt==='fabric'){const n=to-from;for(let i=0;i<n+(to>1?1:0);i++){const m=decal(it,'tear',x+(i?(random()-.5)*2.5:0),y,1.5+to*.25);if(m)for(let j=0;j<5;j++){const s=new THREE.Mesh(puff,mat('#fffaf0',{r:1}));s.castShadow=true;s.userData.mark=1;s.scale.setScalar(.11+random()*.1);s.position.set(m.position.x+(random()-.5)*.75,m.position.y+(random()-.5)*.2,m.position.z+.05);it.inner.add(s)}}}
  if(mt==='glass'){const G=K.glass;it.inner.children.filter(o=>o.userData.mark).forEach(o=>it.inner.remove(o));const s=to>1?max(G[2],G[3]):min(G[2],G[3]);const m=new THREE.Mesh(new THREE.PlaneGeometry(to>1?G[2]:s,to>1?G[3]:s),markTex(to>1?'shatter':'crack'));m.userData.mark=1;m.position.set(G[0]+(to>1?0:(random()-.5)*(G[2]-s)),G[1]+(to>1?0:(random()-.5)*(G[3]-s)),G[4]+.02);it.inner.add(m)}
  if(mt==='metal'){if(it.inner.userData.wheel){const w=it.inner.userData.wheel;w.scale.x=to>1?.55:.78;w.rotation.y=to>1?.9:.5;w.rotation.z=.4}else{decal(it,'dent',x,y,1.5);if(to>1){decal(it,'dent',x+.6,y-.5,1.9);it.inner.scale.set(1,.965,1);it.inner.rotation.z=.03}}}
  if(it.inner.userData.bend){it.inner.userData.bend.rotation.z=to>1?-.75:-.3}else if(mt==='plastic')decal(it,'split',x,y,1.3);
  if(it.inner.userData.leaves){const f=it.inner.userData.leaves;f.rotation.z=to>1?1.2:.55;f.scale.set(1,to>1?.5:.8,1);if(to>1)decal(it,'split',p.x,p.y-.9,.9)}
  burst(mt,clamp(x,-W/2,W/2),y,zf,to>1?1.4:.8);play(mt);
  if(state==='play'){stats.dmg+=d;hud();pop(`${word}! ${money(d)}`,clamp(p.x,-W/2+1.6,W/2-1.6),clamp(p.y+.6,1,H+1));mood('ouch',1.2);if(!calmMotion)shake=max(shake,to*.22);try{navigator.vibrate?.(to*35)}catch{}}
}
const puff=new THREE.IcosahedronGeometry(1,1);

/* ---------- Screen text ---------- */
function pop(t,x,y,soft){if(state!=='play')return;const d=document.createElement('div');d.textContent=t;if(soft)d.className='soft';const v=V(x,y,2).project(cam);d.style.left=clamp((v.x+1)/2*innerWidth,90,innerWidth-90)+'px';d.style.top=(1-v.y)/2*innerHeight+'px';let top=parseFloat(d.style.top),L=parseFloat(d.style.left);for(const o of [...$('pops').children].reverse())if(abs(o.L-L)<170&&abs(o.T-top)<36)top=o.T-38;top=max(104,top);d.T=top;d.L=L;d.style.top=top+'px';$('pops').append(d);setTimeout(()=>d.remove(),1600)}
function hud(){$('sav').textContent=money(stats.saved);$('dmg').textContent=money(stats.dmg);$('full').textContent=fillPct()+'%'}
const thumbs={};
function thumb(k){
  if(thumbs[k])return thumbs[k];
  const K=KIND[k],s=new THREE.Scene(),c=new THREE.PerspectiveCamera(24,1.36,.1,80),g=buildItem(k),sz=R.getSize(new THREE.Vector2()),pr=R.getPixelRatio();
  s.environment=scene.environment;s.background=new THREE.Color('#f3dfc6');const l=new THREE.DirectionalLight('#fff',2.2);l.position.set(-3,6,8);s.add(g,l,new THREE.HemisphereLight('#fff','#a87a66',.8));
  const q=max(K.h*1.12,K.w*.86)*2.75;c.position.set(q*.3,q*.16,q);c.lookAt(0,0,0);
  R.setPixelRatio(1);R.setSize(228,168,false);R.render(s,c);thumbs[k]=R.domElement.toDataURL('image/png');R.setPixelRatio(pr);R.setSize(sz.x,sz.y,false);return thumbs[k];
}

/* ---------- Round ---------- */
function clear(){for(const it of items){scene.remove(it.g);world.destroyBody(it.body)}items=[];act=last=null;queue=[];bag=[];nextK=''}
function start(){
  wake();clear();state='play';door.visible=false;stats={n:0,saved:0,dmg:0,t0:T,turns:0,drops:0};guy.x=0;mood('',0);
  $('intro').hidden=$('end').hidden=true;$('hud').hidden=$('pad').hidden=false;hud();spawn();say('gameStart',{});
}
let doorT=0;
function finish(left){
  state='closing';act=null;stats.left=left;doorT=0;door.visible=true;play('door');
  mood(stats.saved>stats.dmg?'yay':'ouch',99);
  $('pad').hidden=true;setTimeout(showEnd,1500);
}
function showEnd(){
  state='over';const net=stats.saved-stats.dmg,pct=fillPct();let best=null;
  try{best=+localStorage.getItem('ftt3d-best')||null;if(best===null||net>best)localStorage.setItem('ftt3d-best',net)}catch{}
  const broke=items.filter(i=>i.cost),bad=broke.length;
  $('head').textContent=stats.dmg===0?'Not a scratch. Ever thought of doing this for a living?':net<0?'You would have been better off hiring movers':net<stats.saved*.5?'Most of your savings just broke':'Truck full, and you came out ahead';
  $('note').textContent=`${stats.n} items in, truck ${pct}% full. ${stats.left?`The ${low(stats.left.K)} stuck out past the line, so it stays on the curb.`:''}`;
  const rows=[['Saved by not hiring movers',money(stats.saved),''],...broke.sort((a,b)=>b.cost-a.cost).map(i=>[`${HURT[i.K.mat][i.stage-1]} ${low(i.K)}, ${i.why}`,money(-i.cost),'m'])];
  const el=$('bill');el.textContent='';const line=(a,b,c)=>{const d=document.createElement('div');d.className=c;for(const t of [a,b]){const s=document.createElement('span');s.textContent=t;d.append(s)}el.append(d)};
  rows.forEach(r=>line(...r));line(net<0?'You lost':'You kept',money(abs(net)),'t');if(best!==null)line('Your best so far',money(max(best,net)),'');
  $('end').hidden=false;$('hud').hidden=true;
  say('complete',{items:stats.n,efficiency:pct,timeSeconds:round(T-stats.t0),rotations:stats.turns,manualDrops:stats.drops,gameOverReason:'over_load_line',packMode:'diy',damageBill:stats.dmg,damagedItems:broke.map(i=>({label:`${HURT[i.K.mat][i.stage-1]} ${low(i.K)}`,price:i.cost,reason:i.why}))});
}

/* ---------- Controls ---------- */
const canMove=()=>state==='play'&&act&&(act.mode==='hold'||act.mode==='lower');
function turn(){
  if(!canMove())return;const b=act.body,o=b.getAngle(),p=b.getPosition(),ox=p.x,oy=p.y,n=o-PI/2;
  b.setTransform({x:ox,y:oy},n);let bb=box(act);const nx=clamp(ox,ox-bb.x0-W/2+.03,W/2-(bb.x1-ox)-.03);
  let y=oy;if(act.mode==='hold')y=oy+(H+.35-bb.y0);b.setTransform({x:nx,y},n);bb=box(act);
  const clash=items.some(i=>{if(i===act)return false;const q=box(i);return q.x0<bb.x1-.05&&q.x1>bb.x0+.05&&q.y0<bb.y1-.05&&q.y1>bb.y0+.05});
  if(clash){b.setTransform({x:ox,y:oy},o);play('no');pop('No room to turn',ox,oy,1);return}
  act.turned=(act.turned||0)+PI/2;tx=nx;stats.turns++;play('turn');
}
function letGo(){if(!canMove())return;const a=act;a.mode='drop';a.body.setGravityScale(1);a.body.setLinearVelocity({x:a.body.getLinearVelocity().x*.15,y:-3});stats.drops++}
const keys={};
function bind(){
  const st=$('stage');let d=null;const perPx=()=>2*view.dist*Math.tan(cam.fov*PI/360)/innerHeight;
  st.addEventListener('pointerdown',e=>{d={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),far:0};try{st.setPointerCapture(e.pointerId)}catch{}});
  st.addEventListener('pointermove',e=>{if(!d)return;if(canMove())tx+=(e.clientX-d.x)*perPx()*1.25;d.far=max(d.far,hypot(e.clientX-d.x0,e.clientY-d.y0));d.x=e.clientX;d.y=e.clientY});
  st.addEventListener('pointerup',e=>{if(!d)return;const ms=performance.now()-d.t,dy=e.clientY-d.y0,dx=abs(e.clientX-d.x0);if(d.far<10&&ms<350)turn();else if(dy>70&&dy>dx*1.8&&ms<450)letGo();d=null});
  st.addEventListener('pointercancel',()=>d=null);
  $('turn').onclick=turn;$('go').onclick=letGo;$('start').onclick=$('again').onclick=start;
  $('snd').onclick=()=>{soundOn=!soundOn;$('snd').setAttribute('aria-pressed',soundOn);$('wav').style.opacity=soundOn?1:0;wake()};
  addEventListener('keydown',e=>{const k=e.key;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(k)&&state==='play'){e.preventDefault();if(e.target.blur&&e.target!==document.body)e.target.blur()}keys[k]=1;if(e.repeat)return;if(k==='ArrowUp')turn();if(k==='ArrowDown'||k===' ')letGo()});
  addEventListener('keyup',e=>{keys[e.key]=0});
}

/* ---------- Landing guide ---------- */
let guide;
function setupGuide(){guide=new THREE.Mesh(new THREE.BoxGeometry(1,1,.02),new THREE.MeshBasicMaterial({color:'#fff6ea',transparent:true,opacity:.3,depthWrite:false}));guide.edge=new THREE.Mesh(new THREE.BoxGeometry(1,.09,2.2),new THREE.MeshBasicMaterial({color:'#c81f2b'}));scene.add(guide,guide.edge)}
function moveGuide(){
  const on=canMove();guide.visible=guide.edge.visible=!!on;if(!on)return;
  const b=box(act),w=b.x1-b.x0;let y=0;for(let i=0;i<=10;i++){const x=b.x0+.06+(w-.12)*i/10;world.rayCast({x,y:b.y0+.02},{x,y:-.1},(f,p,n,fr)=>{const o=f.getBody();if(o===act.body||(!o.it&&p.y>.1))return -1;y=max(y,p.y);return fr})}
  y=min(y,b.y0);guide.position.set((b.x0+b.x1)/2,(b.y0+y)/2,-1.9);guide.scale.set(w,max(.01,b.y0-y),1);guide.edge.position.set((b.x0+b.x1)/2,y+.05,0);guide.edge.scale.x=w;
}

/* ---------- Frame ---------- */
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
    const soft=it.K.mat==='fabric'?1.5:it.K.mat==='carton'?.9:.35;it.sv+=(-it.sq*260-it.sv*13)*dt;it.sq+=it.sv*dt;const q=clamp(it.sq*soft,-.16,.1),up=abs(cos(it.body.getAngle()))>.7;
    it.g.scale.set(1+(up?-q*.6:q),1+(up?q:-q*.6),1);if(q&&up)it.g.position.y+=q*it.h/2;
  }
  moveGuy(dt);moveBits(dt);moveGuide();
  if(door.visible){doorT=min(1,doorT+dt*1.5);const h=H*doorT*doorT;door.scale.y=max(.01,h);door.position.y=H-h/2}
  shake=max(0,shake-dt*1.3);const s=shake*shake*2.4,ax=(act?act.body.getPosition().x:0)*.32;view.x=(view.x||0)+(ax-(view.x||0))*min(1,dt*3);
  cam.position.set(view.x+(random()-.5)*s,view.y+4.2+(random()-.5)*s,view.dist);cam.lookAt(view.x*.25,view.y,0);
  R.render(scene,cam);
}
function demo(){ // a loaded truck behind the title
  state='demo';[['fridge',-4.6,2.9],['couch',.5,1.5],['dresser',-.3,4.3],['washer',-4.7,7.4],['ward',5,2.1],['tv',-.4,7.1],['small',-4.6,9.8],['plant',5,5.6]].forEach(([k,x,y])=>makeItem(k,x,y));
  for(let i=0;i<260;i++)tick(1/120);
  const c=makeItem('dish',3.2,5);for(let i=0;i<200;i++)tick(1/120);guy.x=2.4;state='intro';
}
async function boot(){
  if(!window.THREE||!window.planck){$('wait').textContent='The game files did not load. Check your connection and reload.';return}
  const L=new THREE.TextureLoader();
  await Promise.all([...['wood','cardboard','fabric','metal'].map(n=>L.loadAsync(`tex/${n}.jpg`).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;TEX[n]=t})),
    Promise.race([Promise.all([document.fonts.load('40px "Permanent Marker"'),document.fonts.load('900 40px Archivo')]),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})]);
  setupScene();fit();buildWorld();setupBits();buildGuy();setupWorld();setupGuide();bind();demo();
  $('wait').remove();$('intro').hidden=false;requestAnimationFrame(frame);
}
window.game={get items(){return items},get act(){return act},get state(){return state},get stats(){return stats},start,turn,letGo,tick,paint,box,hurt:q=>hurt(q),setX:x=>tx=x,make:makeItem,clear,fillPct,H,W,set state(s){state=s},nextIs:k=>nextK=k,cam:()=>cam,info:()=>R.info.render};
boot().catch(e=>{console.error(e);$('wait').textContent='Something went wrong starting the game. Please reload.'});
}
