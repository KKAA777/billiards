'use strict';
// 分离角练习页的物理回归测试：随机球型下 27 种打法都能算完、自动瞄准收敛、关键规律成立
const assert=require('node:assert/strict');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics;
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
function layout(p,pk){
 for(;;){const pid=Math.floor(rnd()*6),k=pk[pid],obj={x:.25+rnd()*(p.W-.5),y:.2+rnd()*(p.H-.4)};
  const lx=k.aim.x-obj.x,ly=k.aim.y-obj.y,ld=Math.hypot(lx,ly);if(ld<.25||ld>1.6)continue;if(k.kind==='side'&&Math.abs(ly)/ld<.6)continue;
  const cut=(rnd()*124-62)*Math.PI/180,dist=.25+rnd()*.95,ux=lx/ld,uy=ly/ld,gx=obj.x-ux*2*p.R,gy=obj.y-uy*2*p.R,c=Math.cos(cut),s=Math.sin(cut);
  const cue={x:gx-(ux*c-uy*s)*dist,y:gy-(ux*s+uy*c)*dist};if(cue.x<.08||cue.x>p.W-.08||cue.y<.08||cue.y>p.H-.08)continue;return{L:{cue,obj},pid};}
}
for(const zero of [false,true]){
 const p=F.makeParams(zero),pk=F.pockets(p);let n=0,n2=0,aimFail=0,miss=0;
 for(let i=0;i<20;i++){const {L,pid}=layout(p,pk),sp={small:.6,medium:F.SPEED.mid,large:4};
  for(const h of F.HEIGHTS)for(const pw of [{k:'small'},{k:'medium'},{k:'large'}])for(const s of F.SIDES){const r=F.shoot(L,pk[pid],F.tipOffset(p,h.k,s.k),sp[pw.k],p);n++;
   assert(r.cuePath.every(q=>isFinite(q.x)&&isFinite(q.y)),'路线不能有无效数');if(pw.k!=='large')continue;n2++;if(!r.aim.ok)aimFail++;if(!r.objIn)miss++;}}
 assert(aimFail/n2<0.01,(zero?'零摩擦':'真实')+' 自动瞄准失败太多: '+aimFail);
 assert(miss/n2<0.05,(zero?'零摩擦':'真实')+' 目标球没进太多: '+miss);
}
// 定杆：白球离开方向接近 90° 线（只差恢复系数造成的几度）
{const p=F.makeParams(false),obj={x:1.6,y:.635},c=30*Math.PI/180,g={x:obj.x-Math.cos(c)*2*p.R,y:obj.y-Math.sin(c)*2*p.R};
 const r=F.simulate({cue:{x:g.x-.01,y:g.y},obj},{dir:{x:1,y:0},speed:2,tip:{h:0,s:0}},p,{record:true});
 const v=r.impact.cueV,ang=Math.atan2(v.y,v.x)*180/Math.PI;assert(ang<-55&&ang>-62,'定杆分离角应接近 60°（切角 30° 的 90° 线），实际 '+ang.toFixed(1));}
// 滚球半球：最终偏转约 30°～35°
{const p=F.makeParams(false),obj={x:1.6,y:.635},c=30*Math.PI/180,g={x:obj.x-Math.cos(c)*2*p.R,y:obj.y-Math.sin(c)*2*p.R};
 const r=F.simulate({cue:{x:g.x-.5,y:g.y},obj},{dir:{x:1,y:0},speed:1.5,tip:{h:.4,s:0}},p,{record:true});
 const e=r.cuePath[r.cuePath.length-1],i=r.cuePath.findIndex(q=>q.mark==='impact'),a=r.cuePath[i];
 const last=r.cuePath.find((q,k)=>k>i&&Math.hypot(q.x-a.x,q.y-a.y)>.9)||e;const prev=r.cuePath[r.cuePath.indexOf(last)-10];
 const ang=-Math.atan2(last.y-prev.y,last.x-prev.x)*180/Math.PI;assert(ang>27&&ang<37,'滚球半球应接近 30° 规律，实际 '+ang.toFixed(1));}
// 零摩擦：吃库之前高杆和低杆路线完全一样（拐弯全靠台泥摩擦）；吃库时库边摩擦会让上下旋起作用
{const p=F.makeParams(true),pk=F.pockets(p),L={cue:{x:1.05,y:.8},obj:{x:1.95,y:.42}};
 const a=F.shoot(L,pk[2],F.tipOffset(p,1,0),3,p),b=F.shoot(L,pk[2],F.tipOffset(p,-1,0),3,p),ha=a.cueRailHits[0],hb=b.cueRailHits[0];
 assert(ha&&hb&&ha.rail===hb.rail&&Math.hypot(ha.x-hb.x,ha.y-hb.y)<.01,'零摩擦时高低杆第一次吃库的位置应相同');}
// 力度条：正中 2.0 m/s，两端 0.3 和 6.0，换算可逆，分区 0.9 / 3.2
{assert.equal(F.speedOfU(0),2);assert(Math.abs(F.speedOfU(1)-6)<1e-9&&Math.abs(F.speedOfU(-1)-.3)<1e-9);
 for(const v of [.3,.5,.9,2,3.2,6])assert(Math.abs(F.speedOfU(F.uOfSpeed(v))-v)<1e-9);
 assert.equal(F.zoneOf(.89),'小力');assert.equal(F.zoneOf(1),'中力');assert.equal(F.zoneOf(3.3),'大力');}
// 定杆点：打在算出的高度上，白球碰完沿 90° 线走（切角 30° 时约 −57°，差的是恢复系数）；越远、越慢，定杆点越低
{const p=F.makeParams(false),obj={x:2.0,y:.635},c=30*Math.PI/180,g={x:obj.x-Math.cos(c)*2*p.R,y:obj.y-Math.sin(c)*2*p.R};
 for(const [d,v] of [[.2,1.34],[.5,2.55],[1,2.55],[1,4.5]]){const st=F.stunTip(d,v,p);assert(st.reach);
  const r=F.simulate({cue:{x:g.x-d,y:g.y},obj},{dir:{x:1,y:0},speed:v,tip:{h:st.h,s:0}},p,{record:true});
  const i=r.cuePath.findIndex(q=>q.mark==='impact'),a=r.cuePath[i],b=r.cuePath.find((q,k)=>k>i&&Math.hypot(q.x-a.x,q.y-a.y)>.3);
  const ang=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;assert(ang<-55&&ang>-60,'定杆点路线应沿 90° 线，实际 '+ang.toFixed(1));}
 assert(F.stunTip(.3,2,p).h>F.stunTip(.8,2,p).h&&F.stunTip(.5,3,p).h>F.stunTip(.5,2,p).h);
 assert(!F.stunTip(.5,1.34,p).reach&&F.stunTip(.5,1.34,F.makeParams(true)).h===0);}

{ // 库边：加塞颗星（PoolDawg 三颗星法则：重打满塞 1.75–2.25，轻打 2.5–3.5；Dr. Dave 1/3、2/3、满塞约 1、2、3）
 const p=F.makeParams(false), d=0.3175;
 const off=(v,s)=>{const r=F.simulate({cue:{x:.8,y:.1}},{dir:{x:0,y:1},speed:v,tip:{h:0,s}},p,{record:true,maxRails:3});const h=r.cueRailHits.find(q=>q.rail===0);return h?(.8-h.x)/d:NaN;};
 for(const v of [1.5,3]){const a=off(v,.5/3),b=off(v,1/3),c=off(v,.5);assert(a<b&&b<c,'加塞越多颗星越多');assert(c>1.75&&c<3.5,'满塞横台来回应约 2–3 颗星，实际 '+c.toFixed(2));}
 // Corner-5：T = D − F，D=5（角袋）。打法照公式：球杆穿过两边颗星点，顺塞 0.35R，略高于中心，2 m/s；第三库按路线延长到颗星点读
 const W=p.W,H=p.H,bw=.11,T=[], tol={1:.7,2:.4,3:.4,4:.5};
 for(const Fn of [1,2,3,4]){const A={x:W+bw,y:-bw},B={x:Fn*d,y:H+bw},L=Math.hypot(B.x-A.x,B.y-A.y),ux=(B.x-A.x)/L,uy=(B.y-A.y)/L;
  const r=F.simulate({cue:{x:A.x+ux*.45,y:A.y+uy*.45}},{dir:{x:ux,y:uy},speed:2,tip:{h:.1,s:.35}},p,{record:true,maxRails:4});
  const h=r.cueRailHits; assert(h.length>=3&&h[0].rail===2&&h[1].rail===3&&h[2].rail===0,'Corner-5 路线应是 长库→短库→长库');
  const h3=h[2], pts=r.cuePath; let k=0,bd=9; pts.forEach((q,j)=>{const dd=Math.hypot(q.x-h3.x,q.y-h3.y); if(dd<bd){bd=dd;k=j;}});
  const pv=pts.slice(0,k).reverse().find(q=>q.y>h3.y+.05), t=(h3.x+(h3.x-pv.x)*(-bw-h3.y)/(h3.y-pv.y))/d; T.push(t);
  assert(Math.abs(t-(5-Fn))<=tol[Fn],'Corner-5 F='+Fn+' 第三库 '+t.toFixed(2)+'，公式 '+(5-Fn));}
 for(let i=1;i<T.length;i++)assert(T[i]<T[i-1]);
 // 高速：恢复系数随垂直撞库速度下降，11 m/s 直打长台跑 4–5.5 个台长（论坛说法）
 const len=v=>{const r=F.simulate({cue:{x:.1,y:.635}},{dir:{x:1,y:0},speed:v,tip:{h:0,s:0}},p,{record:true,maxRails:40,tMax:60});let L=0;for(let i=1;i<r.cuePath.length;i++)L+=Math.hypot(r.cuePath[i].x-r.cuePath[i-1].x,r.cuePath[i].y-r.cuePath[i-1].y);assert(r.stopped);return {n:L/(W-2*p.R),vn:r.maxVn};};
 const l11=len(11); assert(l11.n>4&&l11.n<5.5,'11 m/s 跑 '+l11.n.toFixed(2)+' 个台长'); assert(l11.vn>2.5&&len(2).vn<2.5);
}

// 练习题：题库里的题都要过检查；判定要能分清做到和没做到
{
 const T=globalThis.FenliTasks, p=F.makeParams(false), bank=JSON.parse(require('fs').readFileSync(require('path').join(__dirname,'..','tasks','fenli.json'),'utf8'));
 const ids=new Set(); for(const e of bank){ assert(!ids.has(e.id),'题号重复 '+e.id); ids.add(e.id); assert(e.review&&['pending','passed','failed'].includes(e.review.status),e.id+' 没有审查状态');
  const t=T.fromBank(e,p), r=T.verifyTask(t,p); assert(r.ok,e.id+' 没过检查：'+r.why.join('；')); }
 const t=T.fromBank(bank[0],p), pk=F.pockets(p)[t.pocket];
 const good=F.shoot(t.layout,pk,t.ans.tip,t.ans.v,p); assert(T.judgeTask(t.task,t.layout,good,p).ok);
 const far=F.shoot(t.layout,pk,F.clampTip(0.4,0,p),3.0,p), j=T.judgeTask(t.task,t.layout,far,p); assert(!j.ok&&j.msg.length>4,'高杆大力不该算做到');
 // K 球：球没动够一个球径不算
 const k=T.fromBank(bank.find(e=>e.goal.type==='kick'),p), soft=F.shoot(k.layout,F.pockets(p)[k.pocket],k.ans.tip,k.ans.v*0.6,p); assert(!T.judgeTask(k.task,k.layout,soft,p).ok);
 // 走到位：方块和线也要能判（以前只认圈）
 const tc=T.fromBank(bank.find(e=>e.goal.type==='touch'),p), tr=F.shoot(tc.layout,F.pockets(p)[tc.pocket],tc.ans.tip,tc.ans.v,p), pts=tr.cuePath, last=pts[pts.length-1];
 const box={kind:'rect',x0:last.x-0.05,y0:last.y-0.05,x1:last.x+0.05,y1:last.y+0.05}; assert(T.judgeTask({type:'touch',region:box},tc.layout,tr,p).ok,'方块没判到');
 assert(!T.judgeTask({type:'touch',region:{kind:'rect',x0:0.05,y0:0.05,x1:0.06,y1:0.06}},tc.layout,tr,p).ok,'远处的方块不该算碰到');
 { const a=pts[pts.length-6], L=Math.hypot(last.x-a.x,last.y-a.y)||1, n={x:(last.x-a.x)/L,y:(last.y-a.y)/L};
   assert(T.judgeTask({type:'touch',region:{kind:'half',ax:last.x,ay:last.y,nx:n.x,ny:n.y}},tc.layout,tr,p).ok,'线没判到');
   assert(!T.judgeTask({type:'touch',region:{kind:'half',ax:last.x+n.x*(0.1+Math.max(...pts.map(q=>(q.x-last.x)*n.x+(q.y-last.y)*n.y))),ay:last.y+n.y*(0.1+Math.max(...pts.map(q=>(q.x-last.x)*n.x+(q.y-last.y)*n.y))),nx:n.x,ny:n.y}},tc.layout,tr,p).ok,'没过线也算过了'); }
 // K 两颗球：白球碰到一颗、另一颗被球撞开也算；白球一颗都没碰到不算；有一颗没动够不算
 { const L={cue:{x:1,y:0.6},obj:{x:1.5,y:0.6},others:[{x:2,y:0.05},{x:2.07,y:0.05}]}, kt={type:'kick',roles:['kick','kick']};
   const fake=(touched,ends)=>({impact:true,objIn:true,cueIn:false,cuePath:[{x:1.4,y:0.6,mark:'impact'},{x:1.8,y:0.2},{x:1.95,y:0.08}],cueTouched:touched,othersEnd:ends});
   const far=[{x:2.2,y:0.3,in:false},{x:2.4,y:0.4,in:false}];
   assert(T.judgeTask(kt,L,fake([2],far),p).ok,'白球碰一颗、另一颗被撞开应算');
   assert(!T.judgeTask(kt,L,fake([],far),p).ok,'白球一颗都没碰到不该算');
   assert(!T.judgeTask(kt,L,fake([2,3],[far[0],{x:2.08,y:0.05,in:false}]),p).ok,'有一颗没动够不该算'); }
 // 挡路的球：停区、碰圈、只打进的题都要判；白球或目标球碰到都算没做到
 { const L={cue:{x:1,y:0.6},obj:{x:1.5,y:0.6},others:[{x:2,y:1.0}]}, rg={kind:'circle',x:1.2,y:0.4,r:0.3};
   const fk=(ct,ot)=>({impact:true,objIn:true,cueIn:false,cuePath:[{x:1.4,y:0.6,mark:'impact'},{x:1.2,y:0.4}],cueEnd:{x:1.2,y:0.4},cueTouched:ct,objTouched:ot,othersEnd:[{x:2,y:1,in:false}]});
   for(const type of ['stop','touch','pot']){ const tk={type,region:rg,roles:['block']};
     assert(T.judgeTask(tk,L,fk([],[]),p).ok,type+' 没碰挡路球应算做到');
     assert(!T.judgeTask(tk,L,fk([2],[]),p).ok,type+' 白球碰挡路球不该算');
     assert(!T.judgeTask(tk,L,fk([],[2]),p).ok,type+' 目标球碰挡路球不该算'); } }
 // 碰完球越走越远：不说区域在左边还是右边；画线的停区题说"没停过线"
 { const L={cue:{x:1,y:0.6},obj:{x:1.5,y:0.6},others:[]}, away={impact:true,objIn:true,cueIn:false,cuePath:[{x:1.4,y:0.6,mark:'impact'},{x:1.3,y:0.6},{x:1.2,y:0.6},{x:1.1,y:0.6},{x:1.0,y:0.6},{x:0.9,y:0.6}],cueEnd:{x:0.9,y:0.6},cueTouched:[],objTouched:[],othersEnd:[]};
   const j1=T.judgeTask({type:'stop',region:{kind:'circle',x:1.8,y:0.3,r:0.1}},L,away,p); assert(!j1.ok&&/越来越远/.test(j1.msg)&&!/[左右]边/.test(j1.msg),'越走越远不该说左右：'+j1.msg);
   const j2=T.judgeTask({type:'touch',region:{kind:'circle',x:1.8,y:0.3,r:0.1}},L,away,p); assert(!j2.ok&&/越来越远/.test(j2.msg),'碰圈越走越远：'+j2.msg);
   const j3=T.judgeTask({type:'stop',region:{kind:'half',ax:1.6,ay:0,nx:1,ny:0}},L,away,p); assert(!j3.ok&&/没停过线，还差约/.test(j3.msg),'画线题：'+j3.msg); }
 // 下一颗球切角太大（超过 60 度）的停区题不过检查
 const st=T.fromBank(bank.find(e=>e.next),p), bad=JSON.parse(JSON.stringify(st)); bad.next={x:st.layout.obj.x,y:0.05,pocket:1};
 if(F.cutAngle({cue:F.shoot(st.layout,F.pockets(p)[st.pocket],st.ans.tip,st.ans.v,p).cueEnd,obj:bad.next},F.pockets(p)[1],p)>60) assert(!T.verifyTask(bad,p).ok,'下一颗切角过大也过了检查');
}
console.log('Separation-angle physics PASS');
