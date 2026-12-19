// Billiards Physics Lab: deterministic, planar educational solver.
// Units: m, s, radians; spin represented by rim speeds in m/s.
// Coordinates: x right, y down. Positive side spin = clockwise seen from above.
globalThis.Physics=(()=>{
const PI=Math.PI, G=9.81, rad=d=>d*PI/180, deg=a=>a*180/PI, len=Math.hypot, clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), dot=(a,b)=>a.x*b.x+a.y*b.y;
const v=(x=0,y=0)=>({x,y}), add=(a,b)=>v(a.x+b.x,a.y+b.y), sub=(a,b)=>v(a.x-b.x,a.y-b.y), scale=(a,s)=>v(a.x*s,a.y*s), norm=a=>scale(a,1/(len(a.x,a.y)||1)), rot=(a,ang)=>v(a.x*Math.cos(ang)-a.y*Math.sin(ang),a.x*Math.sin(ang)+a.y*Math.cos(ang)), angle=(a,b)=>deg(Math.atan2(a.x*b.y-a.y*b.x,dot(a,b))), distance=(a,b)=>len(a.x-b.x,a.y-b.y);
const tables={snooker:{name:'斯诺克 · 12 英尺',w:3.569,h:1.778,r:.02625,mass:.142,mouth:.067,roll:.011},chinese:{name:'中式八球 · 9 英尺',w:2.54,h:1.27,r:.028575,mass:.17,mouth:.066,roll:.014},pool:{name:'美式台球 · 9 英尺',w:2.54,h:1.27,r:.028575,mass:.17,mouth:.080,roll:.013}};
const pockets=t=>[v(0,0),v(t.w/2,0),v(t.w,0),v(t.w,t.h),v(t.w/2,t.h),v(0,t.h)];
const defaultParams={table:'snooker',speed:2.4,tipX:0,tipY:0,method:'parallel',bridge:.24,naturalPivot:.25,aim:0,elevation:5,squirt:3.0,effectSquirt:true,effectSwerve:true,effectThrow:true,showAngles:false,showStages:true,muSlide:.20,muRoll:null,muBall:.045,railRest:.76,railFriction:.14,railSpinFriction:.20,spinDecay:.22,swerve:.65,showRef:true,showSpin:true,showTrail:true};
function calcAim(s,t){
 let base;
 if(s.aimMode==='manual') base=rot(v(1,0),rad(s.heading||0));
 else if(s.aimMode==='rail') base=norm(sub(s.railAim||s.target,s.balls[0]));
 else if(s.balls.length>1){
  const ob=s.balls[1], target=s.aimMode==='combo'&&s.balls[2]?s.balls[2]:s.aimMode==='bank'?(s.bankAim||pockets(t)[s.pocket||0]):pockets(t)[s.pocket||0];
  let targetCenter=target;
  if(s.aimMode==='combo'&&s.balls[2]) targetCenter=sub(s.balls[2],scale(norm(sub(pockets(t)[s.pocket||0],s.balls[2])),2*t.r));
  const ghost=sub(ob,scale(norm(sub(targetCenter,ob)),2*t.r));
  base=norm(sub(ghost,s.balls[0]));
 } else base=norm(sub(s.target,s.balls[0]));
 let x=s.method==='center'?0:s.tipX,y=s.tipY;
 const d=len(x,y), k=d>.58?.58/d:1; x*=k;y*=k;
 // positive X = left-side of shot, negative screen rotation of cue axis
 const pivot=s.method==='pivot'?deg(Math.atan2(x*t.r,s.bridge)):0;
 const cue=rot(base,rad(-(s.aim+pivot)));
 // positive spin on left makes initial squirt right; at zero offset exactly no squirt.
 const naturalPivot=s.naturalPivot??(t.r*.5/Math.tan(rad(s.squirt||3)));
 const sq=s.effectSquirt===false?0:deg(Math.atan2(x*t.r,naturalPivot));
 return {base,cue,initial:rot(cue,rad(sq)),pivot,sq,x,y,naturalPivot};
}
function makeBall(p,id){return {id,x:p.x,y:p.y,vx:0,vy:0,rx:0,ry:0,side:0,active:true,rails:0,pocket:-1,spinAngle:0,mx:.36,my:-.40,mz:Math.sqrt(1-.36**2-.40**2)}}
function simulate(s,quality='full'){
 const t=tables[s.table], r=t.r, dt=1/600, stepFrames=quality==='full'?5:20;
 const balls=s.balls.map(makeBall), a=calcAim(s,t), cb=balls[0], pks=pockets(t);
 cb.vx=a.initial.x*s.speed;cb.vy=a.initial.y*s.speed;
 // tip contact angular impulse I = 2 mR²/5; longitudinal rim speed 5/2 * offset/R * v.
 const spinAxis=s.effectSwerve===false?a.initial:a.cue;
 cb.rx=spinAxis.x*s.speed*2.5*a.y;cb.ry=spinAxis.y*s.speed*2.5*a.y;
 cb.side=2.5*s.speed*a.x;
 // Cue elevation tilts the side-spin axis, creating transverse bottom-contact slip.
 // Tangential cloth friction then curves the trajectory toward the spin side.
 const tilt=s.effectSwerve===false?0:cb.side*Math.tan(rad(s.elevation))*s.swerve;
 cb.rx+=a.cue.y*tilt;cb.ry-=a.cue.x*tilt;
 let time=0, stopped=false, events=[], frames=[], trail=balls.map(b=>[v(b.x,b.y)]), prev=balls.map(b=>v(b.x,b.y));
 let firstImpact=null, firstRail=null, pocketed=[], minTarget=distance(cb,s.target), targetAtTime=0, maxSlip=0, objectClosest=Infinity, cueAtImpact=null;
 const rolling=s.muRoll??t.roll, limit=25;
 const spinStages=[],initialSpin=spinState(cb);let wasBack=initialSpin.long<-.001,wasRoll=initialSpin.slip<.005;
 function snapshot(){if(quality!=='full')return; frames.push({t:time,balls:balls.map(b=>({x:b.x,y:b.y,active:b.active,side:b.side,rx:b.rx,ry:b.ry,vx:b.vx,vy:b.vy,spinAngle:b.spinAngle,mx:b.mx,my:b.my,mz:b.mz,rails:b.rails}))});}
 function record(e){const row={...e,t:time};events.push(row);return row;}
 snapshot();
 for(let step=0;time<limit;step++){
  time+=dt;
  let moving=false;
  for(const b of balls){
   if(!b.active)continue;
   b.px=b.x;b.py=b.y;b.changed=false;
   let speed=len(b.vx,b.vy), sx=b.vx-b.rx,sy=b.vy-b.ry, slip=len(sx,sy);
   if(slip>.002){
     const dv=Math.min(s.muSlide*G*dt,slip/3.5),ax=-sx/slip*dv,ay=-sy/slip*dv;
     b.vx+=ax;b.vy+=ay;b.rx-=2.5*ax;b.ry-=2.5*ay;

   }else{
     if(speed>.002){const next=Math.max(0,speed-rolling*G*dt),f=next/speed;b.vx*=f;b.vy*=f;b.rx=b.vx;b.ry=b.vy;}
     else b.vx=b.vy=b.rx=b.ry=0;
   }
   b.side=Math.sign(b.side)*Math.max(0,Math.abs(b.side)-s.spinDecay*dt);
   b.spinAngle+=b.side/r*dt;
   // Integrate a surface marker for the cue ball using all three components of rotation.
   // This is a visualization only: the fast solver and collision geometry remain unchanged.
   if(quality==='full'&&b.id===0){
    const wx=-b.ry/r,wy=b.rx/r,wz=b.side/r,w=Math.hypot(wx,wy,wz);
    if(w>1e-8){
     const ux=wx/w,uy=wy/w,uz=wz/w,sin=Math.sin(w*dt),cos=Math.cos(w*dt);
     const x=b.mx,y=b.my,z=b.mz,k=(ux*x+uy*y+uz*z)*(1-cos);
     b.mx=x*cos+(uy*z-uz*y)*sin+ux*k;
     b.my=y*cos+(uz*x-ux*z)*sin+uy*k;
     b.mz=z*cos+(ux*y-uy*x)*sin+uz*k;
    }
   }
   b.x+=b.vx*dt;b.y+=b.vy*dt;
   const state=spinState(b);
   if(b.id===0&&!firstImpact&&!firstRail&&state.speed>.015){if(wasBack&&state.long>=0){spinStages.push({kind:'stun',x:b.x,y:b.y,t:time,dist:distance(b,s.balls[0])});wasBack=false;}if(!wasRoll&&state.slip<.005){spinStages.push({kind:'roll',x:b.x,y:b.y,t:time,dist:distance(b,s.balls[0])});wasRoll=true;}}
   if(b.pendingImpact&&state.slip<.005){b.pendingImpact.e[b.pendingImpact.key]=state.speed;b.pendingImpact=null;}
   if(b.pendingRail&&state.slip<.005){b.pendingRail.afterSkidSpeed=state.speed;b.pendingRail.afterSkidTime=time;b.pendingRail=null;}
   if(speed>.006||slip>.008||Math.abs(b.side)>.01)moving=true;
   // Pocket capture is a simplified mouth region; jaws and rattling not modeled.
   for(let i=0;i<pks.length;i++){
     const p=pks[i]; const edge=(b.x<r+.006||b.x>t.w-r-.006||b.y<r+.006||b.y>t.h-r-.006);
     const capture=t.mouth*(i===1||i===4?.88:1);
     if(edge&&distance(b,p)<capture){b.pendingRail=b.pendingImpact=null;b.active=false;b.pocket=i;b.x=p.x;b.y=p.y;b.vx=b.vy=b.rx=b.ry=b.side=0;pocketed.push({id:b.id,pocket:i});record({kind:'pocket',id:b.id,pocket:i,x:p.x,y:p.y});break;}
   }
   if(!b.active)continue;
   const rails=[];
   if(b.x<r){b.x=r;rails.push({n:v(1,0),name:'左库'});}
   if(b.x>t.w-r){b.x=t.w-r;rails.push({n:v(-1,0),name:'右库'});}
   if(b.y<r){b.y=r;rails.push({n:v(0,1),name:'上库'});}
   if(b.y>t.h-r){b.y=t.h-r;rails.push({n:v(0,-1),name:'下库'});}
   for(const rail of rails){
    const n=rail.n,tg=v(-n.y,n.x),vel=v(b.vx,b.vy),vn=dot(vel,n),vt=dot(vel,tg);
    if(vn>=0)continue;
    b.pendingRail=b.pendingImpact=null;const beforeState=spinState(b),sideBefore=b.side,jn=-(1+s.railRest)*vn, slipT=vt-sideBefore, jt=clamp(-slipT/3.5,-s.railFriction*jn,s.railFriction*jn);
    let next=add(add(vel,scale(n,jn)),scale(tg,jt));
    b.vx=next.x;b.vy=next.y;b.side-=2.5*jt;
    // Effective vertical cushion friction: reduce spin about the horizontal tangent
    // axis, with a Coulomb-style cap proportional to normal impact impulse.
    // The 0.85 relaxation is a teaching calibration, not a 3D nose-contact solution.
    const rn=b.rx*n.x+b.ry*n.y,cap=2.5*(s.railSpinFriction??.20)*jn,drn=clamp(-.85*rn,-cap,cap);
    b.rx+=drn*n.x;b.ry+=drn*n.y;
    // Cushion's vertical contact/cloth losses are represented by effective restitution above.
    b.rails++;b.changed=true;
    const e={kind:'rail',id:b.id,rail:rail.name,n:b.rails,x:b.x,y:b.y,inc:deg(Math.atan2(Math.abs(vt),Math.abs(vn))),out:deg(Math.atan2(Math.abs(dot(next,tg)),Math.abs(dot(next,n)))),speed:len(next.x,next.y),beforeSpeed:len(vel.x,vel.y),running:Math.abs(sideBefore)<.01?'无侧塞':Math.abs(vt)<.02?'近垂直吃库':vt*sideBefore>0?'顺塞趋势':'反塞趋势',sideBefore,sideAfter:b.side,beforeState,afterState:spinState(b),afterSkidSpeed:null};
    const railEvent=record(e);b.pendingRail=railEvent;if(b===cb&&!firstRail)firstRail=railEvent;
   }
  }
  // Equal-mass sphere collision. Tangential friction transfers spin and throws object ball.
  for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
   const b=balls[i],c=balls[j];if(!b.active||!c.active)continue;
   const diff=sub(c,b),dist=len(diff.x,diff.y);if(dist>=2*r||dist<1e-8)continue;
   // Solve the swept circle-contact time within the integration step (when neither ball already hit a rail/ball).
   // This avoids calculating cut angle from a deeply overlapping pair at high speed.
   let n=scale(diff,1/dist),tau=null,contactB=v(b.x,b.y),contactC=v(c.x,c.y);
   if(!b.changed&&!c.changed&&Number.isFinite(b.px)&&Number.isFinite(c.px)){
    const old=v(c.px-b.px,c.py-b.py),delta=sub(diff,old),A=dot(delta,delta),B=2*dot(old,delta),C=dot(old,old)-4*r*r,dis=B*B-4*A*C;
    if(A>1e-12&&C>=-1e-10&&dis>=0){
      const u=(-B-Math.sqrt(dis))/(2*A);
      if(u>=0&&u<=1){tau=u;contactB=v(b.px+(b.x-b.px)*u,b.py+(b.y-b.py)*u);contactC=v(c.px+(c.x-c.px)*u,c.py+(c.y-c.py)*u);n=norm(sub(contactC,contactB));}
    }
   }
   const tg=v(-n.y,n.x),over=2*r-dist;
   const bv=v(b.vx,b.vy),cv=v(c.vx,c.vy),rel=sub(bv,cv),vn=dot(rel,n);
   if(vn<=0){b.x-=n.x*over/2;b.y-=n.y*over/2;c.x+=n.x*over/2;c.y+=n.y*over/2;continue;}
   if(tau===null){b.x-=n.x*over/2;b.y-=n.y*over/2;c.x+=n.x*over/2;c.y+=n.y*over/2;contactB=v(b.x,b.y);contactC=v(c.x,c.y);}
   b.pendingRail=c.pendingRail=b.pendingImpact=c.pendingImpact=null;const preState=spinState(b),sideAtContact=b.side,citSlip=dot(rel,tg),jn=(1+.96)*vn/2, slipT=citSlip+b.side+c.side;
   // Speed-dependent effective ball-ball friction is an educational approximation.
   const mu=s.effectThrow===false?0:s.muBall*(.72+.28/(1+vn*.7));
   const jt=clamp(slipT/7,-mu*jn,mu*jn);
   const imp=add(scale(n,jn),scale(tg,jt)), nb=sub(bv,imp),nc=add(cv,imp);
   b.vx=nb.x;b.vy=nb.y;c.vx=nc.x;c.vy=nc.y;b.side-=2.5*jt;c.side-=2.5*jt;b.changed=c.changed=true;
   if(tau!==null){const rem=dt*(1-tau);b.x=contactB.x+nb.x*rem;b.y=contactB.y+nb.y*rem;c.x=contactC.x+nc.x*rem;c.y=contactC.y+nc.y*rem;}
   const e={kind:'hit',a:i,b:j,x:contactB.x,y:contactB.y,ox:contactC.x,oy:contactC.y,cut:Math.abs(angle(bv,n)),throwAngle:angle(n,nc),before:len(bv.x,bv.y),ratio:1-clamp(Math.abs(Math.sin(rad(angle(bv,n)))),0,1),spinRatio:dot(v(b.rx,b.ry),norm(bv))/(len(bv.x,bv.y)||1),separation:Math.abs(angle(nb,nc)),cbSide:b.side,sideAtContact,citSlip,slipT,preState,postState:spinState(b),cueBefore:bv,normal:n,cbAfter:nb,obAfter:nc};
   const hitEvent=record(e);if(i===0&&!firstImpact){firstImpact=hitEvent;cueAtImpact=contactB;for(const [q,key] of [[b,"cbRollSpeed"],[c,"obRollSpeed"]]){hitEvent[key]=null;const state=spinState(q);if(state.slip<.005)hitEvent[key]=state.speed;else q.pendingImpact={e:hitEvent,key};}}
  }
  const d=distance(cb,s.target);if(d<minTarget){minTarget=d;targetAtTime=time;}
  if(balls[1])objectClosest=Math.min(objectClosest,distance(balls[s.aimMode==='combo'&&balls[2]?2:1],pks[s.pocket||0]));
  if(step%stepFrames===0){
   balls.forEach((b,i)=>{if(distance(b,prev[i])>(quality==='fast'?.02:.005)||!b.active&&distance(b,prev[i])>.0001){trail[i].push(v(b.x,b.y));prev[i]=v(b.x,b.y);}});
   snapshot();
  }
  if(quality==='contact'&&firstImpact)break;
  if(!moving&&step>3){stopped=true;break;}
 }
 balls.forEach((b,i)=>trail[i].push(v(b.x,b.y)));snapshot();
 const deviation=cueAtImpact?dot(sub(cueAtImpact,s.balls[0]),v(-a.base.y,a.base.x)):null;
 return {t:time,table:t,balls,frames,trail,events,firstImpact,firstRail,pocketed,stopped,aim:a,minTarget,targetAtTime,objectClosest,finalTarget:distance(cb,s.target),deviation,spinStages,initialSpin};
}

// Longitudinal and sideways spin ratios are dimensionless rim speed / translational speed.
function spinState(b){const speed=len(b.vx,b.vy),slip=len(b.vx-b.rx,b.vy-b.ry);
 return {speed,slip,long:speed>.012?(b.rx*b.vx+b.ry*b.vy)/(speed*speed):null,side:speed>.012?b.side/speed:null,rim:b.side};
}
function geometricCut(s,t=tables[s.table]){
 if(s.balls.length<2||s.aimMode!=='pot')return null;
 const ob=s.balls[1],n=norm(sub(pockets(t)[s.pocket],ob)),ghost=sub(ob,scale(n,2*t.r)),d=norm(sub(ghost,s.balls[0])),cut=angle(d,n);
 if(Math.abs(cut)>=89.9||!len(d.x,d.y))return null;
 return {n,ghost,d,cut,gear:.4*Math.sin(rad(cut)),fraction:1-Math.abs(Math.sin(rad(cut)))};
}
function angleRefs(e){
 if(!e||e.cut<.3||e.cut>89.9)return null;
 const incoming=norm(e.cueBefore),n=e.normal,cut=angle(incoming,n),side=Math.sign(cut),tangent=norm(sub(incoming,scale(n,dot(incoming,n))));
 // 30-degree curve from ideal natural roll after friction-driven conversion to rolling.
 const roll=norm(add(scale(tangent,5*Math.abs(Math.sin(rad(cut)))),scale(incoming,2)));
 const draw=rot(incoming,rad(-side*(180-3*Math.abs(cut))));
 return {stun:tangent,roll,draw,rollAngle:Math.abs(angle(incoming,roll)),drawAngle:3*Math.abs(cut),rollValid:e.cut>=14.4775&&e.cut<=48.5904,drawValid:e.cut<40};
}
// Approximate fixed cue-stroke-speed experiment; current speed is center-hit equivalent.
function cueSpeedEquivalent(speed,offset,table,mCue=.50){
 return speed/(1+2.5*table.mass/(mCue+table.mass)*offset*offset);
}
function aimForContact(s,geo){
 let z={...s},a=calcAim(z,tables[z.table]);z.aim=a.sq-a.pivot;
 let result;
 for(let k=0;k<7;k++){
  result=simulate(z,'contact');
  if(!result.firstImpact){
   let best=null;for(const d of [-2,-1,-.5,.5,1,2]){const q={...z,aim:clamp(z.aim+d,-15,15)},r=simulate(q,'contact');if(r.firstImpact){const score=Math.abs(angle(r.firstImpact.normal,geo.n));if(!best||score<best.score)best={q,r,score};}}
   if(!best)return null;z=best.q;result=best.r;
  }
  const e=result.firstImpact,err=angle(norm(sub(v(e.x,e.y),s.balls[0])),geo.d);
  if(Math.abs(angle(e.normal,geo.n))<.08)return {z,r:result,e};
  z={...z,aim:clamp(z.aim-err,-15,15)};
 }
 return null;
}
function solveGear(s){
 const geo=geometricCut(s);if(!geo||Math.abs(geo.cut)<1)return null;
 const sign=Math.sign(geo.cut),max=Math.sqrt(Math.max(0,.55**2-s.tipY**2)),samples=[];
 const evalAt=x=>aimForContact({...s,method:s.method==='center'?'parallel':s.method,tipX:sign*x,effectThrow:true},geo);
 let best=null,lo=null,hi=null;
 for(let i=0;i<=10;i++){const x=max*i/10,q=evalAt(x);if(!q)continue;const f=q.e.slipT*sign;const row={x,q,f};samples.push(row);if(!best||Math.abs(f)<Math.abs(best.f))best=row;if(samples.length>1){const last=samples[samples.length-2];if(last.f*f<=0){lo=last;hi=row;break;}}}
 if(lo&&hi){for(let i=0;i<9;i++){const x=(lo.x+hi.x)/2,q=evalAt(x);if(!q)break;const row={x,q,f:q.e.slipT*sign};if(Math.abs(row.f)<Math.abs(best.f))best=row;if(lo.f*row.f<=0)hi=row;else lo=row;}}
 return best?{...best.q,gear:geo.gear,feasible:Math.abs(best.f)<.025,limit:max}:null;
}
// Local contiguous pocket window. Resolution is finite; not a guarantee of real-world success.
function pocketMargin(s){
 if(s.balls.length!==2||s.aimMode!=='pot')return null;
 const cache=new Map(),t=tables[s.table],p=s.pocket;
 const evalAt=x=>{x=Math.round(x*1e6)/1e6;if(!cache.has(x)){const r=simulate({...s,aim:x},'fast'),ok=r.pocketed.some(z=>z.id===1&&z.pocket===p)&&!r.pocketed.some(z=>z.id===0);cache.set(x,{ok,r});}return cache.get(x);};
 const current=clamp(s.aim,-15,15);let center=current;
 if(!evalAt(center).ok){let candidates=[];for(let i=0;i<=200;i++){let a=-15+i*.15,q=evalAt(a);if(q.ok)candidates.push(a);}if(!candidates.length){let best=[...cache].sort((a,b)=>a[1].r.objectClosest-b[1].r.objectClosest)[0];for(let i=-15;i<=15;i++){let a=clamp(best[0]+i*.01,-15,15);if(evalAt(a).ok)candidates.push(a);}}
 if(!candidates.length)return {found:false,count:cache.size};center=candidates.reduce((a,b)=>Math.abs(a-current)<Math.abs(b-current)?a:b);}
 function bound(dir){let ok=center,fail=null;for(let i=1;i<=600;i++){let a=clamp(center+dir*i*.05,-15,15);if(!evalAt(a).ok){fail=a;break;}ok=a;if(Math.abs(a)>=15)return {angle:a,capped:true};}
 if(fail===null)return {angle:ok,capped:true};for(let i=0;i<8;i++){let a=(ok+fail)/2;if(evalAt(a).ok)ok=a;else fail=a;}return {angle:ok,capped:false};}
 const left=bound(1),right=bound(-1),dist=distance(s.balls[0],s.balls[1]);
 return {found:true,center,current,currentMakes:evalAt(current).ok,left,right,leftMM:Math.tan(rad(left.angle-center))*dist*1000,rightMM:Math.tan(rad(center-right.angle))*dist*1000,count:cache.size};
}

return {tables,pockets,v,add,sub,scale,norm,rot,angle,clamp,rad,deg,distance,len,calcAim,simulate,defaultParams,spinState,geometricCut,angleRefs,cueSpeedEquivalent,aimForContact,solveGear,pocketMargin};
})();
