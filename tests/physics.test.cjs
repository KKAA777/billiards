'use strict';
const assert=require('node:assert/strict');
require('../src/physics.js');
const P=Physics,t=P.tables.snooker,{v,distance,angle}=P;
const common={...P.defaultParams,table:'snooker',aimMode:'manual',heading:0,pocket:2,balls:[v(.65,.8),v(1.4,.8)],target:v(.8,.8),railGoal:-1,speed:2.3};
const sim=z=>P.simulate({...common,...z},'fast');
const center=sim({tipX:0,tipY:0}),left=sim({tipX:.38}),right=sim({tipX:-.38});
assert.equal(center.aim.sq,0);
assert(left.aim.sq>0&&right.aim.sq<0);
assert(Math.abs(left.aim.sq+right.aim.sq)<1e-10);
assert.equal(left.aim.sq,sim({tipX:.38,speed:3.3}).aim.sq);
assert(P.calcAim({...common,method:'pivot',tipX:.38,bridge:.15},t).pivot>P.calcAim({...common,method:'pivot',tipX:.38,bridge:.30},t).pivot);
const draw=sim({tipY:-.43,speed:2.5}),follow=sim({tipY:.43,speed:2.5});
assert(draw.firstImpact.spinRatio<0&&follow.firstImpact.spinRatio>.80);
assert(draw.balls[0].x<follow.balls[0].x);
assert(center.firstImpact&&Math.abs(center.firstImpact.cut)<.1);
const mid=v(t.w*.17,t.h*.26),end=v(t.w*.75,t.h*.57);
function mirror(p,n){let o={...p};for(const r of ['上','下','上','下'].slice(0,n).reverse()){o.y=r==='上'?2*t.r-o.y:2*(t.h-t.r)-o.y;}return o;}
for(let n=1;n<=4;n++){
 const [speed,aim]=[[1,9],[1.75,-12],[4.25,-6],[5,-9]][n-1];
 const res=P.simulate({...common,balls:[mid],target:end,aimMode:'rail',railAim:mirror(end,n),tipY:.4,speed,aim});
 assert.equal(res.balls[0].rails,n);
 assert(res.trail[0].length>2);
 assert(res.events.filter(e=>e.kind==='rail').every(e=>Number.isFinite(e.inc)&&Number.isFinite(e.out)&&Number.isFinite(e.beforeSpeed)));
}
const s={...common,balls:[v(.4,.5),v(.9,.5),v(1.4,.5)],tipY:0,speed:2.5,pocket:2},res=P.simulate(s);
assert(res.events.some(x=>x.kind==='hit'&&x.a===0&&x.b===1));
assert(res.events.some(x=>x.kind==='hit'&&x.a===1&&x.b===2));
console.log('Physics regression checks passed: deflection, pivot, high/low, multi-rail, combination.');
// The projected cue-ball surface marks should integrate front/back/side spin without changing motion.
const noSide={...common,tipX:0,tipY:.43,speed:2.5},hi=P.simulate(noSide),lo=P.simulate({...noSide,tipY:-.43}),si=P.simulate({...noSide,tipY:0,tipX:.38});
const first=q=>q.frames[0].balls[0],next=q=>q.frames[1].balls[0];
assert(next(hi).mx>first(hi).mx&&next(lo).mx<first(lo).mx);
assert(next(si).my>first(si).my);
for(const q of [hi,lo,si])for(const f of q.frames){const b=f.balls[0];assert(Math.abs(Math.hypot(b.mx,b.my,b.mz)-1)<1e-8);}
assert.deepEqual(hi.balls.map(b=>[b.x,b.y]),P.simulate(noSide,'fast').balls.map(b=>[b.x,b.y]));
console.log('Surface marker regression: follow, draw, side spin, unit length, unchanged final ball positions PASS.');
