{
/* ============================================================
   TUNING: change these numbers to change how the game feels
   ============================================================ */
const W=15, H=15.6;               // inside of the truck: width and load-line height, in feet
const TIERS=3, TIER_DEPTH=4.6;     // tiers per truck, front wall to doors
// Speed is the pressure: where it starts, and how much each item, tier and truck adds (feet per second)
const SPEED={start:3.4,item:.05,tier:1.1,truck:.7,max:10};
const GRAVITY=26;
const STURDY=2.3;                 // raises or lowers how much weight everything can carry
const TRIP=180;                   // what an extra truck trip costs
const WORTH=K=>round5(K.price[1]*.8+25);  // what it costs to replace something you leave behind
// Each home is a set shipment. 'needs' is how much of the truck it takes up. Win in one trip to move up.
const HOMES=[['Studio apartment',.45],['One-bedroom',.49],['Two-bedroom',.53],['Three-bedroom',.56],['Big house',.59]];
const homeOf=l=>l<HOMES.length?HOMES[l]:['Bigger house',Math.min(.64,HOMES[HOMES.length-1][1]+.01*(l-HOMES.length+1))];
const LIMIT={small:12,medium:14,large:12,dish:5,ward:5,chair:6,night:3,lamp:3,plant:4,tote:5,arm:2,toys:2,bean:3,office:2,paint:2,golf:2,bowl:2};  // most of each per home, otherwise 1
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
  const T=new THREE.Group(),body=mat(THEME.body,{r:.35,m:.1}),trim=mat(THEME.trim,{r:.5}),D=TIER_DEPTH*(TIERS-1)+4.9,z0=2.5-D/2;
  const ply=new THREE.MeshStandardMaterial({map:TEX.wood.clone(),color:'#f2d6ae',roughness:.85,envMapIntensity:.35});ply.map.repeat.set(1,1);ply.map.needsUpdate=true;
  const wall=mat('#e9dcc8',{r:.85,e:.35});
  B(T,W+1.2,.5,D,ply,0,-.25,z0,.03);
  B(T,W+.6,H+.3,.3,wall,0,H/2+.1,2.5-D,.02);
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
  const side=mat('#f2cf8f',{r:.9,e:.3}),trim=mat('#fff8ec',{r:.6}),fl=H+.42,z=-7.2,hw=21,ow=8.6,top=fl+8,eave=top+1.5;
  // clapboard siding, board by board, leaving the big doorway open
  for(let y=-2.6;y<eave;y+=.9){
    const open=y>fl-.2&&y<top?ow:y<=fl-.2?W/2+.5:0;  // the truck is backed in under the deck
    for(const s of open?[-1,1]:[0]){const w=open?hw-open:hw*2,o=bx(w,.94,.14,side,s*(open+(hw-open)/2),y,z);o.rotation.x=-.11}
  }
  for(const s of [-1,1]){bx(.7,eave+3,.5,trim,s*hw,eave/2-1.5,z+.05);bx(.6,8.3,.5,trim,s*(ow+.2),fl+4.1,z+.12)}
  bx(ow*2+1.6,.7,.6,trim,0,top+.15,z+.14);for(const s of [-1,1])bx(hw-W/2-.6,.45,.35,trim,s*(hw+W/2+.6)/2,fl-.5,z+.12);
  // roof
  const roof=mat('#a14f4a',{r:.9,e:.3}),rf=bx(hw*2+3,.5,15,roof,0,eave+3.3,z-5.2);rf.rotation.x=.5;
  for(let i=0;i<7;i++){const o=bx(hw*2+3.1,.12,.3,mat('#8a3f3e',{r:.9}),0,eave+.35+i*1.02,z+1.2-i*1.86);o.rotation.x=.5}
  bx(hw*2+3,.6,.35,trim,0,eave-.05,z+1.55);bx(hw*2+2.6,.12,1.7,trim,0,eave-.28,z+.75);
  // the room behind him
  const wall=mat('#86aeb0',{r:.95,e:.35}),rd=9;
  bx(ow*2+4,9,.2,wall,0,fl+4,z-rd);for(const s of [-1,1])bx(.2,9,rd,wall,s*(ow+1.6),fl+4,z-rd/2);
  B(F,ow*2+4,.2,rd,mat('#c98d5c',{t:'wood',r:.7}),0,fl-.1,z-rd/2,.02);bx(ow*2+4,.2,rd,trim,0,top+.4,z-rd/2);bx(ow*2+3,.45,.14,trim,0,fl+.22,z-rd+.16);
  for(const [x,y,w,h,c] of [[-3.1,5.6,1.7,1.3,'#e8825a'],[-1.1,5.4,1,1.5,'#f3c95b'],[3.3,5.6,1.9,1.4,'#3f7f83']]){bx(w+.24,h+.24,.1,mat('#5b3b2e'),x,fl+y,z-rd+.17);bx(w,h,.1,mat(c,{r:.9}),x,fl+y,z-rd+.2)}
  // doors folded open against the wall, with curtains
  for(const s of [-1,1]){const x=s*(ow+1.95);bx(2.7,7.7,.16,trim,x,fl+3.95,z+.34);for(const y of [1.75,4.05,6.3])for(const q of [-.6,.6])bx(.98,2,.1,mat('#a9d3d8',{r:.08,m:.35,e:1.5}),x+q,fl+y,z+.4);
    for(let i=0;i<4;i++)C(F,.17,.2,7.6,mat('#fbe6cf',{r:1}),s*(ow-.15-i*.27),fl+3.9,z-.35,10);
    const lx=s*(ow+4.1);bx(.34,.5,.3,black(),lx,fl+5.7,z+.3);add(F,new THREE.SphereGeometry(.34,14,10),new THREE.MeshBasicMaterial({color:'#ffe9ae'}),lx,fl+5.25,z+.5)}
  // windows, upstairs and down, and the front door
  const win=(x,y,w,h)=>{bx(w+.7,h+.7,.3,trim,x,y,z+.14);bx(w,h,.12,mat('#ffd98c',{r:.15,e:1.2}),x,y,z+.3);bx(.14,h,.1,trim,x,y,z+.4);bx(w,.14,.1,trim,x,y,z+.4);for(const s of [-1,1])bx(1.1,h+.5,.2,mat(THEME.body,{r:.6}),x+s*(w/2+1),y,z+.2)};
  for(const s of [-1,1])win(s*17,fl+4.2,2.8,4.6);win(14.8,4.4,3.4,5);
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
const guy={x:0,mood:'',t:0,s:1};
function printTex(draw,rep=2.4){const c=document.createElement('canvas');c.width=c.height=64;draw(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);return new THREE.MeshStandardMaterial({map:t,roughness:.95,envMapIntensity:.4})}
const sph=(p,rr,m,x,y,z,sx=1,sy=1,sz=1)=>{const o=add(p,new THREE.SphereGeometry(rr,20,14),m,x,y,z);o.scale.set(sx,sy,sz);return o};
const beard=(h,c)=>{sph(h,.43,mat(c,{r:1}),0,-.06,.12,1,.72,.82)};
// The crew. To add a loader, copy a row and change the colors and the extras.
const CREW=[
  {id:'dale',name:'Dale',skin:'#e9a983',hair:'#4a2a1c',belly:1,pants:'#3a5c96',boots:'#6b4028',top:()=>printTex(x=>{x.fillStyle='#d8402f';x.fillRect(0,0,64,64);x.fillStyle='#3a142288';x.fillRect(0,0,64,20);x.fillRect(0,0,20,64);x.fillStyle='#ffe2b8';x.fillRect(0,40,64,3);x.fillRect(42,0,3,64)}),
    more(h){const cc=mat(THEME.body,{r:.8});B(h,.44,.12,.12,mat('#4a2a1c',{r:1}),0,.1,.47,.05);const d=add(h,new THREE.SphereGeometry(.56,24,12,0,PI*2,0,PI/2),cc,0,.5,0);d.scale.set(1,.85,1);const b=C(h,.52,.52,.07,cc,0,.56,.38,24);b.scale.set(.85,1,1.05);b.rotation.x=.16;B(h,.42,.26,.05,mat(THEME.trim),0,.76,.5,.04).rotation.x=-.3}},
  {id:'rosa',name:'Rosa',skin:'#c98a63',hair:'#33201b',short:1,wide:.9,pants:'#4a78b8',boots:'#b5532e',glove:'#c98a63',top:()=>mat('#ffd23f',{r:.9}),
    more(h,b){const k=mat('#33201b',{r:.75}),j=cloth('#4a78b8'),q=mat('#e0453a',{r:.85});sph(h,.58,k,0,.36,-.14,1.04,1.02,.9);sph(h,.27,k,0,1.02,-.16);for(const s of [-1,1])sph(h,.2,k,s*.46,.02,-.12,.8,1.5,1);const t=add(h,new THREE.TorusGeometry(.53,.085,8,30),q,0,.6,-.03);t.rotation.x=1.35;B(h,.2,.16,.1,q,.1,1.0,.24,.04);
      B(b,.86,.8,.14,j,0,1.05,.5,.07);for(const s of [-1,1]){B(b,.14,1,.1,j,s*.34,1.62,.34,.04).rotation.x=-.5;sph(b,.06,brass(),s*.33,1.36,.59);sph(h,.07,mat('#ffd23f',{r:.3}),s*.52,.1,.06)}}},
  {id:'mike',name:'Mike',skin:'#8d5a3c',hair:'#1c1412',bare:1,wide:1.24,tall:1.1,belly:1.05,pants:'#8a7a55',boots:'#3b2c25',glove:'#2b2b30',top:()=>mat('#f4f1ea',{r:.95}),
    more(h,b){beard(h,'#1c1412');B(h,.5,.1,.14,mat('#1c1412',{r:1}),0,.1,.45,.04);const t=add(h,new THREE.TorusGeometry(.5,.07,8,30),mat('#e0453a',{r:.9}),0,.56,0);t.rotation.x=1.45}},
  {id:'jo',name:'Jo',skin:'#f0c3a0',hair:'#d9d9de',wide:.94,tall:.93,belly:.95,pants:'#7c5aa6',boots:'#fff6ea',glove:'#f0c3a0',top:()=>printTex(x=>{x.fillStyle='#b79be0';x.fillRect(0,0,64,64);for(const [a,b,c] of [[14,16,'#fff'],[46,12,'#ffd23f'],[30,42,'#ff8db3'],[56,50,'#fff']]){x.fillStyle=c;for(let i=0;i<5;i++){x.beginPath();x.arc(a+5*cos(i*1.257),b+5*sin(i*1.257),4,0,7);x.fill()}x.fillStyle='#f2b21c';x.beginPath();x.arc(a,b,3,0,7);x.fill()}},1.8),
    more(h,b){const w=mat('#dcdce2',{r:.95});for(let i=0;i<9;i++){const a=PI*(i/8);sph(h,.22,w,cos(a)*.48,.42+sin(a)*.4,-.02)}sph(h,.55,w,0,.36,-.16);sph(h,.28,w,0,1.1,-.05);for(const s of [-1,1]){const t=add(h,new THREE.TorusGeometry(.15,.025,8,22),mat('#c83a6a',{r:.3}),s*.19,.34,.5);sph(h,.045,white(),s*.5,.1,.08)}B(h,.1,.03,.03,mat('#c83a6a'),0,.36,.53,.01);
      B(b,1,1.15,.12,mat('#ff9fb8',{r:.9}),0,.35,.58,.08);B(b,.5,.34,.05,mat('#fff6ea'),0,.25,.66,.04)}},
  {id:'ty',name:'Ty',skin:'#e2ae86',hair:'#d9722b',shorts:1,wide:.88,pants:'#5b6070',boots:'#f4f4f4',glove:'#e2ae86',top:()=>mat('#54c59a',{r:.95}),
    more(h,b){const k=mat('#d9722b',{r:.9}),c=mat('#39406b',{r:.8});for(let i=0;i<7;i++)sph(h,.17,k,-.42+i*.14,.6,.33-abs(i-3)*.06,1,.8,1);for(const s of [-1,1])sph(h,.18,k,s*.46,.35,-.05,.8,1.3,1);const d=add(h,new THREE.SphereGeometry(.57,24,12,0,PI*2,0,PI/2),c,0,.55,-.06);d.scale.set(1,.85,1);const q=C(h,.5,.5,.07,c,0,.6,-.45,24);q.scale.set(.85,1,1);
      const hd=add(b,new THREE.TorusGeometry(.5,.17,10,26),mat('#48ad87',{r:.95}),0,1.98,-.02);hd.rotation.x=PI/2;B(b,.8,.42,.12,mat('#48ad87',{r:.95}),0,.55,.56,.1);const e=add(b,new THREE.TorusGeometry(.46,.05,8,26,PI),mat('#ff6b57'),0,2.0,.18);e.rotation.x=PI/2;for(const s of [-1,1]){rod(b,s*.12,1.75,s*.14,1.4,.02,white(),.55);sph(b,.17,mat('#ff6b57',{r:.4}),s*.46,1.98,.26)}}},
  {id:'rex',name:'Rex',skin:'#f0b98f',hair:'#5a3a28',belly:1.15,pants:'#5db24c',boots:'#459339',glove:'#5db24c',top:()=>mat('#5db24c',{r:.95}),
    more(h,b){const g=mat('#5db24c',{r:.95}),o=mat('#ffb02e',{r:.8}),w=white();sph(b,.6,mat('#d8efa6',{r:.95}),0,.8,.26,.82,1.25,.62);
      const hood=add(h,new THREE.SphereGeometry(.72,26,18,0,PI*2,0,PI*.56),g,0,.4,-.1);hood.scale.set(1,1.08,1.05);hood.rotation.x=-.34;sph(h,.66,g,0,.28,-.26);sph(h,.42,g,0,.98,.42,1.15,.62,1.15);for(const s of [-1,1]){sph(h,.17,w,s*.34,1.2,.3);sph(h,.085,mat('#1f1518',{r:.2}),s*.35,1.22,.45);sph(h,.045,mat('#2f6b27'),s*.14,1.05,.88)}
      for(let i=0;i<7;i++){const a=(i-3)*.27,c=add(h,new THREE.ConeGeometry(.07,.17,6),w,sin(a)*.52,.76,.2+cos(a)*.5);c.rotation.x=PI}for(let i=0;i<4;i++){const c=add(h,new THREE.ConeGeometry(.17,.42,4),o,0,1.35-i*.12,.02-i*.28);c.rotation.x=-.3-i*.35}
      for(let i=0;i<6;i++)sph(b,.42-i*.06,g,.5+i*.25,.2-i*.13+(i>3?(i-3)*.18:0),-.5-i*.06)}}
];
function makeBody(S){ // builds one loader and hands back the joints the animation moves
  const g=new THREE.Group(),o={g,s:S.tall||1,wide:S.wide||1},wd=o.wide,skin=mat(S.skin,{r:.7}),pants=S.id==='rex'?mat(S.pants,{r:.95}):mat(S.pants,{t:'fabric',r:.95}),boot=mat(S.boots,{r:.8}),top=S.top(),hair=mat(S.hair,{r:1});
  const cap=(p,rr,l,m,x,y,z)=>add(p,new THREE.CapsuleGeometry(rr,l,6,14),m,x,y,z);
  o.legs=[-1,1].map(s=>{const L=new THREE.Group();L.position.set(s*.34*wd,2.35,0);g.add(L);if(S.shorts){cap(L,.33,.6,pants,0,-.5,0);cap(L,.2,1,skin,0,-1.3,0);C(L,.22,.22,.3,white(),0,-1.85,0,14)}else cap(L,.3,1.5,pants,0,-.95,0);B(L,.46,.36,.85,boot,0,-2.17,.14,.14);return L});
  const b=o.b=new THREE.Group();b.position.y=2.3;g.add(b);
  const t=cap(b,.66,1,top,0,1.05,0);t.scale.set(wd,1,.78);const be=sph(b,.62,top,0,.55,.14);be.scale.set(1.08*wd*(S.belly||.9),.85,.95*(S.belly||.85));
  if(S.id!=='rex'){B(b,1.2*wd,.2,.98,mat('#4a2a1c',{r:.6}),0,.08,.02,.08);B(b,.26,.22,.06,brass(),0,.08,.5,.03)}
  const h=o.h=new THREE.Group();h.position.y=2.5;b.add(h);sph(h,.52,skin,0,.28,0,.94,1.05,.95);
  for(const s of [-1,1]){sph(h,.075,mat('#1f1518',{r:.2}),s*.18,.34,.46);sph(h,.12,skin,s*.5,.26,0)}
  o.brows=[-1,1].map(s=>keep(B(h,.2,.055,.06,hair,s*.19,.49,.47,.02)));
  sph(h,.1,mat(hexOf(S.skin).multiplyScalar(.86).getStyle()),0,.23,.52);o.mouth=keep(sph(h,.09,mat('#571c1c'),0,-.05,.47));o.mouth.scale.set(1,.3,.4);
  S.more(h,b,g);merge(h);
  o.arms=[-1,1].map(s=>{const q=new THREE.Group(),th=S.bare?1.35:1,a=new THREE.Group();q.add(a);
    const up=add(a,new THREE.CylinderGeometry(.21*th,.17*th,1,12),S.short||S.bare?skin:top);up.position.y=-.5;if(S.short){const sl=add(a,new THREE.CylinderGeometry(.24,.25,.36,12),top);sl.position.y=-.14}sph(q,.23*th,S.bare?skin:top,0,0,0);
    const hn=add(q,new THREE.SphereGeometry(.2*th,12,10),S.glove?mat(S.glove,{r:.8}):mat('#f2c14e',{r:.9}));g.add(q);return {o:q,a,hn,s,p:new THREE.Vector3(s*.8,3,1)}});
  g.scale.setScalar(o.s);return o;
}
let crewId='dale';
function buildGuy(id){
  const S=CREW.find(c=>c.id===id)||CREW[0];crewId=S.id;if(guy.g)drop(guy.g);
  Object.assign(guy,makeBody(S));guy.g.position.set(guy.x,H+.42,-2.6);scene.add(guy.g);
  if(guy.straps)return;
  const sm=mat('#ff8a1f',{r:.8});guy.straps=[0,1].map(()=>{const m=add(scene,new THREE.BoxGeometry(.17,1,.05),sm);m.castShadow=false;return m});
  guy.loops=[0,1].map(()=>{const m=add(scene,new THREE.BoxGeometry(1,1,1),sm);m.castShadow=false;return m});
}
const V=(x,y,z)=>new THREE.Vector3(x,y,z),UP=V(0,-1,0),q1=new THREE.Quaternion(),v1=V(0,0,0),v2=V(0,0,0);
function stretch(m,a,b){v1.subVectors(b,a);const l=v1.length()||.01;m.position.addVectors(a,b).multiplyScalar(.5);m.scale.y=l;m.quaternion.setFromUnitVectors(V(0,1,0),v1.normalize())}
function moveGuy(dt){
  const a=act,held=a&&(a.mode==='hold'||a.mode==='lower'),want=a?clamp(a.body.getPosition().x,-W/2+.6,W/2-.6):guy.x;
  const ox=guy.x;guy.x+=(want-guy.x)*min(1,dt*9);const v=(guy.x-ox)/max(dt,.001);guy.t+=dt;if(guy.hold>0)guy.hold-=dt;else if(state!=='over'&&state!=='full')guy.mood='';
  guy.walk=(guy.walk||0)+abs(v)*dt*2.2;const k=min(1,abs(v)/3);
  guy.legs.forEach((L,i)=>{L.rotation.x=sin(guy.walk*2+i*PI)*.5*k;L.rotation.z=0});
  const oh=guy.mood==='ouch',yay=guy.mood==='yay';
  guy.g.position.x=guy.x;guy.g.position.y=H+.42+(yay?abs(sin(guy.t*9))*.35:abs(sin(guy.walk*2))*.06*k);
  guy.b.rotation.x=held?.16+.03*sin(guy.t*5):oh?-.08:0;guy.b.rotation.z=-clamp(v*.03,-.18,.18);
  guy.h.rotation.x=held?.25:oh?.2:0;guy.h.rotation.y=oh?sin(guy.t*16)*.22:sin(guy.t*.9)*.12;
  guy.mouth.scale.set(oh?1.1:yay?1.5:1,oh?1.3:yay?.8:.3,.4);guy.brows.forEach((b,i)=>{b.rotation.z=(i?1:-1)*(oh?-.5:held?.18:0);b.position.y=oh?.58:.49});
  let A=null;if(held){A=box(a);}
  guy.arms.forEach((r,i)=>{
    const sh=V(r.s*.74*guy.wide,4.1,.05);let t;
    if(held){const reach=clamp((A.x1-A.x0)/2-.25,.35,.95);t=V(r.s*reach+(a.body.getPosition().x-guy.x)*.4,3.1+.1*sin(guy.t*7+i*2),1.15)}
    else if(oh)t=V(r.s*.42,5.55,.35);else if(yay)t=V(r.s*1.25,5.9,.1);else t=V(r.s*.98,2.35,.45);
    r.p.lerp(t,min(1,dt*13));v2.subVectors(r.p,sh);const l=v2.length();r.o.position.copy(sh);r.o.quaternion.setFromUnitVectors(UP,v2.normalize());r.a.scale.y=l;r.hn.position.y=-l;
    const st=guy.straps[i],lp=guy.loops[i];st.visible=lp.visible=!!held&&!a.fly;
    if(held){const off=clamp((A.x1-A.x0)*.28,.12,1.5)*r.s,cx=(A.x0+A.x1)/2+off,d=a.K.d*.5;
      stretch(st,V(guy.x+r.p.x*guy.s,guy.g.position.y+r.p.y*guy.s,guy.g.position.z+r.p.z*guy.s),V(cx,A.y1+.03,-d*.5));
      lp.visible=!a.K.fix&&!a.K.circ;lp.position.set(cx,(A.y0+A.y1)/2,0);lp.scale.set(.17,A.y1-A.y0+.07,a.K.d+.09)}
  });
}
function mood(m,t){guy.mood=m;guy.hold=t}

/* ---------- The room upstairs shows what is really coming next, left to right ---------- */
const QS=.86;let qv=[],arrow;
function drop(g){scene.remove(g);g.traverse(o=>o.geometry?.dispose())}
function syncRoom(){
  const want=[];let x=-7.9;
  for(let i=bag.length-1;i>=0&&want.length<9;i--){const k=bag[i],K=KIND[k],up=K.w>5&&K.h<1.2,w=(up?K.h:K.w)*QS;if(x+w>8)break;want.push({k,up,x:x+w/2,y:H+.42+(up?K.w:K.h)*QS/2});x+=w+.38}
  const pool=qv;qv=want.map(e=>{const i=pool.findIndex(p=>p.k===e.k);if(i>=0)return Object.assign(pool.splice(i,1)[0],{to:e.x,y:e.y});
    const g=new THREE.Group(),m=buildItem(e.k);m.traverse(o=>{o.castShadow=false});g.add(m);g.scale.setScalar(QS);g.rotation.z=e.up?PI/2:0;scene.add(g);return {k:e.k,g,m,x:state==='play'&&pool.length+qv.length?11:e.x,to:e.x,y:e.y}});
  for(const p of pool)drop(p.g);
}
function takeNext(k){const i=qv.findIndex(q=>q.k===k);if(i<0)return null;const q=qv.splice(i,1)[0];scene.remove(q.g);q.g.remove(q.m);q.m.traverse(o=>{o.castShadow=true});return {m:q.m,x:q.x,y:q.y,r:q.g.rotation.z}}
function moveRoom(dt){
  for(const q of qv){const d=q.to-q.x;q.x+=d*min(1,dt*7);q.g.position.set(q.x,q.y+abs(sin(q.x*3.2))*min(.25,abs(d)*.3),-9.9)}
  if(!arrow){arrow=new THREE.Mesh(new THREE.ConeGeometry(.34,.62,4),new THREE.MeshBasicMaterial({color:'#c81f2b'}));arrow.rotation.x=PI;scene.add(arrow)}
  const q=qv[0];arrow.visible=!!q&&state==='play';if(q)arrow.position.set(q.x,H+.42+(q.y-H-.42)*2+.75+sin(guy.t*5)*.12,-9.4);
}

/* ---------- Tiers: a finished wall of goods gets strapped and shoved to the front ---------- */
let walls=[];
function bake(list){ // joins a whole tier into a few meshes, so phones can draw all three
  const by=new Map(),p=V(0,0,0),nm=new THREE.Matrix3();
  for(const root of list){root.updateMatrixWorld(true);root.traverseVisible(o=>{
    if(!o.isMesh)return;const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry,A=g.attributes,ms=Array.isArray(o.material);nm.getNormalMatrix(o.matrixWorld);
    for(const q of ms&&g.groups.length?g.groups:[{start:0,count:A.position.count,materialIndex:0}]){
      const m=ms?o.material[q.materialIndex]:o.material,b=by.get(m)||by.set(m,{P:[],N:[],U:[]}).get(m);
      for(let i=q.start,e=min(A.position.count,q.start+q.count);i<e;i++){p.fromBufferAttribute(A.position,i).applyMatrix4(o.matrixWorld);b.P.push(p.x,p.y,p.z);p.fromBufferAttribute(A.normal,i).applyMatrix3(nm).normalize();b.N.push(p.x,p.y,p.z);A.uv?b.U.push(A.uv.getX(i),A.uv.getY(i)):b.U.push(0,0)}
    }})}
  const G=new THREE.Group();for(const [m,b] of by){const g=new THREE.BufferGeometry();for(const [n,a,c] of [['position',b.P,3],['normal',b.N,3],['uv',b.U,2]])g.setAttribute(n,new THREE.Float32BufferAttribute(a,c));const o=new THREE.Mesh(g,m);o.receiveShadow=true;G.add(o)}
  return G;
}
function shove(i){
  for(const it of items){it.fly=null;it.turned=0}paint(0);for(const it of items)for(const d of it.dr||[])d.g.scale.setScalar(1);const G=bake([...items.map(o=>o.g),...items.flatMap(o=>(o.dr||[]).map(d=>d.g)),...loose.map(l=>l.g)]);clear();
  const veil=new THREE.Mesh(new THREE.PlaneGeometry(W-.05,H-.05),new THREE.MeshBasicMaterial({color:'#e9dfcf',transparent:true,opacity:0,depthWrite:false}));veil.position.set(0,H/2,2.25);G.add(veil);
  for(const y of [.3,.62]){const s=new THREE.Mesh(new THREE.BoxGeometry(W,.2,.06),mat('#ff8a1f',{r:.8}));s.position.set(0,H*y,2.2);G.add(s);const k=new THREE.Mesh(new THREE.BoxGeometry(.5,.42,.16),steel());k.position.set(W*.22*(y>.5?1:-1),H*y,2.25);G.add(k)}
  scene.add(G);walls.push({g:G,veil,to:-(TIERS-1-i)*TIER_DEPTH,t:0});
}
function clearWalls(){for(const w of walls)drop(w.g);walls=[]}
function moveWalls(dt){for(const w of walls){w.t=min(1,w.t+dt/.9);const e=w.t*w.t*(3-2*w.t);w.g.position.z=w.to*e;w.veil.material.opacity=.8*e}}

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
  if(n==='shove'){hiss(240,.7,.7,.75,'lowpass');tone(70,40,.6,.35,'sine',.75);for(let i=0;i<4;i++)hiss(2600,3,.16,.05,'bandpass',.2+i*.09)}
  if(n==='faster'){tone(520,520,.14,.09,'triangle');tone(700,700,.14,.09,'triangle',.1);tone(930,930,.16,.16,'triangle',.2)}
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
  let v=(va.x-vb.x)*n.x+(va.y-vb.y)*n.y;const I=a.it,J=b.it;
  for(const [X,ny] of [[I,n.y],[J,-n.y]])if(X&&X===act&&(X.mode==='lower'||X.mode==='drop')&&ny<-.5)X.land=true;
  if(v<1.2||a.own||b.own||I?.K.bean||J?.K.bean&&!I)return; // spilled bits get in the way, but they do no damage
  if(v>5&&(I?.K.bounce||J?.K.bounce||I?.K.mat==='rubber'||J?.K.mat==='rubber'))queue.push({boing:v});
  const sa=hypot(va.x,va.y),sb=hypot(vb.x,vb.y),fast=!I?J:!J?I:sa>sb?I:J,mm=Math.sqrt(KG(fast.K.lb));if(fast===act&&act.mode==='lower')v*=.65; // on the ropes he can cushion it a little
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
  if(abs(n.x)>.6){if(a?.K.bean)a.side+=j*abs(n.x);if(b?.K.bean)b.side+=j*abs(n.x)}
  if(b&&n.y>.4)b.awake=1;if(a&&n.y<-.4)a.awake=1;
}
function shapeUp(it){
  for(const f of it.fx)it.body.destroyFixture(f);it.fx=[];const K=it.K,S=[];it.area=0;
  if(K.bean&&it.cols){for(const c of it.cols)S.push(new P.Box(c.w/2,(c.t-c.b)/2,{x:c.x,y:(c.t+c.b)/2},0));it.area=it.A}else
  if(K.bean){const X=it.w/2,Y=it.h/2,c=min(X,Y)*.35;S.push(new P.Polygon([[-X,c-Y],[c-X,-Y],[X-c,-Y],[X,c-Y],[X,Y-c],[X-c,Y],[c-X,Y],[-X,Y-c]].map(([x,y])=>({x,y}))));it.area=it.w*it.h*.94}else
  if(K.fix){K.fix.forEach(([x,y,w,h,c],i)=>{if((it.legOff&&i===K.legFix)||(it.spilled&&i===K.spill.fix))return;const X=w/2,Y=h/2;S.push(c?new P.Polygon([[-X,-Y],[X,-Y],[X,Y-c],[X-c,Y],[c-X,Y],[-X,Y-c]].map(q=>({x:x+q[0],y:y+q[1]}))):new P.Box(X,Y,{x,y},0));it.area+=w*h})}
  else if(it.flat){S.push(new P.Box(1,.12));it.area=.5}
  else if(K.circ){for(const [x,y,r] of K.circ){S.push(new P.Circle({x,y},r));it.area+=PI*r*r}if(K.poly){S.push(new P.Polygon(K.poly.map(([x,y])=>({x,y}))));it.area+=3.2}}
  else{S.push(new P.Box(it.w/2,it.h/2));it.area=it.w*it.h}
  for(const s of S)it.fx.push(it.body.createFixture({shape:s,density:KG(K.lb)/it.area,friction:K.slick===S.indexOf(s)?0:K.mat==='fabric'||K.mat==='carton'?.7:.5,restitution:K.bounce&&!it.stage?K.bounce:K.mat==='rubber'&&!it.flat?.74:K.mat==='fabric'?.08:.02}));
}
function box(it){let x0=99,x1=-99,y0=99,y1=-99;for(const f of it.fx){const a=f.getAABB(0);const s=f.getShape(),bb={lowerBound:{x:0,y:0},upperBound:{x:0,y:0}};const aa=new P.AABB();s.computeAABB(aa,it.body.getTransform(),0);x0=min(x0,aa.lowerBound.x);x1=max(x1,aa.upperBound.x);y0=min(y0,aa.lowerBound.y);y1=max(y1,aa.upperBound.y)}return {x0,x1,y0,y1}}
function makeItem(k,x,y,ang=0,pre){
  const K=KIND[k],it={k,K,w:K.w,h:K.h,stage:0,cost:0,fx:[],sum:0,side:0,load:0,over:0,mode:'rest',sq:0,sv:0,va:ang};
  it.g=pre||buildItem(k);it.in=it.g;const o=new THREE.Group();o.add(it.g);it.g=o;it.inner=it.in;scene.add(o);
  it.body=world.createBody({type:'dynamic',position:{x,y},angle:ang,angularDamping:K.roll?.3:1.2,linearDamping:.05});it.body.it=it;shapeUp(it);items.push(it);
  if(K.pull)it.dr=it.inner.userData.goods.map(s=>{ // real drawers on real runners
    const at=it.body.getWorldPoint({x:s.position.x,y:s.position.y}),w=K.w-.34,h=(K.h-.5)/4-.1,b=world.createBody({type:'dynamic',position:at,angle:ang});b.own=it;b.part=true;
    b.createFixture({shape:new P.Box(w/2,h/2),density:7/(w*h),friction:.4,restitution:0});
    const z=s.position.z;it.inner.remove(s);s.position.set(0,0,z);scene.add(s);
    const j=world.createJoint(new P.PrismaticJoint({enableLimit:true,lowerTranslation:0,upperTranslation:K.pull,enableMotor:true,motorSpeed:0,maxMotorForce:7*GRAVITY*.45},it.body,b,at,it.body.getWorldVector({x:1,y:0})));
    return {body:b,g:s,j,z}});
  return it;
}
const areaOf=K=>K.fix?K.fix.reduce((s,f)=>s+f[2]*f[3],0):K.circ?K.circ.reduce((s,c)=>s+PI*c[2]*c[2],0)+(K.poly?3.2:0):K.w*K.h;
function packHome(){ // choose the household: weighted toward cartons, big pieces usually come out first
  const need=homeOf(level)[1]*W*H*TIERS,cnt={},list=[];let sum=0,pool=[];
  for(const k in KIND)for(let i=0;i<round(KIND[k].wt*4);i++)pool.push(k);
  for(let i=0;i<6000&&sum<need;i++){const k=pool[random()*pool.length|0];if((cnt[k]||0)>=(LIMIT[k]||1))continue;cnt[k]=(cnt[k]||0)+1;list.push(k);sum+=areaOf(KIND[k])}
  return list.map(k=>({k,o:(random()*TIERS|0)*-9+random()-areaOf(KIND[k])/22})).sort((a,b)=>b.o-a.o).map(q=>q.k); // every tier gets its own mix; taken from the end
}
const speedNow=()=>min(SPEED.max,SPEED.start+SPEED.truck*level+SPEED.tier*(stats.cur?.length||0)+SPEED.item*(stats.tn||0));
function spawn(){
  const k=bag.pop();nextK=bag[bag.length-1]||'';
  $('next').classList.toggle('last',!nextK);if(nextK){$('nimg').src=thumb(nextK);$('nimg').alt=KIND[nextK].name}
  const K=KIND[k];tx=clamp(guy.x,-W/2+K.w/2+.1,W/2-K.w/2-.1);
  const pre=takeNext(k),it=act=makeItem(k,tx,H+.35+K.h/2,0,pre?.m);it.mode='hold';it.t=0;if(pre)it.fly={t:0,x:pre.x,y:pre.y,z:-9.9,r:pre.r};syncRoom();it.body.setGravityScale(0);it.body.setFixedRotation(true);it.body.setBullet(true);hud();
}
let timers=[];const later=(s,fn)=>timers.push({t:T+s,fn});
function tick(dt){
  T+=dt;for(const q of timers.splice(0))T>=q.t?q.fn():timers.push(q);
  const a=act;
  if(a&&state==='play'){
    const p=a.body.getPosition(),v=a.body.getLinearVelocity();a.t+=dt;
    if(a.mode==='hold'&&a.t>max(.3,.55-speedNow()*.035))a.mode='lower';
    if(a.mode==='hold'||a.mode==='lower'){
      const bb=box(a),l=p.x-bb.x0,r=bb.x1-p.x;tx=clamp(tx,-W/2+l+.03,W/2-r-.03);
      let vx=clamp((tx-p.x)*14,-17,17);
      for(let ce=a.body.getContactList();ce;ce=ce.next){const c=ce.contact;if(!c.isTouching()||!ce.other.it)continue;const n=c.getWorldManifold(null)?.normal;if(!n)continue;const nx=c.getFixtureA().getBody()===a.body?n.x:-n.x;if(abs(nx)>.5&&sign(nx)===sign(vx))vx=0}
      a.body.setLinearVelocity({x:vx,y:a.mode==='hold'?0:-speedNow()});a.body.setAngularVelocity(0);a.body.setAwake(true);
    }
  }
  world.step(dt,12,8);
  // Wedged: nothing is under it, but it has stopped moving down. That counts as landed too.
  if(a&&state==='play'&&a.mode!=='hold'){const y=a.body.getPosition().y;if(a.lowY===undefined||y<a.lowY-.12){a.lowY=y;a.stuck=0}else if((a.stuck+=dt)>.35)a.land=true}
  if(a&&a.land){a.land=false;a.mode='rest';a.body.setGravityScale(1);a.body.setFixedRotation(false);a.body.setBullet(false);a.landT=T;a.calm=0;a.sv-=2.2;act=null;last=a;if(state==='play')play('thud',.35);
    if(a.K.scoot){const p=a.body.getPosition().x,d=abs(p)>W/2-2?-sign(p):random()<.5?-1:1;a.body.setLinearVelocity({x:d*(5+random()*3),y:0})}
    if(a.K.bean){a.soft='new';a.side=0}}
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
/* The bean bag is soft. It slumps both ways, sags into holes underneath, flattens under weight
   and gets squeezed taller from the sides. It always keeps the same amount of filling. */
const BN7=9;
function beans(dt){
  for(const it of items){if(!it.K.bean||it===act||it.mode!=='rest'||!it.soft)continue;
    it.bt=(it.bt||0)+dt;if(it.bt<1/30)continue;const el=it.bt;it.bt=0;
    const p=it.body.getPosition(),press=it.load,side=it.side/el/GRAVITY;it.side=0;it.sideA=(it.sideA||0)*.7+side*.3;
    if(it.soft==='new'){const b=box(it);const w=b.x1-b.x0,h=b.y1-b.y0;it.A=it.K.w*it.K.h*.94;it.w=w;it.h=h;it.cols=Array.from({length:BN7},(_,i)=>({x:-w/2+w/BN7*(i+.5),w:w/BN7,b:0,t:h}));shapeUp(it);it.body.setTransform({x:(b.x0+b.x1)/2,y:b.y0},0);it.body.setFixedRotation(true);it.soft='on';it.go=1.4;if(state==='play')play('squish')}
    const q=it.body.getPosition(),moved=it.at?hypot(q.x-it.at.x,q.y-it.at.y):9;
    if(abs(press-(it.was||0))>12||abs(it.sideA-(it.wasS||0))>14||moved>.12){if(it.go<=0&&state==='play'&&press>(it.was||0)+30)play('squish');it.go=max(it.go,1);it.was=press;it.wasS=it.sideA;it.at={x:q.x,y:q.y}}
    if(it.go<=0)continue;it.go-=el;
    const b=box(it),mid=(b.x0+b.x1)/2,cast=(x0,y0,x1,y1)=>{let f=1;world.rayCast({x:x0,y:y0},{x:x1,y:y1},(fx,pt,n,fr)=>{const o=fx.getBody();if(o===it.body||(o.own&&!o.part))return -1;if(fr<f)f=fr;return fr});return f};
    // room on each side
    const reach=d=>{let g=3.2;for(const t of [.25,.55,.85]){const y=b.y0+(b.y1-b.y0)*t;g=min(g,cast(mid,y,mid+d*3.2,y)*3.2)}return g},L=reach(-1)-.03,Rr=reach(1)-.03;
    // how flat it wants to be, from the weight on top
    const A=it.A,hT=max(.75,1.72/(1+press/95));let wT=min(A/hT,5.2);if(it.sideA>10)wT=min(wT,it.w*(1-min(.06,it.sideA/800)));wT=clamp(wT,1.9,max(1.9,L+Rr));
    const w=it.w+clamp(wT-it.w,-.16,.16),want=(w-it.w)/2;let l=mid-it.w/2,rr=mid+it.w/2;
    let dl=want,dr=want;if(want>0){const fl=max(0,L-it.w/2),fr=max(0,Rr-it.w/2);dl=min(want,fl);dr=min(want,fr);dl=min(fl,dl+(want-dr));dr=min(fr,dr+(want-dl))}l-=dl;rr+=dr;l=max(l,-W/2+.02);rr=min(rr,W/2-.02);const nw=rr-l,cw=nw/BN7;
    // feel for the surface under every strip, and sag into the low ones
    const base=[],under=x=>{let c=it.cols[0];for(const k of it.cols)if(abs(k.x+q.x-x)<abs(c.x+q.x-x))c=k;return c.b+q.y+.45};for(let i=0;i<BN7;i++){let top=-9;const from=max(under(l+cw*(i+.12)),under(l+cw*(i+.88)));for(const t of [.12,.5,.88]){const x=l+cw*(i+t);top=max(top,from-cast(x,from,x,from-3.2)*3.2)}base.push(max(top,0))}
    const hi=max(...base),old=it.cols&&it.cols.length===BN7?it.cols.map(c=>c.b+q.y):null;
    let bot=base.map(y=>max(y,hi-2));const lvl=()=>(A+bot.reduce((s,y)=>s+y*cw,0))/nw;
    for(let k=0;k<12&&lvl()-hi<.55;k++)bot=bot.map(y=>y+(hi-y)*.25);
    bot=bot.map((y,i)=>{const o=old?old[i]:b.y0;return y<o?max(y,o-.13):min(y,o+.13)});
    const t0=min(lvl(),hi+2.3),round2=[.62,.9,1,1,1,1,1,.9,.62],cols=bot.map((y,i)=>({x:l+cw*(i+.5),w:cw,b:y+.015,t:max(y+.3,t0-(1-round2[i])*min(.55,(t0-y)*.4))}));
    const cx=(l+rr)/2,cy=min(...bot),chg=abs(nw-it.w)+(it.cols?it.cols.reduce((s,c,i)=>s+abs(c.b+q.y-cols[i].b)+abs(c.t+q.y-cols[i].t),0)/BN7:1);
    if(chg<.012)continue;
    it.cols=cols.map(c=>({...c,x:c.x-cx,b:c.b-cy,t:c.t-cy}));it.w=nw;it.h=t0-cy;shapeUp(it);const v=it.body.getLinearVelocity();it.body.setTransform({x:cx,y:cy},0);it.body.setLinearVelocity({x:v.x*.3,y:min(0,v.y)});it.body.setAwake(true);it.at={x:cx,y:cy};
    for(const o of items)if(o!==it&&o!==act){const z=box(o);if(z.x0<rr+.2&&z.x1>l-.2&&z.y0<cy+it.h+.4&&z.y1>cy-.3)o.body.setAwake(true)}
    plump(it);
  }
}
function plump(it){ // bends the model to match
  const w0=it.K.w/2,h0=it.K.h/2,n=it.cols.length,at=(k,u)=>{const f=clamp((u+1)/2*n-.5,0,n-1),i=min(n-2,f|0),t=f-i;return it.cols[i][k]*(1-t)+it.cols[i+1][k]*t};
  it.inner.traverse(o=>{if(!o.isMesh||o.userData.mark)return;
    if(!o.userData.raw){o.updateMatrix();o.geometry=o.geometry.clone().applyMatrix4(o.matrix);o.position.set(0,0,0);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.userData.raw=o.geometry.attributes.position.array.slice()}
    const a=o.userData.raw,p=o.geometry.attributes.position,zs=clamp(Math.sqrt(2.1/max(.7,it.h)),.9,1.25);
    for(let i=0;i<p.count;i++){const u=a[i*3]/w0,v=a[i*3+1]/h0,bt=at('b',u),tp=at('t',u);p.setXYZ(i,u*it.w/2,bt+(tp-bt)*(v+1)/2,a[i*3+2]*zs)}
    p.needsUpdate=true;o.geometry.computeVertexNormals()});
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
  last.calm=still?last.calm+dt:0;const since=T-last.landT;if(last.soft&&last.go>.5&&since<1.6)return;
  if(since<.35||(last.calm<.18&&since<2.6))return;
  const it=last,out=items.filter(o=>box(o).y1>H+.06);last=null;
  if(out.length){for(const o of out){o.in_=false;if(o!==it)stats.n--;bag.push(o.k)}hud();return endTier()}
  it.in_=true;stats.n++;stats.tn++;hud();play('cash',.5);
  const q=it.body.getPosition();
  if(snug(it)){stats.snug++;pop('Snug fit!',q.x,q.y,2);mood('yay',.7)}else pop('+'+max(1,round(it.area/(W*H)*100))+'% full',q.x,q.y,2);
  say('itemPacked',{itemsPacked:stats.n,efficiency:fillPct(),elapsedSeconds:round(T-stats.t0)});
  bag.length?spawn():endTier();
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
function pop(t,x,y,soft){if(state!=='play'&&state!=='tier')return;const d=document.createElement('div');d.textContent=t;if(soft)d.className=soft===2?'good':'soft';const v=V(x,y,2).project(cam);d.style.left=clamp((v.x+1)/2*innerWidth,90,innerWidth-90)+'px';d.style.top=(1-v.y)/2*innerHeight+'px';let top=parseFloat(d.style.top),L=parseFloat(d.style.left);for(const o of [...$('pops').children].reverse())if(abs(o.L-L)<170&&abs(o.T-top)<36)top=o.T-38;top=max(104,top);d.T=top;d.L=L;d.style.top=top+'px';$('pops').append(d);setTimeout(()=>d.remove(),1600)}
function hud(){
  const f=fillPct(),cur=stats.cur||[],need=homeOf(level)[1]*100,n=min(TIERS,cur.length+(state==='play'?1:0))||1;
  $('tier').textContent=`Tier ${n} of ${TIERS}`;$('full').textContent=(state==='play'?f:cur[n-1]||0)+'%';$('speed').textContent=(speedNow()/SPEED.start).toFixed(1)+'×';$('dmg').textContent=money(stats.dmg);$('ncount').textContent=bag.length?`Next of ${bag.length}`:'Last one';
  const g=$('gauge');if(!g.children.length)for(let i=0;i<TIERS;i++){const d=document.createElement('div');d.append(document.createElement('i'),document.createElement('u'));g.append(d)}
  [...g.children].forEach((d,i)=>{const v=i<cur.length?cur[i]:i===cur.length&&state==='play'?f:0;d.firstChild.style.width=min(100,v)+'%';d.firstChild.className=v>=need?'ok':'';d.lastChild.style.left=need+'%'});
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
function clear(){for(const it of items)for(const d of it.dr||[]){drop(d.g);world.destroyBody(d.body)}for(const l of loose){drop(l.g);world.destroyBody(l.body)}loose=[];for(const it of items){drop(it.g);world.destroyBody(it.body)}items=[];act=last=null;queue=[]}
function ready(){state='play';door.visible=false;guy.x=0;mood('',0);for(const i of ['intro','full1','end'])$(i).hidden=true;$('hud').hidden=$('pad').hidden=false}
function start(){
  pause(false);wake();clear();clearWalls();timers=[];bag=packHome();stats={n:0,tn:0,dmg:0,t0:T,turns:0,drops:0,snug:0,cur:[],tiers:[],trucks:[],bill:[],total:bag.length,home:homeOf(level)[0]};
  for(const q of qv)drop(q.g);qv=[];syncRoom();
  ready();spawn();pop(`${stats.home}: fill ${TIERS} tiers`,0,H*.55,1);say('gameStart',{loader:crewId});
}
let doorT=0;
function endTier(){ // nothing else fits under the line, or the house is empty
  const f=fillPct(),need=homeOf(level)[1]*100,i=stats.cur.length;stats.cur.push(f);act=null;
  for(const o of items){if(o.cost)stats.bill.push({label:`${o.word||HURT[o.K.mat][o.stage-1]} ${low(o.K)}`,reason:o.why,price:o.cost});if(o.stain)stats.bill.push({label:`Painted ${low(o.K)}`,reason:'too close to the paint',price:o.stain})}
  say('tierDone',{tier:i+1,efficiency:f});
  if(!bag.length||i+1>=TIERS)return finish();
  state='tier';hud();syncRoom();pop(f>=need?`Tier ${i+1} tied off: ${f}%`:`Tier ${i+1}: only ${f}%. Lots of air in there`,0,H*.6,f>=need?2:1);mood(f>=need?'yay':'ouch',1.5);play('shove');shove(i);
  later(1.9,()=>{state='play';stats.tn=0;spawn();play('faster');pop(`Tier ${i+2}. Faster now!`,0,H*.55,1)});
}
function finish(){
  state='closing';act=null;const sum=stats.cur.reduce((a,b)=>a+b,0);stats.trucks.push(round(sum/TIERS));stats.tiers.push(stats.cur);
  doorT=0;door.visible=true;play('door');mood(bag.length?'ouch':'yay',99);$('pad').hidden=true;syncRoom();
  later(1.5,bag.length?showFull:()=>showEnd(0));
}
function showFull(){ // the truck is full and things are still upstairs
  state='full';const n=bag.length,cost=bag.reduce((t,k)=>t+WORTH(KIND[k]),0),f=stats.trucks[stats.trucks.length-1];
  $('fhead').textContent=`${n} ${n===1?'thing':'things'} still upstairs`;
  $('fnote').textContent=`All ${TIERS} tiers are loaded, and the truck is ${f}% full. What now?`;
  const el=$('fitems');el.textContent='';for(const k of [...bag].reverse().slice(0,11)){const i=new Image();i.src=thumb(k);i.alt=KIND[k].name;el.append(i)}
  if(n>11){const m=document.createElement('b');m.textContent=`+${n-11} more`;el.append(m)}
  $('trip').textContent=`Make another trip: ${money(TRIP)}`;$('leave').textContent=`Leave ${n===1?'it':'them'} behind: ${money(cost)}`;
  $('full1').hidden=false;$('hud').hidden=true;
}
function nextTrip(){wake();clear();clearWalls();stats.cur=[];stats.tn=0;ready();spawn();pop(`Trip ${stats.trucks.length+1}: ${bag.length+1} to go`,0,H*.55,1)}
function showEnd(left){
  state='over';const trips=stats.trucks.length,won=trips===1&&!left,lost=left?bag.reduce((t,k)=>t+WORTH(KIND[k]),0):0,extra=(trips-1)*TRIP,total=stats.dmg+lost+extra,avg=round(stats.trucks.reduce((a,b)=>a+b,0)/trips);
  let best=0;try{best=+localStorage.getItem('ftt3d-onetrip')||0;if(won&&stats.trucks[0]>best)localStorage.setItem('ftt3d-onetrip',best=stats.trucks[0])}catch{}
  $('head').textContent=won?(stats.dmg?'Whole house, one truck!':'Whole house, one truck, not a scratch!'):left?`You left ${bag.length} ${bag.length===1?'thing':'things'} behind`:`It took you ${trips} trips`;
  $('note').textContent=won?`${stats.trucks[0]}% of the truck used, ${stats.snug} snug fits${stats.tiers[0].length<TIERS?', and a whole tier to spare':''}. The next one moves faster.`:left?'Pack tighter and everything comes with you.':'Fewer gaps and it all goes in one.';
  const tr=$('trucks');tr.textContent='';(trips>1?stats.trucks:stats.tiers[0]).forEach((f,i)=>{const d=document.createElement('div'),a=document.createElement('span'),b=document.createElement('i'),c=document.createElement('b');a.textContent=`${trips>1?'Truck':'Tier'} ${i+1}`;b.style.setProperty('--f',f+'%');c.textContent=f+'%';d.append(a,b,c);tr.append(d)});
  const el=$('bill');el.textContent='';const line=(a,b,c)=>{const d=document.createElement('div');d.className=c;for(const t of [a,b]){const s=document.createElement('span');s.textContent=t;d.append(s)}el.append(d)};
  if(extra)line(`${trips-1} extra ${trips===2?'trip':'trips'}`,money(extra),'m');if(lost)line('Replacing what you left',money(lost),'m');
  stats.bill.sort((a,b)=>b.price-a.price);stats.bill.slice(0,5).forEach(i=>line(`${i.label}, ${i.reason}`,money(i.price),'m'));
  const more=stats.bill.slice(5);if(more.length)line(`${more.length} more broken`,money(more.reduce((t,i)=>t+i.price,0)),'m');
  line('What it cost you',money(total),'t');if(best)line('Your fullest one-trip truck',best+'%','');
  $('again').textContent=won?`Next: ${homeOf(level+1)[0].toLowerCase()}, faster`:'Try this home again';
  $('full1').hidden=true;$('end').hidden=false;$('hud').hidden=true;
  say('complete',{loader:crewId,tiers:stats.tiers,items:stats.n,efficiency:avg,trips,leftBehind:left?bag.length:0,home:stats.home,timeSeconds:round(T-stats.t0),rotations:stats.turns,manualDrops:stats.drops,gameOverReason:won?'one_trip':left?'left_behind':'extra_trips',packMode:'diy',damageBill:stats.dmg,damagedItems:stats.bill});
  if(won){level++;saveLevel()}
}
function saveLevel(){try{localStorage.setItem('ftt3d-level',level)}catch{}}
function showIntro(){
  const [n]=homeOf(level);$('start').textContent='Load the '+n.toLowerCase();$('reset').hidden=!level;
  const el=$('crew');if(!el.children.length)for(const c of CREW){const b=document.createElement('button'),i=new Image(),t=document.createElement('span');b.id='c-'+c.id;i.src=face(c);i.alt='';t.textContent=c.name;b.append(i,t);b.onclick=()=>{pick(c.id);mood('yay',1);wake();play('turn')};el.append(b)}
  pick(crewId);$('end').hidden=$('full1').hidden=$('hud').hidden=$('pad').hidden=true;$('intro').hidden=false;
}
function pick(id){if(id!==crewId||!guy.g)buildGuy(id);for(const c of CREW)$('c-'+c.id)?.setAttribute('aria-pressed',c.id===id);try{localStorage.setItem('ftt3d-crew',id)}catch{}}
function face(c){ // portrait for the picker
  const s=new THREE.Scene(),cm=new THREE.PerspectiveCamera(22,1,.1,60),o=makeBody(c),sz=R.getSize(new THREE.Vector2()),pr=R.getPixelRatio();
  o.g.scale.setScalar(1);o.arms.forEach(a=>{a.o.position.set(a.s*.74*o.wide,4.1,.05);a.a.scale.y=1.8;a.hn.position.y=-1.8});s.environment=scene.environment;s.background=new THREE.Color('#f3dfc6');const l=new THREE.DirectionalLight('#fff',2.2);l.position.set(-3,6,8);s.add(o.g,l,new THREE.HemisphereLight('#fff','#a87a66',.8));
  cm.position.set(1.2,5.2,7.6);cm.lookAt(0,4.95,0);R.setPixelRatio(1);R.setSize(144,144,false);R.render(s,cm);const u=R.domElement.toDataURL('image/png');R.setPixelRatio(pr);R.setSize(sz.x,sz.y,false);return u;
}

/* ---------- Controls ---------- */
let paused=false;
function pause(on){ // the sheet covers the truck, so pausing is a break and not extra planning time
  if(on===paused||(on&&state!=='play'&&state!=='tier'))return;paused=on;$('paused').hidden=!on;for(const k in keys)keys[k]=0;acc=0;
  if(on){$('pnote').textContent=`Tier ${min(TIERS,stats.cur.length+1)} of ${TIERS}, ${fillPct()}% full`;$('resume').focus({preventScroll:true})}else wake();
}
const canMove=()=>!paused&&state==='play'&&act&&(act.mode==='hold'||act.mode==='lower');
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
  $('turn').onclick=turn;$('go').onclick=letGo;$('start').onclick=$('again').onclick=start;$('trip').onclick=nextTrip;$('leave').onclick=()=>showEnd(1);$('reset').onclick=()=>{level=0;saveLevel();showIntro()};$('pause').onclick=()=>pause(true);$('resume').onclick=()=>pause(false);$('restart').onclick=start;document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(true)});
  $('swap').onclick=$('pswap').onclick=()=>{pause(false);timers=[];clear();clearWalls();door.visible=false;demo();showIntro()};
  $('snd').onclick=()=>{soundOn=!soundOn;$('snd').setAttribute('aria-pressed',soundOn);$('wav').style.opacity=soundOn?1:0;wake()};
  addEventListener('keydown',e=>{const k=e.key;if((k==='p'||k==='P'||k==='Escape')&&!e.repeat){pause(!paused);return}if(paused)return;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(k)&&state==='play'){e.preventDefault();if(e.target.blur&&e.target!==document.body)e.target.blur()}keys[k]=1;if(e.repeat)return;if(k==='ArrowUp')turn();if(k==='ArrowDown'||k===' ')letGo()});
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
  if(paused){paint(0);return}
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
  for(const it of items){slosh(it,dt);for(const d of it.dr||[]){const p=d.body.getPosition();d.g.position.x=p.x;d.g.position.y=p.y;d.g.position.z=d.z;d.g.rotation.z=d.body.getAngle()+(it.turned||0);if(it.turned){const c=it.body.getPosition(),x=p.x-c.x,y=p.y-c.y,k=it.turned;d.g.position.x=c.x+x*cos(k)-y*sin(k);d.g.position.y=c.y+x*sin(k)+y*cos(k)}}}
  for(const l of loose){const p=l.body.getPosition();l.g.position.x=p.x;l.g.position.y=p.y;l.g.rotation.z=l.body.getAngle()}
  for(const it of items)if(it.fly){const f=it.fly;f.t=min(1,f.t+dt/.34);const e=1-Math.pow(1-f.t,3),c=it.g.position,sc=QS+(1-QS)*e,ox=(f.x-c.x)*(1-e),oy=(f.y-c.y)*(1-e)+sin(e*PI)*.8,oz=f.z*(1-e);
    for(const d of it.dr||[]){d.g.position.set(c.x+ox+(d.g.position.x-c.x)*sc,c.y+oy+(d.g.position.y-c.y)*sc,d.z*sc+oz);d.g.scale.setScalar(sc)}
    c.x+=ox;c.y+=oy;c.z=oz;it.g.scale.multiplyScalar(sc);it.g.rotation.z+=f.r*(1-e);if(f.t>=1){it.fly=null;for(const d of it.dr||[])d.g.scale.setScalar(1)}}
  moveGuy(dt);moveBits(dt);moveGuide();moveRoom(dt);moveWalls(dt);
  if(door.visible){doorT=min(1,doorT+dt*1.5);const h=H*doorT*doorT;door.scale.y=max(.01,h);door.position.y=H-h/2}
  shake=max(0,shake-dt*1.3);const s=shake*shake*2.4,ax=(act?act.body.getPosition().x:0)*.32;view.x=(view.x||0)+(ax-(view.x||0))*min(1,dt*3);
  cam.position.set(view.x+(random()-.5)*s,view.y+4.2+(random()-.5)*s,view.dist);cam.lookAt(view.x*.25,view.y,0);
  R.render(scene,cam);
}
function demo(){ // a loaded truck behind the title
  for(const q of qv)drop(q.g);qv=[];bag=packHome();syncRoom();
  state='demo';[['fridge',-5.8,2.9],['couch',-.6,1.5],['dresser',-1.2,4.3],['washer',-5.9,7.4],['ward',6.3,2.1],['tv',-1.3,7.1],['small',-5.8,9.8],['plant',6.2,5.6],['love',3.2,5.6]].forEach(([k,x,y])=>makeItem(k,x,y));
  for(let i=0;i<260;i++)tick(1/120);
  const c=makeItem('dish',4,2);for(let i=0;i<200;i++)tick(1/120);guy.x=2.4;state='intro';
}
async function boot(){
  if(!window.THREE||!window.planck){$('wait').textContent='The game files did not load. Check your connection and reload.';return}
  const L=new THREE.TextureLoader();
  await Promise.all([...['wood','cardboard','fabric','metal'].map(n=>L.loadAsync(`tex/${n}.jpg`).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;TEX[n]=t})),
    Promise.race([Promise.all([document.fonts.load('40px "Permanent Marker"'),document.fonts.load('900 40px Archivo')]),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})]);
  setupScene();fit();buildWorld();setupBits();try{crewId=localStorage.getItem('ftt3d-crew')||'dale'}catch{}buildGuy(crewId);setupWorld();setupGuide();bind();demo();
  try{level=clamp(+localStorage.getItem('ftt3d-level')|0,0,12)}catch{}showIntro();$('wait').remove();$('intro').hidden=false;requestAnimationFrame(frame);
}
window.game={get items(){return items},get act(){return act},get state(){return state},get stats(){return stats},start,turn,letGo,tick,paint,box,hurt:q=>hurt(q),setX:x=>tx=x,make:makeItem,clear,fillPct,H,W,set state(s){state=s},get bag(){return bag},get loose(){return loose},set level(l){level=l},get level(){return level},nextTrip,speedNow,pick,get walls(){return walls},get room(){return qv},leave:()=>showEnd(1),cam:()=>cam,info:()=>R.info.render};
boot().catch(e=>{console.error(e);$('wait').textContent='Something went wrong starting the game. Please reload.'});
}
