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
 const [speed,aim]=[[1,10.5],[1.75,12],[4,10.5],[4.9,7.5]][n-1];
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
// Practical rules and independent physics switches.
const pivot=P.calcAim({...common,tipX:.38,method:'pivot',bridge:.25,naturalPivot:.25},t);
assert(Math.abs(P.angle(pivot.base,pivot.initial))<1e-9);
const shorter=P.calcAim({...common,tipX:.38,method:'pivot',bridge:.15,naturalPivot:.25},t);
const longer=P.calcAim({...common,tipX:.38,method:'pivot',bridge:.4,naturalPivot:.25},t);
assert(P.angle(shorter.base,shorter.initial)<0&&P.angle(longer.base,longer.initial)>0);
const straight={...common,balls:[v(.4,.8)],tipX:.35,tipY:.2,elevation:8,target:v(1,.8),effectSwerve:false},noSwerve=P.simulate(straight);
const untilRail=noSwerve.firstRail?.t??noSwerve.t;
for(const f of noSwerve.frames.filter(f=>f.t<untilRail)) {const x=P.sub(f.balls[0],straight.balls[0]);assert(Math.abs(x.x*noSwerve.aim.initial.y-x.y*noSwerve.aim.initial.x)<1e-8);}
const pk=P.pockets(t)[2],u=P.norm(P.sub(v(t.w/2,t.h/2),pk)),ob=P.add(pk,P.scale(u,.8)),ghost=P.add(ob,P.scale(u,2*t.r));
const atCut=cut=>({...common,aimMode:'pot',pocket:2,balls:[P.add(ghost,P.scale(P.rot(u,P.rad(cut)),.6)),ob],tipX:0,tipY:.4,speed:2.5,bankAim:v(9,9)});
const half=atCut(30),g=P.geometricCut(half);
assert(Math.abs(g.gear+.2)<1e-8);
assert(Math.abs(P.angle(P.calcAim(half,t).base,g.d))<1e-8,'direct pot must ignore bank aim');
const gear=P.solveGear({...half,tipY:.2});
assert(gear&&gear.feasible&&gear.z.tipX<0&&Math.abs(gear.e.throwAngle)<.1);
const under=P.aimForContact({...gear.z,tipX:gear.z.tipX*.6},g),over=P.aimForContact({...gear.z,tipX:gear.z.tipX*1.35},g);
assert(under&&over&&under.e.throwAngle*over.e.throwAngle<0);
const roll=P.simulate(half,'fast');assert(Math.abs(roll.firstImpact.cut-30)<.01);
assert(Math.abs(P.angleRefs(roll.firstImpact).rollAngle-33.67)<.1);
const shallow=P.simulate(atCut(14.4775),'fast'),ref=P.angleRefs(shallow.firstImpact);
assert(Math.abs(Math.abs(P.angle(P.scale(P.norm(shallow.firstImpact.cueBefore),-1),ref.draw))-3*14.4775)<.1);
const stages=P.simulate({...common,balls:[v(.3,.9)],target:v(2.8,.9),tipY:-.36,speed:1.7});
assert(stages.spinStages.some(x=>x.kind==='stun')&&stages.spinStages.some(x=>x.kind==='roll'));
const noThrow=P.simulate({...half,effectThrow:false},'fast');assert(Math.abs(noThrow.firstImpact.throwAngle)<1e-6);
const rail=P.simulate({...common,balls:[v(.25,.89)],target:v(2,.89),heading:180,tipY:.4,speed:2.2});
assert(rail.firstRail.beforeState&&rail.firstRail.afterState&&rail.firstRail.afterSkidSpeed<rail.firstRail.speed);
assert(Math.abs(rail.firstRail.afterSkidSpeed/rail.firstRail.beforeSpeed-.5)<.03);
const margin=P.pocketMargin({...half,tipY:.2});assert(margin.found&&margin.left.angle>margin.right.angle);
assert(roll.firstImpact.cbRollSpeed!==undefined&&roll.firstImpact.obRollSpeed!==undefined);
console.log('Practical rules PASS: natural pivot, isolated squirt/throw, 40% / gear sign reversal, natural-roll and draw reference directions, drag, rail braking, pocket window.');
