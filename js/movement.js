/* Camera-relative human locomotion. Velocity has weight, but controls stay
   responsive. Real movement, not held keys, drives the animation telemetry. */
(function (AC) {
  'use strict';
  const U = AC.U;
  const ACCEL = 260, DECEL = 300, BRAKE = 380;
  const SPRINT_MULT = 1.82, SPRINT_STAM_COST = 18;
  const DASH_SPEED = 220, DODGE_ENTRY = 70, DODGE_BURST = 140;
  function moveCircle(p, dx, dy) {
    const len = Math.hypot(dx,dy);
    if (len < .00001) return;
    const steps = Math.max(1,Math.ceil(len/Math.max(6,p.radius*.55)));
    const sx=dx/steps, sy=dy/steps;
    let x=p.x,y=p.y;
    for(let i=0;i<steps;i++) {
      let r=AC.World.resolveCircle(x+sx,y,p.radius); x=r.x;y=r.y;
      r=AC.World.resolveCircle(x,y+sy,p.radius); x=r.x;y=r.y;
    }
    p.x=x;p.y=y;
  }
  function inputDir() {
    const IN=AC.Input;
    const x=(IN.isDown('KeyD')||IN.isDown('ArrowRight')?1:0)-(IN.isDown('KeyA')||IN.isDown('ArrowLeft')?1:0);
    const y=(IN.isDown('KeyS')||IN.isDown('ArrowDown')?1:0)-(IN.isDown('KeyW')||IN.isDown('ArrowUp')?1:0);
    if(!x&&!y)return null;
    const yaw=AC.Game.camYaw||0, s=Math.sin(yaw), c=Math.cos(yaw);
    const dx=s*y+c*x,dy=c*y-s*x,len=Math.hypot(dx,dy);
    return {x:dx/len,y:dy/len};
  }
  function steer(p,tx,ty,step) {
    const x=tx-p.vx,y=ty-p.vy,d=Math.hypot(x,y);
    if(d<=step){p.vx=tx;p.vy=ty;}
    else{p.vx+=x/d*step;p.vy+=y/d*step;}
  }
  function record(p,x0,y0,dt) {
    const vx=(p.x-x0)/dt,vy=(p.y-y0)/dt;
    const prev=p.motion||{vx:0,vy:0,distance:0};
    const ax=(vx-prev.vx)/dt,ay=(vy-prev.vy)/dt;
    p.motion={vx,vy,speed:Math.hypot(vx,vy),distance:prev.distance+Math.hypot(p.x-x0,p.y-y0),
      accelForward:U.clamp(ax*Math.cos(p.facing)+ay*Math.sin(p.facing),-450,450),
      accelSide:U.clamp(-ax*Math.sin(p.facing)+ay*Math.cos(p.facing),-450,450),
      sprint:p.sprintBlend||0,walk:p.walkBlend||0};
  }
  function update(p,dt,game) {
    if(p.dead)return;
    dt=Math.max(.001,dt);
    const x0=p.x,y0=p.y;
    p.knockX*=Math.exp(-9*dt);p.knockY*=Math.exp(-9*dt);
    p.lungeX*=Math.exp(-15*dt);p.lungeY*=Math.exp(-15*dt);
    if(p.dodgeTimer>0) {
      p.dodgeTimer=Math.max(0,p.dodgeTimer-dt);
      const t=U.clamp(p.dodgeTimer/Math.max(.001,p.dodgeMax),0,1);
      const speed=DODGE_ENTRY+DODGE_BURST*Math.pow(t,.7);
      moveCircle(p,(Math.cos(p.dodgeDir)*speed+p.knockX+p.lungeX)*dt,(Math.sin(p.dodgeDir)*speed+p.knockY+p.lungeY)*dt);
      p.vx=0;p.vy=0;p.sprintBlend=0;
      p.ghostTimer-=dt;
      if(p.ghostTimer<=0){p.ghostTimer=.07;game.spawnParticles(p.x,p.y,1,p.race.accent,{vx:0,vy:0,life:.18,size:4,drag:6,glow:true});}
      if(p.dodgeTimer<=0)p.dodgeCd=.14;
      record(p,x0,y0,dt);return;
    }
    if(p.dashTimer>0) {
      p.dashTimer=Math.max(0,p.dashTimer-dt);
      const t=U.clamp(p.dashTimer/Math.max(.001,p.dashMax),0,1);
      const speed=DASH_SPEED*(.35+.65*t);
      moveCircle(p,(Math.cos(p.dashDir)*speed+p.knockX+p.lungeX)*dt,(Math.sin(p.dashDir)*speed+p.knockY+p.lungeY)*dt);
      p.vx=0;p.vy=0;p.sprintBlend=0;
      record(p,x0,y0,dt);return;
    }
    const dir=inputDir(),IN=AC.Input;
    const walk=IN.isDown('AltLeft')||IN.isDown('AltRight');
    const sprint=!!dir&&!walk&&(IN.isDown('ShiftLeft')||IN.isDown('ShiftRight'))&&p.stamina>0&&!p.attack;
    p.walkBlend=U.damp(p.walkBlend||0,walk?1:0,9,dt);
    p.sprintBlend=U.damp(p.sprintBlend||0,sprint?1:0,7,dt);
    if(sprint)p.stamina=Math.max(0,p.stamina-SPRINT_STAM_COST*dt);
    let speed=p.moveSpeed*(1-.55*p.walkBlend)*(1+(SPRINT_MULT-1)*p.sprintBlend);
    if(game.lockTarget&&dir) speed*=.74+.26*Math.abs(dir.x*Math.cos(p.facing)+dir.y*Math.sin(p.facing));
    if(p.parryTimer>0)speed*=.4;
    if(p.attack)speed*=p.attack.phase==='windup'?.22:p.attack.phase==='active'?.08:.45;
    const tx=dir?dir.x*speed:0,ty=dir?dir.y*speed:0;
    const reversing=dir&&(p.vx*dir.x+p.vy*dir.y)<-5;
    const acceleration=!dir?DECEL:reversing?BRAKE:ACCEL;
    steer(p,tx,ty,acceleration*dt*(p.grounded===false?.4:1));
    const proposedX=(p.vx+p.knockX+p.lungeX)*dt,proposedY=(p.vy+p.knockY+p.lungeY)*dt;
    moveCircle(p,proposedX,proposedY);
    // Cancel the velocity component a wall rejected. This prevents a run
    // in place and lets a diagonal approach slide naturally along it.
    if(Math.abs(p.x-x0-proposedX)>1)p.vx=(p.x-x0)/dt;
    if(Math.abs(p.y-y0-proposedY)>1)p.vy=(p.y-y0)/dt;
    record(p,x0,y0,dt);
    p.walkPhase+=(p.motion.speed*dt)/42*U.TAU;
    p.stepTimer=(p.stepTimer||0)-dt;
    if(p.motion.speed>75&&p.stepTimer<=0) {
      p.stepTimer=.25;
      game.spawnParticles(p.x-Math.cos(p.facing)*7,p.y-Math.sin(p.facing)*7,2,'#6a6270',{
        vx:-p.vx*.1,vy:-p.vy*.1,life:.35,size:2,drag:3});
    }
  }
  AC.Movement={update,moveCircle,direction:inputDir};
})(window.AC);
