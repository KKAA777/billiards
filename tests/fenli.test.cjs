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
 for(let i=0;i<20;i++){const {L,pid}=layout(p,pk),sp=F.powerSpeeds(F.ghostDir(L,pk[pid],p).dist,p);
  for(const h of F.HEIGHTS)for(const pw of F.POWERS)for(const s of F.SIDES){const r=F.shoot(L,pk[pid],F.tipOffset(p,h.k,s.k),sp[pw.k],p);n++;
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
// 中力固定，与距离无关
{const p=F.makeParams(false);assert.equal(F.powerSpeeds(.3,p).medium,F.powerSpeeds(1.1,p).medium);assert.equal(F.SPEED.medium,1.34);}
// 定杆点：打在算出的高度上，白球碰完沿 90° 线走（切角 30° 时约 −57°，差的是恢复系数）；越远、越慢，定杆点越低
{const p=F.makeParams(false),obj={x:2.0,y:.635},c=30*Math.PI/180,g={x:obj.x-Math.cos(c)*2*p.R,y:obj.y-Math.sin(c)*2*p.R};
 for(const [d,v] of [[.2,1.34],[.5,2.55],[1,2.55],[1,4.5]]){const st=F.stunTip(d,v,p);assert(st.reach);
  const r=F.simulate({cue:{x:g.x-d,y:g.y},obj},{dir:{x:1,y:0},speed:v,tip:{h:st.h,s:0}},p,{record:true});
  const i=r.cuePath.findIndex(q=>q.mark==='impact'),a=r.cuePath[i],b=r.cuePath.find((q,k)=>k>i&&Math.hypot(q.x-a.x,q.y-a.y)>.3);
  const ang=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;assert(ang<-55&&ang>-60,'定杆点路线应沿 90° 线，实际 '+ang.toFixed(1));}
 assert(F.stunTip(.3,2,p).h>F.stunTip(.8,2,p).h&&F.stunTip(.5,3,p).h>F.stunTip(.5,2,p).h);
 assert(!F.stunTip(.5,1.34,p).reach&&F.stunTip(.5,1.34,F.makeParams(true)).h===0);}
console.log('Separation-angle physics PASS');
