(()=>{
'use strict';
const P=Physics,$=id=>document.getElementById(id),{v,add,sub,scale,norm,rot,angle,clamp,rad,deg,distance,len}=P;
const colors=['#78e4bf','#e7bf5a','#ed8277'],compColors=['#64b5ff','#fb96b4','#bb9bff','#fff1a6','#64dedc','#ff9d63'];
const pocketNames=['左上角袋','上中袋','右上角袋','右下角袋','下中袋','左下角袋'];
const modes={
 spin:{name:'杆法与旋转',title:'杆法与旋转',desc:'观察高杆、中杆、低杆和九点击球的旋转与母球路线。',presets:['直球定杆','高杆跟进','低杆回拉','中杆半球','自然滚动','高左塞','低右塞','低杆转定杆','低杆效率','0.2R力度控制'],lesson:'固定球位，分别试中杆、高杆和低杆。中杆不等于撞球瞬间无旋：白球滑动时会逐渐形成自然滚动；远距离定杆通常需要适当低杆。'},
 sidespin:{name:'加塞与让点',title:'加塞与让点',desc:'区分初始偏移、回弯和球间摩擦造成的目标球偏移。',presets:['中距离左塞','近距离','远距离','小力远球','平移加塞','支点加塞','重塞难度','天然支点对照','40%齿轮外塞','三效应分解'],lesson:'固定球位，先以平移式加塞比较三种力量，再切换支点式。初始反向偏移角主要取决于击点和球杆；慢球回弯较早。不能仅凭加塞方向断定最后偏到哪一侧。'},
 position:{name:'碰撞与走位',title:'碰撞与走位',desc:'练习碰撞厚薄、切线、自然滚动、回拉和指定停球点。',presets:['半球自然滚动','半球定杆','大角度薄球','厚球回拉','近库缓速球','安全走位','3/4球','1/4球','45°定杆','三倍角低杆','切线小跟小拉','自然滚动三档力度','直球跟杆行程'],lesson:'先看碰球时的高低旋，而非杆头名称。接近无前后旋的斜碰趋近切线；自然滚动、约四分之一至四分之三球厚度时，30°是常用近似参考。注意母球是否进袋。'},
 cushion:{name:'吃库与反弹',title:'母球吃库实验',desc:'观察一库到四库、顺反塞、反弹角、速度损失及停球点。',presets:['一库走位','二库走位','三库走位','四库走位','顺塞对照','反塞对照','直冲库边','45°双库回中','库边制动','浅角吃库'],lesson:'先用无侧塞建立镜像几何线，再比较同一角度的顺塞、反塞及力度。实际反弹会受入库方向、到库时旋转与台呢影响。所谓吸库通常是反弹角小或速度损失大，不是吸引力。'},
 bank:{name:'翻袋与传球',title:'翻袋与双目标球',desc:'用单球翻袋或双球传递，观察球间摩擦及目标球吃库。',presets:['一库翻袋','两库翻袋','三库翻袋（挑战）','四库翻袋（挑战）','直线传球','角度传球','双球走位'],lesson:'翻袋用镜像线作为初始参考，实际需要调整。传球先确定最后一球进袋方向，再反推前一球的接触点。每次碰撞都会损失速度并可能改变旋转。'},
 route:{name:'实战线路求解',title:'实战线路求解',desc:'自由摆球、设置目标袋口和停球点，添加路线节点，再搜索击球方案。',presets:['进球并走位','一库指定落点','二库指定落点','三库指定落点','四库指定落点','自由布置','进球容错'],lesson:'先拖动球位，再点「设置停球点」，也可依次添加白球路线节点。确定是否必须进袋及吃库次数，运行求解。搜索结果是当前模型中的候选；误差与难度决定是否适合实际练习。'}
};
let mode='sidespin',presetIndex=0,S,sim,comparisons=[],cursor=0,playing=false,lastTick=0,raf=0,toolMode='drag',drag=null,geom=null,solveId=0,updatePending=false;
const cp=x=>JSON.parse(JSON.stringify(x)), fmt=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—', table=()=>P.tables[S.table], mm=x=>fmt(x*1000,0)+' mm', cueName=(x,y)=>{let a=Math.abs(x)<.035?'':x>0?'左塞':'右塞';let b=Math.abs(y)<.035?'中杆':y>0?'高杆':'低杆';return b+(a?' · '+a:'')};
function potLayout(t,pocketNo,obD,cbD,cut=0){
 const pk=P.pockets(t)[pocketNo],u=norm(sub(v(t.w*.5,t.h*.5),pk)),ob=add(pk,scale(u,obD)),ghost=add(ob,scale(u,2*t.r)),cb=add(ghost,scale(rot(u,rad(cut)),Math.max(.12,cbD-2*t.r)));
 return [clampBall(cb,t),clampBall(ob,t)];
}
function clampBall(p,t){return v(clamp(p.x,t.r+.002,t.w-t.r-.002),clamp(p.y,t.r+.002,t.h-t.r-.002))}
function mirror(p,seq,t){let o=v(p.x,p.y);for(const r of [...seq].reverse()){if(r==='上')o.y=2*t.r-o.y;if(r==='下')o.y=2*(t.h-t.r)-o.y;if(r==='左')o.x=2*t.r-o.x;if(r==='右')o.x=2*(t.w-t.r)-o.x;}return o}
function railSequence(n){return ['上','下','上','下'].slice(0,clamp(n,0,4))}
function layout(mode,idx,tableName){
 const t=P.tables[tableName],w=t.w,h=t.h,base={...P.defaultParams,table:tableName,balls:[],target:v(w*.43,h*.70),waypoints:[],pocket:2,railGoal:-1,mustPot:false,aimMode:'pot',heading:0,bankSequence:['上'],railSequence:[],sceneMode:mode,sceneIndex:idx};
 const factor=w/3.569;
 let m=modes[mode];
 if(mode==='spin'){
  const setup=[[0,.45,0,0,2.3],[0,.85,0,.42,2.4],[0,.72,0,-.44,2.5],[30,.56,0,0,2.4],[30,1.02,0,.4,1.8],[25,.87,.32,.32,2.3],[25,.8,-.32,-.32,2.8],[0,1.12,0,-.37,2.4],[0,1.25,0,-.4,3],[0,.80,0,.20,1.1]][idx];
  [base.tipX,base.tipY,base.speed]=setup.slice(2);
  base.balls=potLayout(t,2,1.04*factor,setup[1]*factor,setup[0]);
  if(idx===0||idx===3){base.tipY=stunOffset(base,t);}if(idx===9){base.balls=[v(w*.18,h*.50)];base.aimMode='manual';base.heading=0;base.target=v(w*.70,h*.50);base.speed=.65;}
 }else if(mode==='sidespin'){
  const ds=[1.10,.45,1.95,1.75,1.10,1.10,1.35,.45,.65,1.15][idx];
  base.balls=potLayout(t,2,Math.min(.80*factor,1.05),ds*factor,0);
  base.tipX=idx===6?.52:.34;base.speed=idx===3?1.35:2.4;base.method=idx===5||idx===7?'pivot':'parallel';base.elevation=idx===7?0:5;
  if(idx===7){base.bridge=base.naturalPivot;base.speed=3.4;}if(idx===8||idx===9){base.balls=potLayout(t,2,.85*factor,ds*factor,30);base.tipX=idx===8?.20:.32;base.tipY=.20;base.speed=2.5;}
 }else if(mode==='position'){
  const opts=[[30,.35,1.8],[30,-.16,2.3],[57,.32,2.0],[12,-.47,2.5],[25,.18,1.2],[45,0,1.5],[14.4775,.4,2],[48.5904,.4,2],[45,-.25,2.6],[30,-.42,3],[25,0,2.1],[30,.4,2.0],[0,.4,.85]][idx];
  base.balls=potLayout(t,2,1.04*factor,(idx===10?.50:.90)*factor,opts[0]);base.tipY=opts[1];base.speed=opts[2];base.mustPot=idx!==5;if(idx===1||idx===8||idx===10)base.tipY=stunOffset(base,t);base.showAngles=true;
  base.target=v(w*.36,h*.66);if(idx===12){base.balls=[v(w*.18,h*.50),v(w*.33,h*.50)];base.aimMode='manual';base.heading=0;}if(idx===4)base.target=v(w*.55,h*.97);
 }else if(mode==='cushion'||(mode==='route'&&idx>=1&&idx<=4)){
  let n=mode==='route'?idx:idx<=3?idx+1:1;
  base.balls=[v(w*.17,h*(idx===6?.7:.26))];base.target=v(w*.75,h*.57);
  base.railGoal=n;base.aimMode='rail';base.railSequence=railSequence(n);const railing={snooker:[[1,10.5],[1.75,12],[4,10.5],[4.9,7.5]],pool:[[.85,7.5],[1.6,12],[3.55,10.5],[4.9,7.5]],chinese:[[1,13.5],[1.75,12],[3.7,10.5],[4.9,6]]};[base.speed,base.aim]=railing[tableName][n-1];base.tipY=.4;
  if(mode==='cushion'&&idx===4){base.tipX=-.33;base.speed=2.15;base.aim=0;}if(mode==='cushion'&&idx===5){base.tipX=.33;base.speed=2.15;base.aim=0;}
  if(mode==='cushion'&&idx===6){base.aimMode='manual';base.heading=-90;base.speed=2.5;base.tipY=0;}
  if(mode==='cushion'&&idx>=7){base.balls=[idx===7?v(w*.18,h*.83):v(w*.07,h*.50)];base.aimMode='manual';base.railGoal=-1;base.target=v(w*.50,h*.50);base.tipY=.40;base.tipX=0;base.aim=0;base.heading=idx===7?-135:idx===8?180:-165;base.speed=idx===7?2.4:idx===8?1.7:2.3;}
 }else if(mode==='bank'){
  if(idx<=3){
   base.pocket=3;base.aimMode='bank';base.bankSequence=railSequence(idx+1);base.speed=[3.4,4.4,2.9,4.9][idx];base.aim=[-1.5,5,.5,0][idx];base.tipY=.4;
   const banks={snooker:[[.29,.46,2.25,-2.5],[.15,.75,5,-1],null,null],chinese:[[.29,.46,2,-2.75],[.29,.46,2.25,-3.25],[.29,.46,5,-.75],[.15,.75,5,-1.5]],pool:[[.29,.46,2,-3],[.29,.46,2,-3.25],[.29,.46,4.75,-1.25],[.29,.46,4.75,-1.25]]};
   const shot=banks[tableName][idx];
   base.balls=[v(w*.11,h*.60),shot?v(w*shot[0],h*shot[1]):v(w*.29,h*.46)];if(shot){base.speed=shot[2];base.aim=shot[3];base.tipY=0;}
   const aim=norm(sub(mirror(P.pockets(t)[base.pocket],base.bankSequence,t),base.balls[1]));
   base.balls[0]=clampBall(sub(base.balls[1],scale(aim,shot?.29:.5*factor)),t);
  }else{
   base.aimMode='combo';base.pocket=2;base.speed=2.5;
   const pk=P.pockets(t)[2],u=norm(sub(v(w*.5,h*.5),pk)),b2=add(pk,scale(u,.76*factor)),b1=add(b2,scale(rot(u,rad(idx===4?0:27)),.65*factor));
   base.balls=[clampBall(add(b1,scale(rot(u,rad(idx===4?0:27)),.75*factor)),t),b1,b2];base.tipY=idx===6?-.3:.12;
  }
 }else{
  base.balls=potLayout(t,2,1.02*factor,1.05*factor,35);base.tipY=.3;base.speed=2.1;base.mustPot=idx===0;base.target=v(w*.47,h*.7);
  if(idx===5){base.aimMode='manual';base.heading=-20;base.mustPot=false;}
 }
 return base;
}
function stunOffset(s,t){const g=P.geometricCut(s,t),d=g?distance(s.balls[0],g.ghost):Math.max(0,distance(s.balls[0],s.balls[1])-2*t.r),disc=s.speed*s.speed-2*s.muSlide*9.81*d;return disc>0?clamp(-(1-Math.sqrt(disc)/s.speed),-.55,0):-.55;}
function updateAimGeometry(){const t=table();S.railAim=mirror(S.target,S.railSequence||[],t);S.bankAim=mirror(P.pockets(t)[S.pocket],S.bankSequence||['上'],t);}
function setScene(m,i=0,kind=S?.table||'snooker'){solveId++;$('cancelSolve').classList.add('hide');$('solveRoute').disabled=false;mode=m;presetIndex=i;S=layout(m,i,kind);comparisons=[];$('studyResult').innerHTML='';toolMode='drag';syncTool();$('solveStatus').textContent='';renderNav();sync();update();}
function renderNav(){$('nav').innerHTML='';Object.entries(modes).forEach(([id,m])=>{let b=document.createElement('button');b.textContent=m.name;b.className=id===mode?'active':'';b.onclick=()=>setScene(id);$('nav').append(b)});$('presets').innerHTML='';modes[mode].presets.forEach((p,i)=>{let b=document.createElement('button');b.textContent=p;b.className=i===presetIndex?'active':'';b.onclick=()=>setScene(mode,i);$('presets').append(b)});$('sceneTitle').textContent=modes[mode].title;$('sceneDesc').textContent=modes[mode].desc;}
function setTip(x,y){if(S.method==='center'&&Math.abs(x)>.001)S.method='parallel';const d=len(x,y);if(d>.55){x*=.55/d;y*=.55/d;}S.tipX=x;S.tipY=y;sync();schedule();}
function signed(n){return (n>0?'+':'')+fmt(n,1)}
function aimName(a){if(Math.abs(a)<.05)return '不额外让点';if(Math.abs(S.tipX)<.025)return (a>0?'向左':'向右')+' '+fmt(Math.abs(a),1)+'°';return (Math.sign(a)===Math.sign(S.tipX)?'同方向':'反方向')+' '+fmt(Math.abs(a),1)+'°';}
function sync(){
 const t=table(),a=P.calcAim(S,t);
 for(const id of ['tipX','tipY','speed','method','bridge','naturalPivot','aim','aimMode','heading','pocket','railGoal'])$(id).value=S[id]??0;
 $('tableType').value=S.table;$('ballCount').value=S.balls.length-1;$('mustPot').checked=S.mustPot;$('tipXOut').textContent=Math.abs(S.tipX)<.015?'无侧塞':(S.tipX>0?'左塞 ':'右塞 ')+mm(Math.abs(S.tipX)*t.r);
 $('tipYOut').textContent=Math.abs(S.tipY)<.015?'中杆':(S.tipY>0?'高杆 ':'低杆 ')+mm(Math.abs(S.tipY)*t.r);
 $('tipLabel').textContent=cueName(S.tipX,S.tipY)+'　偏心 '+fmt(len(S.tipX,S.tipY)*100,0)+'% 球半径';
 $('speedOut').textContent=fmt(S.speed,2)+' m/s · '+(S.speed<1.4?'小力':S.speed<2.9?'中力':'大力');
 $('bridgeOut').textContent=fmt(S.bridge*100,1)+' cm';$('naturalPivotOut').textContent=fmt(S.naturalPivot*100,1)+' cm';$('pivotHint').textContent=S.method==='pivot'?(Math.abs(S.bridge-S.naturalPivot)<.005?'手架≈天然支点：短快平杆初始偏移抵消':S.bridge<S.naturalPivot?'手架短于天然支点：杆轴补偿偏多':'手架长于天然支点：杆轴补偿偏少'):'天然支点决定球杆偏移；手架距离仅支点加塞时影响补偿。';$('aimOut').textContent=aimName(S.aim);
 $('headingOut').textContent=fmt(S.heading,1)+'°（右为 0°）';
 $('bridgeGroup').classList.toggle('hide',mode!=='sidespin'&&S.method!=='pivot');$('headingGroup').classList.toggle('hide',S.aimMode!=='manual');
 $('methodNote').textContent=S.method==='pivot'?'支点自身产生 '+fmt(Math.abs(a.pivot),2)+'° '+(a.pivot?'同方向角度补偿':'角度补偿')+'，还可额外调整。':S.method==='parallel'?'击点横移，杆轴方向维持；必须自行评估让点。':'侧塞为零，高低杆仍有效。';
 $('distanceGroup').classList.toggle('hide',S.balls.length<2);$('solvePot').disabled=S.balls.length<2;
 if(S.balls.length>1){const cbD=distance(S.balls[0],S.balls[1]),obD=distance(S.balls[1],P.pockets(t)[S.pocket]);$('cbDist').max=t.w*1.09;$('obDist').max=t.w*1.09;$('cbDist').value=cbD;$('obDist').value=obD;$('cbDistOut').textContent=fmt(cbD,2)+' m';$('obDistOut').textContent=fmt(obD,2)+' m';}
 for(const id of ['showRef','showSpin','showTrail','effectSquirt','effectSwerve','effectThrow','showAngles','showStages'])$(id).checked=S[id]!==false;
 const d=len(S.tipX,S.tipY),difficult=d>.46||S.speed>4||S.elevation>12;
 $('difficulty').textContent=difficult?'高难度 / 易失误':'常规练习';
 $('difficulty').style.color=difficult?'#f3d291':'';
 $('tipWarning').classList.toggle('hide',!difficult);
 $('tipWarning').textContent=(d>.46?'击点接近实用偏心上限，容易滑杆； ': '')+(S.speed>4?'高速、高精度击球要求较高； ': '')+(S.elevation>12?'较大仰角增加弧线与跳球可能； ':'')+'模拟不保证业余球手可稳定复现。';
 $('routeList').innerHTML='';S.waypoints.forEach((p,i)=>{const z=document.createElement('span');z.textContent=(i+1)+' · '+fmt(p.x,1)+', '+fmt(p.y,1);$('routeList').append(z)});let end=document.createElement('span');end.textContent='停球点 · '+fmt(S.target.x,2)+', '+fmt(S.target.y,2);$('routeList').append(end);
 buildAdvanced(false);drawTip();
 [...$('nine').children].forEach(b=>b.classList.toggle('active',Math.abs(+b.dataset.x-S.tipX)<.02&&Math.abs(+b.dataset.y-S.tipY)<.02));
}
let canvas=$('table'),c=canvas.getContext('2d');
function resize(){const b=canvas.getBoundingClientRect(),dpr=Math.min(3,window.devicePixelRatio||1);if(!b.width)return;canvas.width=Math.round(b.width*dpr);canvas.height=Math.round(b.height*dpr);draw();}
new ResizeObserver(resize).observe(canvas);
function drawTip(){if(!S)return;const x=$('tip'),ctx=x.getContext('2d');let center=130,R=112;ctx.clearRect(0,0,260,260);let g=ctx.createRadialGradient(90,74,12,135,138,112);g.addColorStop(0,'#fff');g.addColorStop(.7,'#edeee7');g.addColorStop(1,'#adb6b2');ctx.beginPath();ctx.arc(center,center,R,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#d2dfd6';ctx.stroke();ctx.setLineDash([4,5]);ctx.strokeStyle='#7b978b';ctx.beginPath();ctx.arc(center,center,R*.55,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);for(const a of [-.34,0,.34])for(const b of [-.34,0,.34]){ctx.beginPath();ctx.arc(center+a*R,center-b*R,5,0,Math.PI*2);ctx.fillStyle='#7c9690';ctx.fill();}const geo=P.geometricCut(S);if(geo&&Math.abs(geo.cut)>=1&&mode==='sidespin'){ctx.beginPath();ctx.arc(center-geo.gear*R,center,8,0,Math.PI*2);ctx.strokeStyle='#c78423';ctx.lineWidth=4;ctx.stroke();}const sx=center-S.tipX*R,sy=center-S.tipY*R;ctx.beginPath();ctx.arc(sx,sy,12,0,Math.PI*2);ctx.fillStyle='#185941';ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#75e4b2';ctx.stroke();ctx.beginPath();ctx.arc(sx,sy,3,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();}
function plotLine(points,color,width=2,dash=[]){if(points.length<2)return;c.beginPath();points.forEach((p,i)=>{let a=screen(p);i?c.lineTo(a.x,a.y):c.moveTo(a.x,a.y)});c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
function screen(p){return v(geom.x+p.x*geom.s,geom.y+p.y*geom.s)}
function world(px,py){return v((px-geom.x)/geom.s,(py-geom.y)/geom.s)}
function circle(pos,r,fill,stroke,w=1){const p=screen(pos);c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}}
function label(p,str,fill='#e4f4e9',size=12){let z=screen(p);c.fillStyle=fill;c.font='600 '+size+'px sans-serif';c.textAlign='center';c.fillText(str,z.x,z.y);}
function draw(){
 if(!S||!canvas.width)return;const t=table(),W=canvas.width,H=canvas.height,dpr=Math.min(3,window.devicePixelRatio||1),pad=Math.max(21*dpr,W*.042);
 let sc=Math.min((W-2*pad)/t.w,(H-2*pad)/t.h);geom={s:sc,x:(W-t.w*sc)/2,y:(H-t.h*sc)/2};const {x,y,s}=geom,tw=t.w*s,th=t.h*s,rail=pad*.65,R=t.r*s;
 c.clearRect(0,0,W,H);c.fillStyle='#101a16';c.fillRect(0,0,W,H);
 let wood=c.createLinearGradient(0,y-rail,0,y+th+rail);wood.addColorStop(0,'#6f4c31');wood.addColorStop(.15,'#50331f');wood.addColorStop(.8,'#3c2719');wood.addColorStop(1,'#785236');
 c.fillStyle=wood;c.beginPath();c.roundRect(x-rail,y-rail,tw+2*rail,th+2*rail,Math.max(5*dpr,rail*.42));c.fill();c.strokeStyle='#968264';c.lineWidth=dpr;c.stroke();
 c.fillStyle='#134e38';c.fillRect(x-rail*.30,y-rail*.30,tw+rail*.60,th+rail*.60);
 let cloth=c.createLinearGradient(x,y,x+tw,y+th);cloth.addColorStop(0,'#24764e');cloth.addColorStop(1,'#155a42');c.fillStyle=cloth;c.fillRect(x,y,tw,th);
 c.strokeStyle='#2d8a61';c.lineWidth=2*dpr;c.strokeRect(x,y,tw,th);
 // subtle weave and real table marks rather than a game board
 c.save();c.globalAlpha=.12;c.strokeStyle='#a4e2bd';c.lineWidth=.4*dpr;for(let yy=y+8*dpr;yy<y+th;yy+=9*dpr){c.beginPath();c.moveTo(x,yy);c.lineTo(x+tw,yy);c.stroke()}c.restore();
 if(S.table==='snooker'){const baulk=.737*s;c.strokeStyle='#d0e1c2aa';c.lineWidth=.8*dpr;c.beginPath();c.moveTo(x+baulk,y);c.lineTo(x+baulk,y+th);c.stroke();c.beginPath();c.arc(x+baulk,y+th/2,.292*s,Math.PI/2,Math.PI*1.5);c.stroke();for(const spot of [v(.737,t.h/2),v(t.w/2,t.h/2),v(t.w-.324,t.h/2),v(t.w*.75,t.h/2)])circle(spot,1.7*dpr,'#bee3cf99');}
 for(let i=1;i<8;i++){c.fillStyle='#d7cbbb';c.fillRect(x+i*tw/8-1.5*dpr,y-rail*.72,3*dpr,3*dpr);c.fillRect(x+i*tw/8-1.5*dpr,y+th+rail*.50,3*dpr,3*dpr)}
 for(let i=1;i<4;i++){c.fillStyle='#d7cbbb';c.fillRect(x-rail*.72,y+i*th/4-1.5*dpr,3*dpr,3*dpr);c.fillRect(x+tw+rail*.50,y+i*th/4-1.5*dpr,3*dpr,3*dpr)}
 const pks=P.pockets(t);pks.forEach((p,i)=>{circle(p,t.mouth*s*.78,'#0c1511','#322d23',2*dpr);if(i===S.pocket)circle(p,t.mouth*s*.96,null,'#e7c77a',2*dpr);});
 // Geometric/route guides
 c.save();c.beginPath();c.rect(x,y,tw,th);c.clip();
 const a=P.calcAim(S,t),start=S.balls[0];
 if(S.showRef){
  let targetLine=add(start,scale(a.base,t.w*1.5));plotLine([start,targetLine],'#d4e5d889',1.4*dpr,[6*dpr,7*dpr]);
  plotLine([start,add(start,scale(a.cue,t.w))],'#f1e4b5b0',1.2*dpr,[3*dpr,6*dpr]);
  // draw shaft ending behind the cue ball; axis is offset for a sidespin hit
  const lhs=v(a.cue.y,-a.cue.x),hit=add(start,scale(lhs,a.x*t.r)),behind=add(hit,scale(a.cue,-.64));plotLine([behind,add(hit,scale(a.cue,-t.r*.85))],'#dac39b',4*dpr);plotLine([add(hit,scale(a.cue,-.11)),add(hit,scale(a.cue,-t.r*.85))],'#f3efdc',2*dpr);
  if(S.balls[1]&&S.aimMode==='pot'){const ob=S.balls[1],dir=norm(sub(pks[S.pocket],ob)),gh=sub(ob,scale(dir,2*t.r));circle(gh,R,null,'#f1f1dbad',1.2*dpr);plotLine([ob,pks[S.pocket]],'#e8d0949c',1.3*dpr,[4*dpr,5*dpr]);}
  if(sim?.firstImpact&&!S.showAngles){let e=sim.firstImpact,at=v(e.x,e.y),tan=v(-e.normal.y,e.normal.x);plotLine([add(at,scale(tan,-.55)),add(at,scale(tan,.55))],'#efebc273',1.1*dpr,[3*dpr,6*dpr]);}
 }
 if(sim&&mode==='sidespin'&&S.showRef){const a=sim.aim;if(S.effectSquirt&&Math.abs(a.sq)>.01)plotLine([start,add(start,scale(a.initial,.8))],'#f39686',1.7*dpr,[4*dpr,3*dpr]);const e=sim.firstImpact;if(e&&S.effectThrow){const ob=v(e.ox,e.oy);plotLine([ob,add(ob,scale(e.normal,.6))],'#ffe59a',1.4*dpr,[3*dpr,4*dpr]);}}
 if(sim?.firstImpact&&S.showAngles){const e=sim.firstImpact,at=v(e.x,e.y),refs=P.angleRefs(e);if(refs){for(const [dir,name,color,ok] of [[refs.stun,'90°','#ffffff',true],[refs.roll,'30°','#71dbff',refs.rollValid],[refs.draw,'3×','#d6a7ff',refs.drawValid]]){if(!ok)continue;const end=add(at,scale(dir,.72));plotLine([at,end],color,1.6*dpr,[5*dpr,4*dpr]);label(add(at,scale(dir,.49)),name,color,11*dpr);}}}
 if(sim&&S.showStages)for(const e of sim.spinStages){const p=v(e.x,e.y);circle(p,4.3*dpr,e.kind==='stun'?'#fff0ab':'#94dbff','#142c23',dpr);label(v(p.x,p.y-.035),e.kind==='stun'?'定':'滚',e.kind==='stun'?'#fff0ab':'#94dbff',10*dpr);}
 const routePts=[start,...S.waypoints,S.target];if(mode==='route'||S.waypoints.length||S.railGoal>=0){plotLine(routePts,'#f2cf8177',1.5*dpr,[6*dpr,5*dpr]);}
 const tp=screen(S.target);c.beginPath();c.arc(tp.x,tp.y,Math.max(9*dpr,R*1.6),0,Math.PI*2);c.strokeStyle='#f0d088';c.lineWidth=2*dpr;c.setLineDash([3*dpr,3*dpr]);c.stroke();c.setLineDash([]);c.beginPath();c.moveTo(tp.x-8*dpr,tp.y);c.lineTo(tp.x+8*dpr,tp.y);c.moveTo(tp.x,tp.y-8*dpr);c.lineTo(tp.x,tp.y+8*dpr);c.stroke();
 S.waypoints.forEach((point,i)=>{circle(point,10*dpr,'#4b3d22','#f2cf81',1.5*dpr);let a=screen(point);c.font='600 '+11*dpr+'px sans-serif';c.fillStyle='#fff0ba';c.textAlign='center';c.textBaseline='middle';c.fillText(i+1,a.x,a.y);c.textBaseline='alphabetic';});
 if(S.showTrail&&sim){comparisons.forEach((k,i)=>{plotLine(k.trail[0],k.color,1.6*dpr,[5*dpr,3*dpr]);if(k.trail[1])plotLine(k.trail[1],k.color,1.1*dpr,[2*dpr,5*dpr]);});sim.trail.forEach((p,i)=>plotLine(p,colors[i],(i?1.7:2.4)*dpr));sim.events.filter(e=>e.kind==='rail'||e.kind==='hit').forEach(e=>circle(v(e.x,e.y),3.2*dpr,e.kind==='rail'?'#e9cf84':'#daffed',null));}
 c.restore();
 const f=sim?.frames[Math.min(cursor,sim.frames.length-1)],bs=f?f.balls:S.balls.map(p=>({...p,active:true,side:0,spinAngle:0}));
 bs.forEach((b,i)=>{if(!b.active)return;let pt=screen(b),r=Math.max(R*1.26,5.8*dpr);c.beginPath();c.ellipse(pt.x+r*.28,pt.y+r*.32,r*1.06,r*.90,0,0,Math.PI*2);c.fillStyle='#071d1399';c.fill();let g=c.createRadialGradient(pt.x-r*.35,pt.y-r*.42,r*.05,pt.x,pt.y,r);g.addColorStop(0,i===0?'#ffffff':i===1?'#fff1b3':'#ffc3b6');g.addColorStop(.6,i===0?'#f2f1e9':i===1?'#d9b247':'#d85b50');g.addColorStop(1,i===0?'#a6bbb1':i===1?'#9a722b':'#9e312e');circle(b,r,g,'#10251b77',dpr*.6);
 if(i&&r>7*dpr){c.font='700 '+Math.min(11*dpr,r)+'px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#292a21';c.fillText(i===1?'A':'B',pt.x,pt.y);c.textBaseline='alphabetic';}
 if(!i&&S.showSpin){
 // Two tiny opposite surface marks make all spin modes visible, including pure forward/back rotation.
 const mx=b.mx??.36,my=b.my??-.40,mz=b.mz??Math.sqrt(1-.36**2-.40**2),front=mz>=0?1:-1;
 c.save();c.beginPath();c.arc(pt.x,pt.y,r*.97,0,Math.PI*2);c.clip();
 c.beginPath();c.ellipse(pt.x+mx*front*r*.86,pt.y+my*front*r*.86,Math.max(1.6*dpr,r*.20),Math.max(1.1*dpr,r*.20*(.55+.45*Math.abs(mz))),0,0,Math.PI*2);c.fillStyle=front===1?'#b91e25':'#20252b';c.fill();c.restore();
 let spe=Math.abs(b.side||0);if(cursor===0)spe=Math.abs(S.tipX);if(spe>.01){c.beginPath();const sign=(cursor===0?S.tipX:b.side)>=0?1:-1;c.arc(pt.x,pt.y,r*1.36,-Math.PI*.8,Math.PI*.65,sign<0);c.strokeStyle='#b3fff0';c.lineWidth=1.3*dpr;c.stroke();}}
 });
}
function potResult(r,s=S){const id=s.aimMode==='combo'&&s.balls.length===3?2:1;return r.pocketed.some(p=>p.id===id&&p.pocket===s.pocket)}
function scr(r){return r.pocketed.some(p=>p.id===0)}
function nameBall(i){return ['母球','目标球 A','目标球 B'][i]||'球'}
function renderAnalysis(){
 const r=sim,a=r.aim,e=r.firstImpact,rail=r.firstRail,cb=r.balls[0],pot=potResult(r);
 const hasBall=S.balls.length>1,valid=S.balls.length>1&&e;
 const cueAdjust=S.aim+a.pivot,initAngle=angle(a.base,a.initial);
 const out=hasBall?(pot?'进指定袋':r.pocketed.some(p=>p.id>0)?'进其他袋':e?'未进指定袋':'未碰目标球'):'停球偏差 '+fmt(r.finalTarget*100,0)+' cm';
 $('metrics').innerHTML=[['初始偏移',fmt(Math.abs(a.sq),2)+'°',Math.abs(a.sq)<.01?'无侧塞偏移':'相对杆轴 · 反方向'],['总瞄准让点',fmt(Math.abs(cueAdjust),2)+'°',Math.abs(cueAdjust)<.05?'与基准方向一致':Math.abs(S.tipX)<.02?(cueAdjust>0?'向左':'向右'):(Math.sign(cueAdjust)===Math.sign(S.tipX)?'同方向':'反方向')],['母球吃库',cb.rails+' 库',rail?'第一库反弹 '+fmt(rail.out,1)+'°':'无库边碰撞'],['实验结果',out,scr(r)?'母球落袋':r.stopped?'已停稳':'达到模拟时间上限']].map(([l,value,h])=>'<div class="metric"><div class="label">'+l+'</div><b>'+value+'</b><div class="hint">'+h+'</div></div>').join('');
 $('resultLine').textContent=(hasBall?(pot?'目标球进入指定袋。':e?'未进入指定袋，尝试调整瞄准。':'母球未碰到目标球。'):'预测停球距目标 '+fmt(r.finalTarget*100,0)+' cm。')+(scr(r)?' 注意：母球落袋。':'')+(!r.stopped?' 模拟达到时间上限。':'');
 let notes=[];
 const shot=cueName(a.x,a.y);
 notes.push('<strong>击球建议：</strong>'+shot+'，母球初速 '+fmt(S.speed,2)+' m/s；击点横向 '+mm(Math.abs(a.x)*table().r)+'、纵向 '+mm(Math.abs(a.y)*table().r)+'。');
 notes.push('以几何基准为起点：'+(Math.abs(cueAdjust)<.05?'总让点约为零。':(Math.abs(a.x)<.02?(cueAdjust>0?'向左':'向右'):(Math.sign(cueAdjust)===Math.sign(a.x)?'同方向':'反方向'))+'总补偿 '+fmt(Math.abs(cueAdjust),2)+'°（支点自身 '+fmt(Math.abs(a.pivot),2)+'°，额外 '+aimName(S.aim)+'）。'));
 if(hasBall&&Math.abs(cueAdjust)>.05){let shift=Math.tan(rad(Math.abs(cueAdjust)))*distance(S.balls[0],S.balls[1]);notes.push('把总让点角度换算到当前母球—目标球距离，几何瞄准线的横向调整约 '+mm(shift)+'；这是瞄准线的几何换算，不等于实际碰撞点位移。');}
 if(Math.abs(a.x)>.02){
  notes.push('初始偏移 '+fmt(Math.abs(a.sq),2)+'°（侧塞反方向，开关'+(S.effectSquirt?'开启':'关闭')+'）；回弯开关'+(S.effectSwerve?'开启':'关闭')+'。相对几何基准的初始方向为 '+(Math.abs(initAngle)<.05?'基本重合':Math.sign(initAngle)===Math.sign(a.x)?'反方向':'同方向')+' '+fmt(Math.abs(initAngle),2)+'°。');
 }else notes.push('无侧塞：理想模型中没有侧塞引起的初始偏移。实际出杆误差没有计入。');
 if(e){const k=e.spinRatio;
   notes.push('碰球瞬间：速度 '+fmt(e.before,2)+' m/s，厚度约 '+fmt(e.ratio*100,0)+'%，切角 '+fmt(e.cut,1)+'°；'+(Math.abs(k)<.12?'接近定杆（无前后旋）':k<-.12?'仍有回旋，母球可能向回拉方向走':k>.85&&k<1.15?'近自然滚动，观察自然分离角':k>1.15?'前旋超过自然滚动，有明显跟进趋势':'已有前旋但尚未充分滚动')+'。');
   if(Math.abs(a.x)>.02&&r.deviation!==null){const turn=angle(a.initial,e.cueBefore);notes.push('从出杆到首次碰撞，白球方向变化 '+fmt(Math.abs(turn),2)+'°（'+(Math.abs(turn)<.03?'几乎未回弯':Math.sign(turn)===Math.sign(a.x)?'向侧塞反方向':'向侧塞同方向')+'）。');notes.push('到第一次碰撞时，母球中心相对几何基准线的横向偏离 '+mm(Math.abs(r.deviation))+'（'+(Math.abs(r.deviation)<.001?'约为零':Math.sign(r.deviation)===Math.sign(a.x)?'侧塞反方向':'侧塞同方向')+'）；此数值包含出杆让点，并非仅由侧塞造成。');}
   notes.push('球间摩擦使目标球偏离两球球心连线约 '+fmt(Math.abs(e.throwAngle),2)+'°'+(Math.abs(e.throwAngle)>.03?'（俯视'+(e.throwAngle>0?'顺时针':'逆时针')+'）。':'。')+' 碰撞后的即时分离角 '+fmt(e.separation,1)+'°；后续轨迹仍会随滑动转为滚动而变化。');
 }else if(hasBall)notes.push('未发生碰撞：可能是力量不足或瞄准偏差。先观察第一段轨迹，再调整。');
 if(rail){notes.push('第一库：入射 '+fmt(rail.inc,1)+'°、反弹 '+fmt(rail.out,1)+'°（均以库边法线计），反弹后 '+fmt(rail.speed,2)+' m/s（反弹瞬间速度下降 '+fmt(100*(1-rail.speed/rail.beforeSpeed),0)+'%）。到库时'+rail.running+'。'+(rail.out<20?'较接近垂直反弹。':rail.out>72?'出射接近平行库边，可能表现为贴库走。':'反弹方向不等于简单镜面角。'));}
 notes.push('母球最终位置：距指定停球点 '+fmt(r.finalTarget*100,1)+' cm；途中离目标最近 '+fmt(r.minTarget*100,1)+' cm。');
 $('explanation').innerHTML=notes.map(n=>'<p>'+n+'</p>').join('');
 const eventText=e=>e.kind==='hit'?nameBall(e.a)+' → '+nameBall(e.b)+' · 碰撞，偏转 '+fmt(Math.abs(e.throwAngle),1)+'°':e.kind==='rail'?nameBall(e.id)+' · 第 '+e.n+' 库（'+e.rail+'），'+fmt(e.inc,1)+'° → '+fmt(e.out,1)+'°；'+fmt(e.beforeSpeed,2)+' → '+fmt(e.speed,2)+' m/s；侧旋比 '+signed(e.beforeState.side??0)+' → '+signed(e.afterState.side??0):nameBall(e.id)+' · 进入'+pocketNames[e.pocket];
 $('events').innerHTML=r.events.length?r.events.map(e=>'<div class="event"><time>'+fmt(e.t,2)+'s</time><span>'+eventText(e)+'</span></div>').join(''):'<p>没有库边或球间碰撞。</p>';
 $('lesson').textContent=modes[mode].lesson;
}
function update(){
 updateAimGeometry();playing=false;cancelAnimationFrame(raf);cursor=0;
 sim=P.simulate(S);$('timeline').value=0;$('playTime').textContent='0.00 / '+fmt(sim.t,2)+' s';renderAnalysis();renderStudy();draw();renderCompare();spinReadout();
}
function schedule(){if(updatePending)return;updatePending=true;requestAnimationFrame(()=>{updatePending=false;update()});}
function animation(ts){if(!playing)return;if(!lastTick)lastTick=ts;let old=sim.frames[cursor]?.t||0,next=old+(ts-lastTick)/1000*Number($('playSpeed').value);lastTick=ts;
 // Accumulate fractional elapsed time across display frames instead of losing it at slow speeds.
 if(!Number.isFinite(animation.clock))animation.clock=old;animation.clock+=(next-old);
 while(cursor<sim.frames.length-1&&sim.frames[cursor+1].t<=animation.clock)cursor++;
 showFrame();if(cursor>=sim.frames.length-1){playing=false;lastTick=0;return}raf=requestAnimationFrame(animation);}
function spinReadout(){const f=sim?.frames[cursor]?.balls[0];if(!f)return;const speed=len(f.vx,f.vy),rpm=Math.abs(f.side)/table().r*60/(2*Math.PI),ratio=(f.rx*f.vx+f.ry*f.vy)/(speed*speed||1);$('spinReadout').textContent='母球即时状态：'+fmt(speed,2)+' m/s · '+(rpm<2?'侧旋基本停止':(f.side>0?'俯视顺时针':'俯视逆时针')+' '+fmt(rpm,0)+' rpm')+' · 侧旋/速度 '+(speed>.012?signed(f.side/speed):'—')+' · '+(speed<.02?'接近静止':ratio<-.12?'后旋':Math.abs(ratio-1)<.13?'自然滚动':ratio>1.13?'超前旋':Math.abs(ratio)<.12?'接近定杆状态':'滑动转滚动');}
function keepTableVisible(){const r=canvas.getBoundingClientRect(),h=window.visualViewport?.height||window.innerHeight;if((r.top<0||r.bottom>h)&&canvas.scrollIntoView)canvas.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});}
function showFrame(){spinReadout();$('timeline').value=sim.frames.length>1?cursor/(sim.frames.length-1)*1000:0;$('playTime').textContent=fmt(sim.frames[cursor]?.t||0,2)+' / '+fmt(sim.t,2)+' s';draw();}
$('play').onclick=()=>{if(!sim)return;keepTableVisible();if(cursor>=sim.frames.length-1)cursor=0;playing=true;lastTick=0;animation.clock=sim.frames[cursor].t;cancelAnimationFrame(raf);raf=requestAnimationFrame(animation)};
$('pause').onclick=()=>{playing=false;cancelAnimationFrame(raf);lastTick=0;};
$('rewind').onclick=()=>{keepTableVisible();playing=false;cancelAnimationFrame(raf);cursor=0;showFrame()};
$('timeline').oninput=()=>{playing=false;cancelAnimationFrame(raf);cursor=Math.round(+$('timeline').value/1000*(sim.frames.length-1));showFrame()};
function syncTool(){[['dragMode','drag'],['targetMode','target'],['wayMode','way'],['pocketMode','pocket']].forEach(([id,v])=>$(id).classList.toggle('active',toolMode===v));canvas.style.cursor=toolMode==='drag'?'grab':'crosshair';}
[['dragMode','drag'],['targetMode','target'],['wayMode','way'],['pocketMode','pocket']].forEach(([id,m])=>$(id).onclick=()=>{toolMode=m;syncTool()});
$('clearRoute').onclick=()=>{S.waypoints=[];sync();schedule()};
$('reset').onclick=()=>setScene(mode,presetIndex);
function pos(e){const r=canvas.getBoundingClientRect();return world((e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height)}
function nonOverlap(p,i){const t=table();p=clampBall(p,t);for(let loop=0;loop<3;loop++){S.balls.forEach((b,j)=>{if(i===j)return;let d=distance(p,b);if(d<2*t.r+.002){let u=d>.0001?norm(sub(p,b)):v(1,0);p=clampBall(add(b,scale(u,2*t.r+.003)),t)}})}return p}
canvas.addEventListener('pointerdown',e=>{if(!geom)return;let p=pos(e),t=table();if(toolMode==='target'){S.target=clampBall(p,t);sync();schedule();return}
 if(toolMode==='way'){if(S.waypoints.length>=8){$('solveStatus').textContent='最多 8 个路线节点。';return}S.waypoints.push(clampBall(p,t));sync();schedule();return}
 if(toolMode==='pocket'){let n=P.pockets(t).map(z=>distance(p,z));S.pocket=n.indexOf(Math.min(...n));sync();schedule();return}
 let dd=S.balls.map(z=>distance(z,p)),i=dd.indexOf(Math.min(...dd));if(dd[i]<Math.max(t.r*2.1,18/geom.s)){drag={id:i};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';}
 else if(distance(S.target,p)<Math.max(t.r*2,18/geom.s)){drag={id:'target'};canvas.setPointerCapture(e.pointerId);}
 else{let k=S.waypoints.findIndex(q=>distance(q,p)<Math.max(t.r*1.8,18/geom.s));if(k>=0){drag={id:'way',k};canvas.setPointerCapture(e.pointerId);}}
});
canvas.addEventListener('pointermove',e=>{if(!drag)return;let p=pos(e);if(drag.id==='target')S.target=clampBall(p,table());else if(drag.id==='way')S.waypoints[drag.k]=clampBall(p,table());else S.balls[drag.id]=nonOverlap(p,drag.id);sync();schedule()});
for(const ev of ['pointerup','pointercancel'])canvas.addEventListener(ev,()=>{drag=null;syncTool()});
const tip=$('tip');let tipDrag=false;function tipAt(e){const r=tip.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*260-130,y=(e.clientY-r.top)/r.height*260-130;setTip(-x/112,-y/112);}
tip.addEventListener('pointerdown',e=>{tipDrag=true;tip.setPointerCapture(e.pointerId);tipAt(e)});tip.addEventListener('pointermove',e=>{if(tipDrag)tipAt(e)});for(const ev of ['pointerup','pointercancel'])tip.addEventListener(ev,()=>tipDrag=false);
for(const y of [.34,0,-.34])for(const x of [.34,0,-.34]){const b=document.createElement('button');b.textContent=(y>0?'高':y<0?'低':'中')+(x>0?'左':x<0?'右':'');b.dataset.x=x;b.dataset.y=y;b.onclick=()=>setTip(x,y);$('nine').append(b)}
for(const id of ['tipX','tipY'])$(id).oninput=()=>setTip(id==='tipX'?+$(id).value:S.tipX,id==='tipY'?+$(id).value:S.tipY);
for(const id of ['speed','bridge','naturalPivot','aim','heading'])$(id).oninput=()=>{S[id]=+$(id).value;sync();schedule()};
document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>{S.speed=+b.dataset.speed;sync();schedule()});
$('aimZero').onclick=()=>{S.aim=0;sync();schedule()};
$('method').onchange=()=>{S.method=$('method').value;if(S.method==='center')S.tipX=0;sync();schedule()};
$('aimMode').onchange=()=>{S.aimMode=$('aimMode').value;if(S.aimMode==='manual')S.heading=deg(Math.atan2(sim.aim.base.y,sim.aim.base.x));if(S.aimMode==='combo'&&S.balls.length<3){S.balls.push(nonOverlap(v(table().w*.57,table().h*.3),S.balls.length));if(S.balls.length<3)S.balls.push(nonOverlap(v(table().w*.7,table().h*.4),S.balls.length));}if(['pot','bank'].includes(S.aimMode)&&S.balls.length<2)S.balls.push(nonOverlap(v(table().w*.62,table().h*.4),1));sync();schedule()};
$('ballCount').onchange=()=>{const n=+$('ballCount').value;while(S.balls.length>n+1)S.balls.pop();while(S.balls.length<n+1)S.balls.push(nonOverlap(v(table().w*(.43+S.balls.length*.13),table().h*.40),S.balls.length));if(n===0)S.aimMode='rail';else if(n===2)S.aimMode='combo';else if(['rail','combo'].includes(S.aimMode))S.aimMode='pot';sync();schedule()};
$('pocket').onchange=()=>{S.pocket=+$('pocket').value;sync();schedule()};
$('railGoal').onchange=()=>{S.railGoal=+$('railGoal').value;if(S.aimMode==='rail')S.railSequence=railSequence(S.railGoal);sync();schedule()};
$('mustPot').onchange=()=>{S.mustPot=$('mustPot').checked};
$('cbDist').oninput=()=>{if(S.balls.length<2)return;const ob=S.balls[1],u=norm(sub(S.balls[0],ob));S.balls[0]=nonOverlap(add(ob,scale(u,+$('cbDist').value)),0);sync();schedule()};
$('obDist').oninput=()=>{if(S.balls.length<2)return;const ob=S.balls[1],pk=P.pockets(table())[S.pocket],u=norm(sub(ob,pk)),p=nonOverlap(add(pk,scale(u,+$('obDist').value)),1),d=sub(p,ob);S.balls[1]=p;S.balls[0]=nonOverlap(add(S.balls[0],d),0);sync();schedule()};
$('tableType').onchange=()=>setScene(mode,presetIndex,$('tableType').value);
for(const id of ['showRef','showSpin','showTrail','showAngles','showStages'])$(id).onchange=()=>{S[id]=$(id).checked;draw()};
for(const id of ['effectSquirt','effectSwerve','effectThrow'])$(id).onchange=()=>{S[id]=$(id).checked;schedule()};
const advanced=[['elevation','球杆仰角',0,20,.5,'°','普通出杆保持尽可能平；较大仰角可能导致跳球，二维模型不模拟跳起。'],['muSlide','台呢滑动摩擦',.10,.30,.005,'','影响滑动转滚动、回拉和回弯时间。'],['muRoll','台呢滚动阻力',.006,.030,.001,'','越大，纯滚动球停得越早。有效系数。'],['muBall','球间摩擦',.015,.095,.005,'','影响碰撞偏转与侧旋传递；球清洁程度会改变结果。'],['railRest','库边有效恢复系数',.5,.9,.01,'','表示法线方向反弹速度比例；简化库鼻、球台和布的耦合损耗。'],['railFriction','库边切向摩擦',.05,.25,.01,'','影响反弹角及侧旋变化。'],['railSpinFriction','库边纵旋有效摩擦',0,.35,.01,'','控制碰库时前后旋改变；默认按典型直撞滚动球反弹并滑动后约损失一半速度校准。非实测库鼻模型。'],['spinDecay','侧旋衰减',.08,.45,.01,' m/s²','模拟侧旋逐渐损失的标定值。'],['swerve','回弯标定系数',0,2,.05,'','回弯为近似模型；真实轨迹还受杆角、球杆、台呢等影响。']];
function buildAdvanced(create){if(create){$('advanced').innerHTML=advanced.map(([id,n,min,max,step,unit,desc])=>'<div class="ctrl"><label for="'+id+'">'+n+' <output id="'+id+'Out"></output></label><input type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"><div class="small">'+desc+'</div></div>').join('')+'<button class="full" id="resetAdvanced">恢复默认参数</button>';advanced.forEach(([id])=>$(id).oninput=()=>{S[id]=+$(id).value;sync();schedule()});$('resetAdvanced').onclick=()=>{advanced.forEach(([id])=>S[id]=P.defaultParams[id]);sync();schedule()};}
 advanced.forEach(([id,n,min,max,step,unit])=>{if(!$(id)||!S)return;let value=S[id]??table().roll;$(id).value=value;$(id+'Out').textContent=fmt(value,step>=.1?1:step>=.01?2:3)+unit;});
}
function addCompare(s,name){if(comparisons.length>=6)comparisons.shift();const k=P.simulate(s,'fast');comparisons.push({name,trail:k.trail,color:compColors[comparisons.length%compColors.length]});}
function renderCompare(){$('compareList').innerHTML='';comparisons.forEach((k,i)=>{let d=document.createElement('div');d.className='compare-chip';let dot=document.createElement('i');dot.className='legend-dot';dot.style.background=k.color;d.append(dot,document.createTextNode(k.name));let b=document.createElement('button');b.textContent='×';b.title='删除对照';b.onclick=()=>{comparisons.splice(i,1);renderCompare();draw()};d.append(b);$('compareList').append(d)})}
$('cmpSpeed').onclick=()=>{comparisons=[];for(const [name,speed] of [['小力',.9],['中力',2.1],['大力',3.7]])addCompare({...S,speed},name+' '+speed.toFixed(1)+' m/s');renderCompare();draw()};
$('cmpSpin').onclick=()=>{comparisons=[];for(const [name,tipY] of [['低杆',-.39],['中杆',0],['高杆',.39]])addCompare({...S,tipY,tipX:Math.sign(S.tipX)*Math.min(Math.abs(S.tipX),.38)},name);renderCompare();draw()};
$('cmpMethod').onclick=()=>{comparisons=[];addCompare({...S,method:'parallel'},'平移加塞');addCompare({...S,method:'pivot'},'支点加塞');renderCompare();draw()};
$('cmpSave').onclick=()=>{addCompare(cp(S),cueName(S.tipX,S.tipY)+' '+fmt(S.speed,1));renderCompare();draw()};
$('cmpClear').onclick=()=>{comparisons=[];renderCompare();draw()};
function studyTable(headers,rows,caption=''){
 const td=x=>'<td>'+x+'</td>';return (caption?'<p>'+caption+'</p>':'')+'<table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(td).join('')+'</tr>').join('')+'</tbody></table>';
}
function spinName(k){return k==null?'静止':k<-.12?'后旋':Math.abs(k)<.12?'定杆附近':Math.abs(k-1)<.13?'自然滚动':k>1.13?'超前旋':'部分前旋';}
function ratioText(x){return x==null?'—':signed(x);}
const studyTitle={sidespin:'加塞与让点：天然支点、40%法则',spin:'杆法与旋转：滑动、定杆与力度控制',position:'碰撞与走位：90°、30°、三倍角',cushion:'吃库：入射、反弹、旋转与制动',bank:'翻袋与传球：摩擦偏转与速度传递',route:'实战走位：准度、容错与落点'};
function renderStudy(){
 const r=sim,e=r.firstImpact,t=table(),a=r.aim,geo=P.geometricCut(S),parts=[];
 $('studyTitle').textContent=studyTitle[mode];$('effectControls').classList.toggle('hide',!['sidespin','bank','position'].includes(mode));
 $('gearQuickGroup').classList.toggle('hide',mode!=='sidespin'||!geo||Math.abs(geo.cut)<1);
 $('gearText').textContent=mode==='sidespin'&&geo&&Math.abs(geo.cut)>=1?'金圈：40%几何参考 '+(geo.gear>0?'左塞 ':'右塞 ')+mm(Math.abs(geo.gear)*t.r):'';
 if(mode==='sidespin'){
  parts.push('天然支点 '+fmt(a.naturalPivot*100,1)+' cm，手架 '+fmt(S.bridge*100,1)+' cm。短快近水平击球、支点方式且两距离相等时，杆轴补偿与初始偏移相抵；长慢球还会回弯，进球还要考虑球间偏转。');
  parts.push('杆轴补偿 '+signed(a.pivot)+'°；初始反向偏移 '+signed(a.sq)+'°；相对基准初始方向 '+signed(angle(a.base,a.initial))+'°。正角为俯视顺时针；杆轴补偿单独按向左为正。');
  if(geo&&Math.abs(geo.cut)>=1)parts.push('切角基准 '+fmt(Math.abs(geo.cut),1)+'°，40%法则是球心到球心连线交点距离的40%（本球位 '+fmt(Math.abs(geo.gear)*100,1)+'% 半径，'+mm(Math.abs(geo.gear)*t.r)+' '+(geo.gear>0?'左外塞':'右外塞')+'），不是固定半径40%。');
  if(e){
   const f=e.citSlip,sl=e.slipT,gearing=Math.abs(sl)<.025?'接近齿轮无偏转':Math.abs(f)<.025?'直球侧旋造成偏转':Math.sign(f)===Math.sign(sl)?(Math.abs(sl)>Math.abs(f)?'内塞/同向摩擦增强':'抵消不足'):'外塞过量，摩擦偏转反转';
   parts.push('碰球时：法向几何侧向滑动 '+signed(f)+' m/s，计入两球侧旋后 '+signed(sl)+' m/s；'+gearing+'。实际球间偏转 '+signed(e.throwAngle)+'°'+(S.effectThrow?'':'（球间偏转已关闭）')+(geo?'；相对目标袋口方向误差 '+signed(angle(geo.n,e.obAfter))+'°。':'。'));
  }
 }
 if(e){
  const ref=P.angleRefs(e),cb=len(e.cbAfter.x,e.cbAfter.y),ob=len(e.obAfter.x,e.obAfter.y);
  parts.push('碰球：厚度 '+fmt(e.ratio*100,1)+'%，切角 '+fmt(e.cut,1)+'°，'+spinName(e.spinRatio)+'（前后旋/速度 '+ratioText(e.spinRatio)+'）；母球 '+fmt(cb,2)+' m/s，目标球 '+fmt(ob,2)+' m/s（分别约为撞击前 '+fmt(cb/e.before*100,0)+'%、'+fmt(ob/e.before*100,0)+'%，速度大小不相加为100%）。');
  if(mode==='position'&&ref)parts.push('自然滚动参考角 '+fmt(ref.rollAngle,1)+'°'+(ref.rollValid?'（在1/4–3/4球范围）':'（超出30°常用范围）')+'；定杆90°相对目标球心线，三倍角 '+fmt(ref.drawAngle,1)+'°相对来球方向的反向延长线'+(ref.drawValid?'（需要足够回旋，非任意低杆）':'（超出约40°适用范围）')+'。拖拽球位后参考线自动更新。');
  if(mode==='position'){parts.push('两球转换为滚动时的速度：母球 '+(e.cbRollSpeed==null?'未在下一次碰撞前观测到':fmt(e.cbRollSpeed,2)+' m/s')+'；目标球 '+(e.obRollSpeed==null?'未在下一次碰撞前观测到':fmt(e.obRollSpeed,2)+' m/s')+'。');parts.push('以定杆为基准，击点略高或略低即可小跟、小拉，微调切线附近路线；自然滚动球力度越大，沿切线的初始直线段通常越长。先尝试无侧塞，走位不足再用轻塞。');}
  if(mode==='position')parts.push('实战速度分配：定杆约45°切角两球速度接近；自然滚动略薄于半球时，两球转为滚动后的速度与行程接近。不要把即时速度与滑动后速度混淆。');
 }
 const initial=r.initialSpin,hit=e?.preState;
 parts.push('旋速比 Rω/v：出杆侧旋 '+ratioText(initial.side)+'，前后旋 '+ratioText(initial.long)+(hit?'；碰球侧旋 '+ratioText(hit.side)+'，前后旋 '+ratioText(hit.long):'')+'。速度接近零不计算比值；RPM相同不代表侧旋作用相同。');
 if(mode==='spin'||mode==='position'){
  const stage=r.spinStages.map(x=>(x.kind==='stun'?'后旋消失（定杆瞬间）':'开始自然滚动')+'：距出杆 '+fmt(x.dist,3)+' m').join('；');
  parts.push(stage||'首次碰球或吃库之前没有经过新的旋转转换点。');
  if(mode==='spin')parts.push('0.2R高杆是力度控制的参考（本球径 '+fmt(.2*t.r*1000,2)+' mm）。低杆要区分固定母球初速与固定球杆速度；远距离时最优击点可能不是最低点。');
 }
 const rails=r.events.filter(q=>q.kind==='rail'&&q.id===0);
 if(rails.length){parts.push('各库均以法线为角度零点，速度降幅区分反弹瞬间与再转为滚动。');parts.push(studyTable(['库','入→出角','速度前→后','侧旋比前→后','滑动后速度'],rails.map(q=>[q.n+' · '+q.rail,fmt(q.inc,1)+'→'+fmt(q.out,1)+'°',fmt(q.beforeSpeed,2)+'→'+fmt(q.speed,2),ratioText(q.beforeState.side)+'→'+ratioText(q.afterState.side),q.afterSkidSpeed==null?'未测得':fmt(q.afterSkidSpeed,2)+' ('+fmt((1-q.afterSkidSpeed/q.beforeSpeed)*100,0)+'%损失)'])));}
 if(mode==='cushion')parts.push('接近垂直入库通常比擦库损失更多速度；约45°进入短库的自然滚动球常可经两库回中，先试无塞，再微调顺逆塞。台型、库边校准与入库位置会改变结果。');
 if(mode==='route'||mode==='bank')parts.push('进球容错随球距、切角、力度和有效袋口而变。下方可在直接单目标球条件下试算左右让点窗口；当前模型未计算真实袋角和弹出，数值不能当成实战保证。留出角度、尽量沿下一杆的理想进攻线走位，比追求某一点更稳。');
 $('studyReadout').innerHTML=parts.map(q=>q.startsWith('<table')||q.startsWith('<p>')?q:'<p>'+q+'</p>').join('');
 const actions={sidespin:[['支点三档对比',comparePivot],['逐项叠加偏移/回弯/碰撞',compareEffects],['求齿轮外塞（应用并对照）',runGear],['进球容错',()=>runMargins(false)]],spin:[['近中远旋转对照',compareDrag],['求当前定杆击点',findStun],['低杆效率扫描',compareDraw],['0.2R力度控制对照',compareSpeedControl]],position:[['90/30/三倍角对照',compareAngles],['切线小跟/定杆/小拉',compareStunFine],['滚动球三档力度',compareRollSpeed],['直球跟杆行程对照',compareFollowDistance],['3/4、半球、1/4对照',compareThickness],['求定杆击点',findStun],['测进球容错',()=>runMargins(false)]],cushion:[['顺逆塞对照',compareRail],['垂直与浅角制动',compareBrake]],bank:[['比较球间偏转开关',compareEffects],['测进球容错（直进袋）',()=>runMargins(false)]],route:[['当前力度容错',()=>runMargins(false)],['小中大力容错对照',()=>runMargins(true)],['比较杆法走位',compareAngles]]};
 $('studyActions').innerHTML='';for(const [name,fn] of actions[mode]){const b=document.createElement('button');b.textContent=name;b.onclick=fn;$('studyActions').append(b);}
}
function studyMessage(s){$('studyResult').innerHTML='<p>'+s+'</p>';}
function storeCompare(z,name,r){if(comparisons.length>=6)comparisons.shift();comparisons.push({name,trail:r.trail,color:compColors[comparisons.length%compColors.length]});}
function studyRows(headers,rows,caption){$('studyResult').innerHTML=studyTable(headers,rows,caption);renderCompare();draw();}
function snapshotRow(z,name,r){const e=r.firstImpact,geo=P.geometricCut(z);return [name,e?fmt(e.cut,1)+'°':'未碰球',e?ratioText(e.spinRatio):'—',e?ratioText(e.preState.side):'—',e?signed(e.throwAngle)+'°':'—',geo&&e?signed(angle(geo.n,e.obAfter))+'°':'—',potResult(r,z)?'进袋':'未进袋'];}
function comparePivot(){
 comparisons=[];const rows=[];
 for(const factor of [.7,1,1.3]){let bridge=clamp(S.naturalPivot*factor,.08,.55),z={...S,method:'pivot',bridge},r=P.simulate(z,'fast'),name=fmt(bridge*100,1)+' cm';storeCompare(z,name,r);rows.push([name,signed(angle(r.aim.base,r.aim.initial))+'°',...snapshotRow(z,name,r).slice(1)]);}
 studyRows(['手架','出杆净偏移','切角','前后旋比','侧旋比','摩擦偏转','袋口方向误差','进球'],rows,'只变手架长度（支点加塞），其余固定；当前额外让点也保留。若范围限制导致某档截断，表格使用实际长度。');
}
function compareEffects(){
 comparisons=[];const rows=[];
 for(const [name,ss,sw,th] of [['全部关闭',false,false,false],['仅初始偏移',true,false,false],['偏移+回弯',true,true,false],['三者叠加',true,true,true]]){const z={...S,effectSquirt:ss,effectSwerve:sw,effectThrow:th},r=P.simulate(z,'fast');storeCompare(z,name,r);rows.push(snapshotRow(z,name,r));}
 studyRows(['条件','切角','前后旋比','侧旋比','摩擦偏转','袋口方向误差','进球'],rows,'球位、击点、力度与杆轴方向固定；这些是人为隔离的物理对照，并非现实可选择关闭的作用。彩色实线/虚线分别对应母球与目标球对照轨迹。');
}
function runGear(){
 const g=P.geometricCut(S);if(!g||Math.abs(g.cut)<1){studyMessage('请先摆一个非直球的单目标球，设基准瞄准为目标袋口，再求外塞。');return;}
 const solved=P.solveGear(S);if(!solved){studyMessage('当前球位或力量未找到稳定碰撞候选，请尝试较近距离或中等力度。');return;}
 const best=solved.z,sign=Math.sign(g.cut),x=Math.abs(best.tipX),max=Math.sqrt(Math.max(0,.55**2-best.tipY**2)),rows=[];
 comparisons=[];for(const [name,k] of [['不足',.6],['抵消候选',1],['过量',1.35]]){const q=P.aimForContact({...best,tipX:sign*Math.min(max,x*k)},g);if(!q){rows.push([name,'未找到碰撞','—','—','—']);continue;}const r=P.simulate(q.z,'fast');storeCompare(q.z,name,r);rows.push([name,mm(Math.abs(q.z.tipX)*table().r),signed(q.z.aim)+'°',signed(q.e.slipT)+' m/s',signed(q.e.throwAngle)+'°']);}
 S={...best};sync();update();
 studyRows(['状态','横向击点','额外让点','接触滑动','目标球摩擦偏转'],rows,(solved.feasible?'已应用模型内的抵消候选。':'可用击点范围内未完全抵消，已应用误差最小候选。')+' 各档同时微调瞄准以保持几何切角，避免把瞄准变化误认为摩擦偏转；实际过量时若达到偏心上限，未必能实现反向。');
}
$('gearQuick').onclick=runGear;
function compareDrag(){
 if(S.balls.length!==2){studyMessage('请摆一颗目标球后对照。');return;}
 const g=P.geometricCut(S),start=S.balls[0],ob=S.balls[1],dir=g?g.d:norm(sub(ob,start)),ghost=g?g.ghost:sub(ob,scale(dir,2*table().r)),t=table(),rows=[];comparisons=[];
 for(let d of [.25,.85,1.50]){const p=clampBall(sub(ghost,scale(dir,d*t.w/3.569)),t),z={...S,balls:[p,{...ob}]},r=P.simulate(z,'fast'),e=r.firstImpact;const nm=fmt(distance(p,ob),2)+' m';storeCompare(z,nm,r);rows.push([nm,e?spinName(e.spinRatio):'未碰球',e?ratioText(e.spinRatio):'—',e?ratioText(e.preState.side):'—',r.spinStages.map(q=>q.kind==='stun'?'定 '+fmt(q.dist,2)+'m':'滚 '+fmt(q.dist,2)+'m').join('；')||'—']);}
 studyRows(['母球-目标球','撞球旋转','前后旋比','侧旋比','转换距离'],rows,'同一击点、速度、切角。如果球台边缘限制距离，显示实际球位距离。');
}
function findStun(){
 if(S.balls.length<2){studyMessage('请先放目标球。');return;}
 let best=null;for(let y=-.55;y<=.12;y+=.025){const z={...S,tipY:y,tipX:Math.sign(S.tipX)*Math.min(Math.abs(S.tipX),Math.sqrt(Math.max(0,.55**2-y*y)))},r=P.simulate(z,'contact');if(r.firstImpact){const score=Math.abs(r.firstImpact.spinRatio);if(!best||score<best.score)best={z,score};}}
 if(!best){studyMessage('没有碰到目标球，请先调整瞄准或力度。');return;}
 S=best.z;sync();update();studyMessage('已应用当前模型中最接近无前后旋的击点：'+cueName(S.tipX,S.tipY)+'，'+(best.score<.12?'接近定杆。':'仍有前后旋；请调整力度或距离再试。')+' 直球才是停球；斜球则沿近似切线。');
}
function preRailDraw(r){
 const e=r.firstImpact;if(!e)return null;const end=r.events.find(q=>q.t>e.t+1e-6&&(q.kind==='rail'&&q.id===0||q.kind==='pocket'&&q.id===0||q.kind==='hit'&&(q.a===0||q.b===0))),d=norm(e.cueBefore),p=v(e.x,e.y);let best=0;for(const f of r.frames){if(f.t<e.t||end&&f.t>end.t)continue;const b=f.balls[0];best=Math.max(best,-((b.x-p.x)*d.x+(b.y-p.y)*d.y));}return {best,limited:!!end};
}
function compareDraw(){
 const geo=P.geometricCut(S);if(!geo||Math.abs(geo.cut)>5){studyMessage('低杆效率建议在近直球、无侧旋条件下研究，选「低杆效率」预设或摆成直球。');return;}
 let rows=[],bestFixed=null,bestStroke=null;const cases=[];
 for(let j=0;j<=11;j++){const y=-j*.05,base={...S,method:'parallel',tipX:0,tipY:y,aim:0},fixed=P.simulate(base),z={...base,speed:P.cueSpeedEquivalent(S.speed,Math.abs(y),table())},stroke=P.simulate(z),f=preRailDraw(fixed),g=preRailDraw(stroke);rows.push([fmt(-y*100,0)+'%R',fmt(z.speed,2),f?fmt(f.best*100,1)+(f.limited?'*':''):'未碰球',g?fmt(g.best*100,1)+(g.limited?'*':''):'未碰球']);if(f&&(!bestFixed||f.best>bestFixed.val))bestFixed={z:base,r:fixed,val:f.best};if(g&&(!bestStroke||g.best>bestStroke.val))bestStroke={z,r:stroke,val:g.best};if(j===10)cases.push({z,r:stroke});}
 comparisons=[];if(bestFixed)storeCompare(bestFixed.z,'固定母球初速最优',bestFixed.r);if(bestStroke)storeCompare(bestStroke.z,'固定杆速最优',bestStroke.r);for(const q of cases)storeCompare(q.z,'0.50R杆速对照',q.r);
 studyRows(['低杆偏心','固定杆速对应初速','固定母球初速回拉 cm','固定杆速回拉 cm'],rows,'固定杆速采用有效球杆质量0.50 kg的近似碰撞效率；当前速度作为中心击球等效速度。* 表示先遇到库/其他碰撞，距离受球台限制。最优为本模型扫描结果，不强制套用70%–80%经验。'+(bestStroke?' 固定杆速最佳 '+fmt(Math.abs(bestStroke.z.tipY)*100,0)+'%R。':''));
}
function compareSpeedControl(){
 const rows=[];comparisons=[];const direction=sim.aim.base,heading=deg(Math.atan2(direction.y,direction.x));
 for(const y of [0,.2,.4]){let values=[],limited=false,normal;for(const dy of [-.02,0,.02]){let z={...S,balls:[{...S.balls[0]}],aimMode:'manual',heading,aim:0,method:'center',tipX:0,tipY:y+dy,speed:P.cueSpeedEquivalent(S.speed,Math.abs(y+dy),table())};const r=P.simulate(z,'fast'),track=r.trail[0];let length=0;for(let i=1;i<track.length;i++)length+=distance(track[i-1],track[i]);values.push(length);limited||=r.balls[0].rails>0||!r.balls[0].active;if(dy===0){normal={z,r};storeCompare(z,fmt(y*100,0)+'%R 高杆',r);}}rows.push([fmt(y*100,0)+'%R',fmt(y*table().r*1000,2),fmt(values[1],3),fmt((Math.max(...values)-Math.min(...values))*100,1),limited?'受库/袋影响':'自由滚动']);}
 studyRows(['击点','高于中心 mm','路线长度 m','击点±2%R距离差 cm','条件'],rows,'只比较击球高度及小幅击点误差，固定中心击球等效杆速。0.2R是实战推荐参考；简化模型不含人体发力或具体台呢，因此不把某档结果当作实测最佳。');
}
function compareAngles(){
 if(S.balls.length<2){studyMessage('请先放目标球。');return;}
 const rows=[];comparisons=[];for(const [name,y] of [['低杆',-.45],['定杆估计',stunOffset(S,table())],['自然滚动',.4]]){const z={...S,tipY:y,tipX:Math.sign(S.tipX)*Math.min(Math.abs(S.tipX),Math.sqrt(Math.max(0,.55**2-y*y)))},r=P.simulate(z,'fast');storeCompare(z,name,r);rows.push(snapshotRow(z,name,r));}
 S.showAngles=true;sync();studyRows(['条件','切角','前后旋比','侧旋比','摩擦偏转','袋口方向误差','进球'],rows,'三条虚线是当前撞球几何的理论方向：白色90°、蓝色自然滚动、紫色三倍角（从来球反向延长线计，仅在适用切角绘制）。对照轨迹取实际模拟，低杆未必达到good-action回旋。');
}
function compareStunFine(){
 if(S.balls.length!==2||S.aimMode!=='pot'){studyMessage('请使用单目标球直接进袋的球位。');return;}
 const z0={...S,tipX:0,method:'center',aim:0},y=stunOffset(z0,table()),rows=[];if(y<-.49){studyMessage('当前球距和力度不足以稳定保留后旋：即使接近最低击点，母球也可能在撞击前变为滚动。请缩短距离或增加力度，或选择「切线小跟小拉」预设（中力近球）。');return;}comparisons=[];
 for(const [name,dy] of [['小拉',-.06],['定杆',0],['小跟',.06]]){const z={...z0,tipY:clamp(y+dy,-.55,.55)},r=P.simulate(z,'fast'),e=r.firstImpact;storeCompare(z,name,r);rows.push([name,fmt(z.tipY*table().r*1000,2),e?ratioText(e.spinRatio):'—',fmt(r.finalTarget*100,1)+' cm',potResult(r,z)?'进袋':'未进袋']);}
 S.showAngles=true;sync();studyRows(['杆法','击点高度 mm','碰撞前后旋比','距停球目标','进球'],rows,'固定球位、力度、无侧塞，以定杆击点为基准上下改变6%半径（斯诺克约1.58 mm）。小跟在切线前方、小拉在切线后方；如果力度太小或距离太远，三个击点可能已都转为滚动。');
}
function compareRollSpeed(){
 if(S.balls.length!==2||S.aimMode!=='pot'){studyMessage('请使用单目标球直接进袋的球位。');return;}
 const rows=[];comparisons=[];
 for(const speed of [1.2,2.2,3.4]){const z={...S,speed,tipX:0,tipY:.4,method:'center',aim:0},r=P.simulate(z,'fast'),e=r.firstImpact;storeCompare(z,fmt(speed,1)+' m/s',r);rows.push([fmt(speed,1),e?fmt(e.before,2):'—',e?ratioText(e.spinRatio):'—',e?fmt(P.angleRefs(e)?.rollAngle,1)+'°':'—',fmt(r.finalTarget*100,1)+' cm',r.balls[0].rails]);}
 S.showAngles=true;sync();studyRows(['初速 m/s','碰撞速度','碰撞前旋比','自然角参考','距停球目标','母球吃库'],rows,'固定0.4R高杆、无侧塞，比较小中大力。同一切角的理论自然角不变，但大力时沿切线运动的距离更长，可能吃到不同库边。');
}
function compareFollowDistance(){
 const t=table(),rows=[];comparisons=[];
 for(const speed of [.65,.85,1.05]){const z={...S,balls:[v(t.w*.18,t.h*.50),v(t.w*.33,t.h*.50)],target:v(t.w*.5,t.h*.5),speed,tipX:0,tipY:.4,method:'center',aimMode:'manual',heading:0,aim:0},r=P.simulate(z,'fast'),e=r.firstImpact;if(!e){rows.push([fmt(speed,2),'未碰球','—','—','—']);continue;}storeCompare(z,fmt(speed,2)+' m/s',r);const cb=distance(v(e.x,e.y),r.balls[0]),ob=distance(v(e.ox,e.oy),r.balls[1]),limited=r.balls.some(b=>b.rails||!b.active);rows.push([fmt(speed,2),fmt(cb*100,1),fmt(ob*100,1),cb>.0001&&!limited?fmt(ob/cb,1)+' 倍':'—',limited?'遇库或入袋':'自由停球']);}
 studyRows(['母球初速 m/s','母球碰后行程 cm','目标球行程 cm','目标球/母球','条件'],rows,'同一台面，采用无塞直球与自然滚动，比较三个可控力度。研究给出目标球碰后行程约为母球7倍的经验（无库边阻断）；实际系数有差异；本模型默认约5–6倍，未针对直球跟杆行程实测校准。此对照使用预设中央直球，当前自由球位保留。');
}
function compareThickness(){
 const g=P.geometricCut(S);if(!g){studyMessage('需要直接进袋、一个目标球。');return;}
 const rows=[];comparisons=[];const d=distance(S.balls[0],g.ghost),ob=S.balls[1],sign=Math.sign(g.cut)||1;
 for(const f of [.75,.5,.25]){const cut=deg(Math.asin(1-f)),p=clampBall(sub(g.ghost,scale(rot(g.n,rad(-sign*cut)),d)),table()),z={...S,balls:[p,{...ob}]},r=P.simulate(z,'fast'),e=r.firstImpact;storeCompare(z,fmt(f*100,0)+'%球',r);rows.push([fmt(f*100,0)+'%',e?fmt(e.ratio*100,1)+'%':'—',e?fmt(e.cut,1)+'°':'—',e?fmt(len(e.cbAfter.x,e.cbAfter.y),2):'—',e?fmt(len(e.obAfter.x,e.obAfter.y),2):'—',e?fmt(e.cbRollSpeed,2):'—',e?fmt(e.obRollSpeed,2):'—']);}
 studyRows(['几何球厚','实际厚度','切角','母球即时速度','目标球即时速度','母球转滚速度','目标球转滚速度'],rows,'固定目标球、袋口、母球到假想球距离；不同击球厚度改变速度分配。侧塞或回弯可能导致实际厚度与几何不一致。');
}
function compareRail(){
 const rows=[];comparisons=[];for(const [name,x] of [['右塞',-.34],['无塞',0],['左塞',.34]]){const z={...S,tipX:x,method:'parallel',tipY:clamp(S.tipY,-.43,.43)},r=P.simulate(z,'fast'),q=r.firstRail;storeCompare(z,name,r);rows.push([name,q?q.running:'未吃库',q?fmt(q.inc,1)+'→'+fmt(q.out,1)+'°':'—',q?ratioText(q.beforeState.side)+'→'+ratioText(q.afterState.side):'—',q?fmt(q.beforeSpeed,2)+'→'+fmt(q.speed,2):'—']);}
 studyRows(['侧塞','实际顺逆趋势','角度','侧旋比','速度'],rows,'顺逆塞取决于入库方向，不是固定左/右塞；这里固定原杆轴，侧塞也可能改变实际入库角。');
}
function compareBrake(){
 const rows=[];comparisons=[];const t=table(),p=v(t.w*.07,t.h*.5);
 for(const inc of [0,30,70]){const z={...S,balls:[p],aimMode:'manual',heading:180-inc,method:'center',aim:0,tipY:.4,tipX:0,speed:Math.max(2.2,S.speed)},r=P.simulate(z,'fast'),q=r.firstRail;storeCompare(z,inc+'°入库',r);rows.push([inc+'°',q?q.rail:'未吃库',q?fmt(q.inc,1)+'°':'—',q?fmt((1-q.speed/q.beforeSpeed)*100,1)+'%':'—',q&&q.afterSkidSpeed!=null?fmt((1-q.afterSkidSpeed/q.beforeSpeed)*100,1)+'%':'—']);}
 studyRows(['设定入射相对左库法线','实际库','实际入射','即时损失','转滚动后损失'],rows,'自然滚动、无塞的对照。球位设在靠近短库处，使三个角度先碰同一库；表格报告真实入射角。');
}
async function runMargins(multi){
 if(S.balls.length!==2||S.aimMode!=='pot'){studyMessage('进球容错暂支持一个静止目标球直接打指定袋口；请在球位与实战目标设置。');return;}
 const base=cp(S),rows=[],ns=multi?[.9,2.1,3.7]:[base.speed];studyMessage('正在扫描允许进袋的瞄准窗口…');await delay();
 for(const speed of ns){const z={...base,speed},r=P.pocketMargin(z);if(!r?.found){rows.push([fmt(speed,2),'未找到进球窗口','—','—','—']);}else{rows.push([fmt(speed,2),signed(r.center)+'°'+(r.currentMakes?'（当前进）':'（候选）'),fmt(r.left.angle-r.center,3)+'° / '+fmt(r.leftMM,1)+' mm',fmt(r.center-r.right.angle,3)+'° / '+fmt(r.rightMM,1)+' mm',fmt(r.left.angle-r.right.angle,3)+'°'+(r.left.capped||r.right.capped?'（扫描边界）':'')]);}await delay();}
 studyRows(['母球初速','参考让点','可向左','可向右','总窗口'],rows,'按当前模型和几何，在±15°内数值扫描指定袋且母球不落袋的连续窗口；毫米为母球到目标球距离处的瞄准线横向变化。没有真实袋角、弹出与球手误差模型，不能作为真实袋口容错保证；狭小窗口可能被有限步长遗漏。');
}

function wayErrors(r,s){let trail=r.trail[0],from=0;return s.waypoints.map(q=>{let best=Infinity,idx=from;for(let k=from;k<trail.length;k++){let d=distance(q,trail[k]);if(d<best){best=d;idx=k;}}from=idx;return best});}
const delay=()=>new Promise(resolve=>setTimeout(resolve,0));
async function runSearch(type){
 let id=++solveId,base=cp(S),best=null,num=0,seeds=[];
 $('solvePot').disabled=$('solveRoute').disabled=true;$('cancelSolve').classList.remove('hide');$('solveStatus').textContent='正在计算候选线路…';await delay();
 let objective=(r,z)=>{
   if(type==='pot'){return (potResult(r,z)?0:2+r.objectClosest*4)+(scr(r)?3:0)+Math.abs(z.aim)*.001;}
   const errors=wayErrors(r,z),count=r.balls[0].rails,rails=z.railGoal<0?0:Math.abs(count-z.railGoal);
   return r.finalTarget+errors.reduce((a,b)=>a+b*1.8,0)+rails*.55+(z.mustPot&&!potResult(r,z)?2.8:0)+(scr(r)?5:0)+.018*Math.abs(z.tipX)+.014*Math.abs(z.tipY)+.01*Math.max(0,z.speed-3.7);
 };
 async function evaluate(z){if(id!==solveId)return;const d=len(z.tipX,z.tipY);if(d>.54){z.tipX*=.54/d;z.tipY*=.54/d;}z.aim=clamp(z.aim,-15,15);z.speed=clamp(z.speed,.35,5);z.railAim=mirror(z.target,z.railSequence||[],P.tables[z.table]);z.bankAim=mirror(P.pockets(P.tables[z.table])[z.pocket],z.bankSequence||['上'],P.tables[z.table]);const r=P.simulate(z,'fast'),score=objective(r,z);if(!best||score<best.score)best={z:cp(z),r,score};if(type==='route'&&(!seeds.length||seeds.length<5||score<seeds[seeds.length-1].score)){const duplicate=seeds.some(k=>Math.abs(k.z.speed-z.speed)<.20&&Math.abs(k.z.tipX-z.tipX)<.08&&Math.abs(k.z.tipY-z.tipY)<.08&&Math.abs(k.z.aim-z.aim)<.35);if(!duplicate){seeds.push({z:cp(z),score});seeds.sort((a,b)=>a.score-b.score);seeds=seeds.slice(0,5)}}num++;if(num%18===0){$('solveStatus').textContent='已试算 '+num+' 组参数…';await delay()}}
 try{
  if(type==='pot'){
   for(let a=-15;a<=15;a+=.5)await evaluate({...base,aim:a});
   for(const step of [.1,.025]){let z=best.z;for(let i=-5;i<=5;i++)await evaluate({...z,aim:z.aim+i*step})}
  }else{
   await evaluate(cp(base));
   const xset=base.method==='center'?[0]:[-.37,0,.37],yset=[-.40,0,.40];
   for(const speed of [.8,1.4,2.05,2.75,3.55,4.6])for(const tipX of xset)for(const tipY of yset){
     if(id!==solveId)break;
     let z={...base,speed,tipX,tipY},a=P.calcAim(z,P.tables[z.table]);
     const angles=base.mustPot&&base.balls.length>1?[a.sq-a.pivot-2,a.sq-a.pivot-1,a.sq-a.pivot,a.sq-a.pivot+1,a.sq-a.pivot+2]:[base.aim-9,base.aim-4.5,base.aim,base.aim+4.5,base.aim+9];
     for(const aim of angles)await evaluate({...z,aim:clamp(aim,-15,15)});
   }
   // Refine several distinct candidates rather than assuming a single coarse-grid winner is optimal.
   const starts=[...seeds];
   for(const seed of starts){
      let local=seed.z,localScore=seed.score;
      for(const k of [1,.5,.2,.08]){
       for(let rep=0;rep<2;rep++){
        if(id!==solveId)break;
        const origin=cp(local);
        for(const [field,delta] of [['speed',.5],['tipX',.13],['tipY',.14],['aim',base.mustPot?.85:2.8],...(base.aimMode==='manual'?[['heading',8]]:[])]){
          if(field==='tipX'&&base.method==='center')continue;
          for(const sign of [-1,1]){
           const z={...origin,[field]:origin[field]+sign*delta*k};
           const d=len(z.tipX,z.tipY);if(d>.54){z.tipX*=.54/d;z.tipY*=.54/d;}
           z.aim=clamp(z.aim,-15,15);z.speed=clamp(z.speed,.35,5);
           z.railAim=mirror(z.target,z.railSequence||[],P.tables[z.table]);z.bankAim=mirror(P.pockets(P.tables[z.table])[z.pocket],z.bankSequence||['上'],P.tables[z.table]);
           const r=P.simulate(z,'fast'),score=objective(r,z);num++;
           if(score<localScore){local=z;localScore=score;}if(score<best.score)best={z:cp(z),r,score};
           if(num%18===0){$('solveStatus').textContent='已试算 '+num+' 组参数…';await delay();}
          }
        }
       }
      }
      if(id!==solveId)break;
   }
  }
  if(id!==solveId||!best)return;
  S=best.z;sync();update();
  const r=sim,err=wayErrors(r,S),ok=type==='pot'?potResult(r)&&!scr(r):r.finalTarget<.10&&err.every(x=>x<.12)&&(S.railGoal<0||r.balls[0].rails===S.railGoal)&&(!S.mustPot||potResult(r))&&!scr(r);
  if(type==='pot')$('solveStatus').textContent=(ok?'找到进指定袋的候选。':'当前搜索未找到可靠进袋候选。')+' 已试算 '+num+' 组；'+aimName(S.aim)+'。';
  else $('solveStatus').textContent=(ok?'找到满足当前容差的候选。':'未完全满足路线，已展示误差较小的候选。')+' 停球误差 '+fmt(r.finalTarget*100,0)+' cm'+(err.length?'，节点误差 '+err.map(x=>fmt(x*100,0)).join(' / ')+' cm':'')+'；试算 '+num+' 组。';
 }catch(e){$('solveStatus').textContent='搜索计算失败，请调整参数再试。';console.error(e)}finally{if(id===solveId){$('solvePot').disabled=S.balls.length<2;$('solveRoute').disabled=false;$('cancelSolve').classList.add('hide');}}
}
$('solvePot').onclick=()=>runSearch('pot');$('solveRoute').onclick=()=>runSearch('route');$('cancelSolve').onclick=()=>{solveId++;$('cancelSolve').classList.add('hide');$('solvePot').disabled=S.balls.length<2;$('solveRoute').disabled=false;$('solveStatus').textContent='已取消搜索，原参数保持不变。';};
function saveFile(){let data={version:1,mode,presetIndex,settings:S};let json=JSON.stringify(data,null,2);try{localStorage.setItem('billiardsLab.saved',json)}catch(e){}let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));a.download='billiards-experiment.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);$('solveStatus').textContent='已生成可离线导入的实验方案文件。';}
$('save').onclick=saveFile;$('load').onclick=()=>$('file').click();
function importData(obj){if(obj.version!==1||!obj.settings||!modes[obj.mode])throw Error('Invalid experiment');let w=obj.settings,t=P.tables[w.table];if(!t||!Array.isArray(w.balls)||w.balls.length<1||w.balls.length>3)throw Error('Bad layout');
 let valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);if(!w.balls.every(valid)||!valid(w.target)||!Array.isArray(w.waypoints)||!w.waypoints.every(valid))throw Error('Bad coords');
 mode=obj.mode;presetIndex=clamp(Number(obj.presetIndex)||0,0,modes[mode].presets.length-1);let z=layout(mode,presetIndex,w.table);
 for(const [id,,,max,step] of advanced){let a=advanced.find(p=>p[0]===id);if(Number.isFinite(w[id]))z[id]=clamp(w[id],a[2],a[3]);}
 for(const [id,min,max] of [['speed',.35,5],['tipX',-.55,.55],['tipY',-.55,.55],['bridge',.08,.55],['naturalPivot',.12,.90],['aim',-15,15],['heading',-180,180],['pocket',0,5],['railGoal',-1,4]])if(Number.isFinite(w[id]))z[id]=clamp(w[id],min,max);
 if(!Number.isFinite(w.naturalPivot)&&Number.isFinite(w.squirt))z.naturalPivot=clamp(t.r*.5/Math.tan(rad(w.squirt)),.12,.90);z.pocket=Math.round(z.pocket);z.railGoal=Math.round(z.railGoal);for(const id of ['mustPot','showRef','showSpin','showTrail','effectSquirt','effectSwerve','effectThrow','showAngles','showStages'])z[id]=typeof w[id]==='boolean'?w[id]:z[id];
 if(['pot','combo','bank','rail','manual'].includes(w.aimMode))z.aimMode=w.aimMode;if(['center','parallel','pivot'].includes(w.method))z.method=w.method;
 z.balls=w.balls.map(p=>clampBall(p,t));z.target=clampBall(w.target,t);z.waypoints=w.waypoints.slice(0,8).map(p=>clampBall(p,t));z.railSequence=(Array.isArray(w.railSequence)?w.railSequence:[]).filter(x=>['上','下','左','右'].includes(x)).slice(0,4);z.bankSequence=(Array.isArray(w.bankSequence)?w.bankSequence:['上']).filter(x=>['上','下','左','右'].includes(x)).slice(0,4);
 S=z;comparisons=[];$('studyResult').innerHTML='';renderNav();sync();update();}
$('file').onchange=async e=>{try{if(!e.target.files[0])return;importData(JSON.parse(await e.target.files[0].text()));$('solveStatus').textContent='已导入实验方案。';}catch(err){$('solveStatus').textContent='无法导入：请选择Billiards 保存的有效 JSON。';}finally{$('file').value=''}};
$('infoBody').innerHTML=`<h3>这不是台球游戏，是可校准的实验说明书</h3><p>实验用真实尺寸、秒与米制速度，并假设球杆在设定方向直线出杆、球面洁净且台面水平。九点是常用偏心点，并不限制连续调整。侧塞方向始终以球手视角与出杆方向为基准；同方向、反方向的让点均相对侧塞方向。</p>
<h3>哪些是经物理研究支持的规律？</h3><ul><li>偏心击打产生侧旋及反方向初始偏移；杆头/前端质量、击点偏心影响偏移。初始偏移并不简单随力度放大。</li><li>球在台呢上先滑动后自然滚动；在有仰角、侧旋、滑动情况下出现回弯。小力和较长距离通常有更多机会出现回弯。</li><li>球体碰撞沿球心连线传递法向动量，球间切向摩擦改变出球方向及侧旋；定杆切线规则和自然滚动的 30° 规则有适用条件。</li><li>库边反弹角不是永远等于入射角；旋转及速度损失改变后续线路。镜像法只作为基准瞄准。</li></ul>
<h3>参数来源及模拟边界</h3><p>斯诺克采用 WPBSA 规定的 3569 × 1778 mm 球台和 52.5 mm 球径；中式与美式采用典型 9 英尺尺寸和 57.15 mm 球径。动力学采用等质量实心球、滑动摩擦、滚动阻力及简化冲量碰撞，初始偏移和回弯采用可标定的经验函数。默认系数为典型教学起点，并非特定球台的实测值：</p><ul><li>滑动摩擦 0.20、滚动阻力约 0.011–0.014、球间摩擦 0.045。</li><li>库边有效恢复系数 0.76、切向摩擦 0.14，前后旋有效摩擦 0.20（使典型滚动球垂直撞库、再滚动后速度约损失一半）；这些是校准用平面等效系数，不等于三维库鼻材料参数。必须按实测调整。</li><li>天然支点默认 25 cm，仅为教学用标定；初始偏移由偏心量及天然支点的几何关系决定，并非每支球杆的固定值。</li></ul>
<p>本版本不计算跳球、扎杆的大弧线、库鼻三维接触、袋口碰撞弹出、搓球或犯规；台呢方向性、球台不平、带粉接触、强烈偏心滑杆均未建模。袋口以简化捕获区实现；模拟进袋不能保证现实必进。路线搜索是有限候选的二维搜索，不保证有解或找到最优解。高速/重塞会标注高难度。</p>
<h3>怎么校准到自己的球台与球杆？</h3><ol><li>中杆、无塞，固定距离对准直线，以不同力度检验停止距离，调滚动阻力。</li><li>短距离大力、平移轻塞，测母球侧向偏移，校准球杆初始偏移。</li><li>保持击点，用长距离与较慢速度测回弯，调整回弯、台呢参数。</li><li>测试无塞一库，再测顺反塞，调整库边有效恢复及切向摩擦。不要用未标定的毫米数替代实际练球。</li></ol>
<h3>参考研究与继续阅读</h3><ul><li>Rod Cross, <a href="https://doi.org/10.1119/1.2825392" target="_blank" rel="noopener">Cue and ball deflection (or “squirt”) in billiards</a>, American Journal of Physics (2008)。</li><li>Mathavan, Jackson & Parkin, <a href="https://doi.org/10.1243/09544062JMES1964" target="_blank" rel="noopener">A theoretical analysis of billiard ball dynamics under cushion impacts</a> (2010)。</li><li>Mathavan et al., <a href="https://irep.ntu.ac.uk/id/eprint/31391/" target="_blank" rel="noopener">高速影像测量球的平动与旋转研究</a>。</li><li>WPBSA <a href="https://wpbsa.com/governance/rules-of-snooker/" target="_blank" rel="noopener">官方规则</a>（球台与球尺寸）。</li><li>Dr. Dave Billiards 的 <a href="https://drdavepoolinfo.com/FAQ/sidespin/aim/effects/" target="_blank" rel="noopener">初始偏移、回弯、碰撞偏移</a>、<a href="https://drdavepoolinfo.com/faq/cue-ball-control/where-cb-goes/" target="_blank" rel="noopener">母球走位参考</a> 与 <a href="https://drdavepoolinfo.com/FAQ/bank-kick/effects/" target="_blank" rel="noopener">库边效应</a> 汇总。引用用于核对物理规律，不代表采纳某位球手的单一打法。</li></ul><p>新增规则依据：<a href='https://drdavepoolinfo.com/faq/cue/natural-pivot-length/'>天然支点</a>、<a href='https://drdavepoolinfo.com/FAQ/sidespin/outside-gearing/'>齿轮外塞40%</a>、<a href='https://drdavepoolinfo.com/faq/draw/trisect/'>三倍角</a>、<a href='https://drdavepoolinfo.com/faq/speed/optimal-tip-height/'>0.2R力度控制</a>、<a href='https://drdavepoolinfo.com/faq/draw/physics-advice/'>低杆效率</a>、<a href='https://drdavepoolinfo.com/faq/sidespin/spin-speed-ratio/'>旋速比</a>、<a href='https://drdavepoolinfo.com/faq/cut/margin-for-error/'>容错率</a>、<a href='https://drdavepoolinfo.com/faq/cue-ball-control/45-degree-rule/'>45°回中</a>、<a href='https://drdavepoolinfo.com/faq/cue-ball-control/lines/'>走位参考线</a>、<a href='https://drdavepoolinfo.com/faq/follow/roll-and-overspin/'>0.4R自然滚动</a>、<a href='https://drdavepoolinfo.com/resource_files/stun-follow-draw_quick_reference.pdf'>定杆与跟杆、拉杆</a>、<a href='https://drdavepoolinfo.com/faq/speed/cushion-change/'>库边制动</a>、<a href='https://drdavepoolinfo.com/faq/speed/ball-travel-distance/'>两球行程</a>。研究多基于美式台球；其他台型应实测校准。所有实验与求解计算均在设备本地进行，资料链接不影响离线运行。</p>`;
$('help').onclick=$('source').onclick=()=>$('info').showModal();$('closeInfo').onclick=()=>$('info').close();
buildAdvanced(true);
// 从目录进来时网址带 ?m=功能名：直接进那个功能，并收起顶部的功能切换标签（换功能回目录选）
{const want=new URLSearchParams(location.search).get('m');if(want&&modes[want]){$('nav').style.display='none';setScene(want,0);}else setScene('sidespin',0);}
// Restore the current experiment once after an intentional application update.
try{const last=sessionStorage.getItem('billiards.beforeRefresh');if(last){sessionStorage.removeItem('billiards.beforeRefresh');importData(JSON.parse(last));}}catch(e){}
const cacheStatus=$('offlineStatus'),refreshButton=$('refreshApp');
const supportsOffline='serviceWorker' in navigator&&location.protocol!=='file:';
async function getRegistration(){
 return (await navigator.serviceWorker.getRegistration())||navigator.serviceWorker.register('./sw.js');
}
async function checkCache(reg){
 const key='billiards-offline-v3-'+new URL(reg.scope).pathname;
 for(let i=0;i<100;i++){
  if(reg.active&&(await caches.keys()).includes(key)){const c=await caches.open(key);if(await c.match(new URL('./index.html',reg.scope).href)){cacheStatus.textContent='离线缓存已就绪';return true;}}
  await new Promise(r=>setTimeout(r,200));
 }
 cacheStatus.textContent='缓存尚未完成';return false;
}
if(supportsOffline){
 // Do not request a service worker update during normal opening. Register only the first time.
 getRegistration().then(checkCache).catch(()=>{cacheStatus.textContent='缓存未建立';});
}else{refreshButton.disabled=true;refreshButton.title='需要通过 HTTPS 或 localhost 打开才能联网更新';}
async function activeWorker(reg){
 const pending=reg.installing||reg.waiting;
 if(pending&&pending.state!=='activated'){
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.removeEventListener('statechange',onState);reject(Error('Worker update timed out'));},30000);
   function onState(){if(pending.state==='activated'||pending.state==='redundant'){clearTimeout(timer);pending.removeEventListener('statechange',onState);pending.state==='activated'?resolve():reject(Error('Worker update failed'));}}
   pending.addEventListener('statechange',onState);onState();
  });
 }
 return reg.active||(await navigator.serviceWorker.ready).active;
}
refreshButton.onclick=async()=>{
 if(!supportsOffline||refreshButton.disabled)return;
 refreshButton.disabled=true;cacheStatus.textContent='正在联网更新…';
 try{
  const reg=await getRegistration();
  await reg.update();
  const worker=await activeWorker(reg);if(!worker)throw Error('No active worker');
  await new Promise((resolve,reject)=>{
   const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Download timed out'));},45000);
   channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data?.ok?resolve():reject(Error('Download failed'));};
   worker.postMessage({type:'REFRESH_BILLIARDS'},[channel.port2]);
  });
  try{sessionStorage.setItem('billiards.beforeRefresh',JSON.stringify({version:1,mode,presetIndex,settings:S}));}catch(e){}
  cacheStatus.textContent='缓存已更新，正在重载';
  location.reload();
 }catch(e){cacheStatus.textContent='更新失败 · 保留缓存';cacheStatus.title='未能联网获取新版，原离线文件未被替换。可稍后再点击更新。';refreshButton.disabled=false;}
};
})();
