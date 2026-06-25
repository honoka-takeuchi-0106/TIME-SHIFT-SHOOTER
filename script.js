const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
canvas.width = 480;
canvas.height = 640;

// ── Audio ────────────────────────────────────────────────
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let soundEnabled = true;
function playBeep(freq, dur, type = 'square', vol = 0.15) {
  if (!soundEnabled) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.connect(g); g.connect(audioCtx.destination);
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  o.start(); o.stop(audioCtx.currentTime + dur);
}
function sfxShoot()   { playBeep(880, 0.08, 'square', 0.08); }
function sfxHit()     { playBeep(200, 0.15, 'sawtooth', 0.2); }
function sfxExplode() { playBeep(120, 0.3, 'sawtooth', 0.25); }
function sfxLaser()   { playBeep(60,  0.4, 'sawtooth', 0.3); }
function sfxBoss()    { for (let i=0;i<6;i++) setTimeout(()=>playBeep(80+i*40,0.2,'sawtooth',0.2),i*80); }
function sfxRewind()  { if (!soundEnabled) return; for (let i=0;i<8;i++) setTimeout(()=>playBeep(400+i*80,0.08,'square',0.12),i*40); }
function sfxCombo()   { playBeep(1200, 0.1, 'square', 0.1); }

// ── Utils ────────────────────────────────────────────────
function rectHit(ax,ay,aw,ah, bx,by,bw,bh) {
  return Math.abs(ax-bx)<(aw+bw)/2 && Math.abs(ay-by)<(ah+bh)/2;
}
function rand(min,max){ return min+Math.random()*(max-min); }

// ── Particle ─────────────────────────────────────────────
class Particle {
  constructor(x,y,vx,vy,color,life,r=3){
    this.x=x; this.y=y; this.vx=vx; this.vy=vy;
    this.color=color; this.life=life; this.maxLife=life; this.r=r;
  }
  update(){ this.x+=this.vx; this.y+=this.vy; this.vy+=0.08; this.life--; }
  draw(){
    const a=this.life/this.maxLife;
    ctx.globalAlpha=a;
    ctx.fillStyle=this.color;
    ctx.beginPath();
    ctx.arc(this.x,this.y,this.r*a,0,Math.PI*2);
    ctx.fill();
    ctx.globalAlpha=1;
  }
  get dead(){ return this.life<=0; }
}

function spawnExplosion(x,y,color='#ffb7d5',n=16){
  const arr=[];
  for(let i=0;i<n;i++) arr.push(new Particle(x,y,rand(-4,4),rand(-4,1),color,rand(20,40)));
  return arr;
}

// ── Stars ────────────────────────────────────────────────
class Stars {
  constructor(){
    this.list=Array.from({length:80},()=>({
      x:Math.random()*canvas.width, y:Math.random()*canvas.height,
      r:rand(0.5,2), vy:rand(0.5,2),
      type:Math.random()<0.12?3:Math.random()<0.3?1:Math.random()<0.5?2:0
    }));
  }
  update(){ for(const s of this.list){ s.y+=s.vy; if(s.y>canvas.height){s.y=0;s.x=Math.random()*canvas.width;} } }
  draw(){
    for(const s of this.list){
      ctx.fillStyle=s.type===1?'#ffb7d5':s.type===2?'#d4b0ff':'#fff';
      if(s.type===3){
        // tiny heart
        ctx.save(); ctx.translate(s.x,s.y); ctx.scale(s.r*0.5,s.r*0.5);
        ctx.fillStyle='#ffb7d5';
        ctx.beginPath(); ctx.moveTo(0,1); ctx.bezierCurveTo(-3,-2,-6,0,-3,3); ctx.bezierCurveTo(0,6,0,6,0,6); ctx.bezierCurveTo(0,6,0,6,3,3); ctx.bezierCurveTo(6,0,3,-2,0,1); ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
      }
    }
  }
}

// ── Bullet ───────────────────────────────────────────────
class Bullet {
  constructor(x,y,vx,vy,isPlayer,w=4,h=10,color=null){
    this.x=x; this.y=y; this.vx=vx; this.vy=vy;
    this.isPlayer=isPlayer; this.w=w; this.h=h;
    this.color=color||(isPlayer?'#ff88cc':'#ffcc44');
    this.dead=false;
  }
  update(){ this.x+=this.vx; this.y+=this.vy; if(this.y<-20||this.y>canvas.height+20||this.x<-20||this.x>canvas.width+20) this.dead=true; }
  draw(){
    if(this.isPlayer){
      // heart bullet
      ctx.save(); ctx.translate(this.x,this.y); ctx.scale(0.9,0.9);
      ctx.fillStyle='#ff88cc';
      ctx.beginPath(); ctx.moveTo(0,4); ctx.bezierCurveTo(-6,-2,-10,0,-5,5); ctx.bezierCurveTo(0,10,0,10,0,10); ctx.bezierCurveTo(0,10,0,10,5,5); ctx.bezierCurveTo(10,0,6,-2,0,4); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle=this.color; ctx.beginPath(); ctx.arc(this.x,this.y,this.w/2+1,0,Math.PI*2); ctx.fill();
    }
  }
  snapshot(){ return {x:this.x,y:this.y,vx:this.vx,vy:this.vy,isPlayer:this.isPlayer,w:this.w,h:this.h,color:this.color}; }
  static fromSnapshot(s){ return new Bullet(s.x,s.y,s.vx,s.vy,s.isPlayer,s.w,s.h,s.color); }
}

// ── Laser ────────────────────────────────────────────────
class Laser {
  constructor(x,targetX){
    this.x=x; this.targetX=targetX;
    this.warn=90; this.active=30; this.phase='warn'; // warn→fire→dead
    this.dead=false; this.w=8;
  }
  update(){
    if(this.phase==='warn'){ this.warn--; if(this.warn<=0) this.phase='fire'; }
    else if(this.phase==='fire'){ this.active--; if(this.active<=0){ this.dead=true; } }
  }
  draw(){
    if(this.phase==='warn'){
      // 予告線
      const a=1-(this.warn/90);
      ctx.strokeStyle=`rgba(255,80,80,${a*0.8})`;
      ctx.lineWidth=2;
      ctx.setLineDash([6,6]);
      ctx.beginPath(); ctx.moveTo(this.targetX,0); ctx.lineTo(this.targetX,canvas.height); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle=`rgba(255,60,60,${this.active/30})`;
      ctx.lineWidth=this.w;
      ctx.beginPath(); ctx.moveTo(this.targetX,0); ctx.lineTo(this.targetX,canvas.height); ctx.stroke();
      // glow
      ctx.strokeStyle=`rgba(255,180,180,${this.active/60})`;
      ctx.lineWidth=this.w*3;
      ctx.beginPath(); ctx.moveTo(this.targetX,0); ctx.lineTo(this.targetX,canvas.height); ctx.stroke();
    }
  }
  hitsPlayer(p){ return this.phase==='fire' && Math.abs(p.x-this.targetX)<this.w/2+p.w/2; }
}

// ── Enemy base ───────────────────────────────────────────
class EnemyBase {
  constructor(x,y,hp,w,h){ this.x=x; this.y=y; this.hp=hp; this.w=w; this.h=h; this.dead=false; this.score=100; }
  hits(b){ return rectHit(this.x,this.y,this.w,this.h, b.x,b.y,b.w,b.h); }
  takeDamage(n=1){ this.hp-=n; if(this.hp<=0) this.dead=true; }
  snapshot(){ return {type:this.constructor.name,x:this.x,y:this.y,hp:this.hp}; }
}

// ── NormalEnemy ──────────────────────────────────────────
class NormalEnemy extends EnemyBase {
  constructor(x,y){ super(x,y,1,36,28); this.vy=1.4; this.t=rand(0,120); this.si=rand(80,140); this.score=100; }
  update(bullets){
    this.y+=this.vy; if(this.y>canvas.height+40) this.dead=true;
    this.t++; if(this.t>=this.si){ this.t=0; bullets.push(new Bullet(this.x,this.y+14,0,3,false)); }
  }
  draw(){
    ctx.save(); ctx.translate(this.x,this.y);
    // UFO saucer
    ctx.fillStyle='#ff85c2';
    ctx.beginPath(); ctx.ellipse(0,4,20,8,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ff5fa0';
    ctx.beginPath(); ctx.ellipse(0,2,12,5,0,0,Math.PI*2); ctx.fill();
    // dome
    ctx.fillStyle='#c0e8ff';
    ctx.beginPath(); ctx.arc(0,-4,11,Math.PI,0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#88ccff'; ctx.lineWidth=1; ctx.stroke();
    // face inside dome
    ctx.fillStyle='#4a2060';
    ctx.beginPath(); ctx.arc(-4,-5,2.5,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(4,-5,2.5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-3,-6,1,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,-6,1,0,Math.PI*2); ctx.fill();
    // lights
    for(let i=-1;i<=1;i++){ ctx.fillStyle=i===0?'#ffe000':'#ff88d0'; ctx.beginPath(); ctx.arc(i*9,5,2.5,0,Math.PI*2); ctx.fill(); }
    ctx.restore();
  }
  snapshot(){ return {...super.snapshot(),vy:this.vy,t:this.t,si:this.si}; }
  static fromSnapshot(s){ const e=new NormalEnemy(s.x,s.y); e.hp=s.hp; e.vy=s.vy; e.t=s.t; e.si=s.si; return e; }
}

// ── SniperEnemy ──────────────────────────────────────────
class SniperEnemy extends EnemyBase {
  constructor(x,y){ super(x,y,1,30,30); this.vy=0.6; this.t=rand(60,120); this.si=150; this.score=150; }
  update(bullets,player){
    this.y+=this.vy; if(this.y>canvas.height+40) this.dead=true;
    this.t++; if(this.t>=this.si){
      this.t=0;
      const dx=player.x-this.x, dy=player.y-this.y, len=Math.hypot(dx,dy)||1;
      bullets.push(new Bullet(this.x,this.y,dx/len*4,dy/len*4,false,5,5,'#ff0'));
    }
  }
  draw(){
    ctx.save(); ctx.translate(this.x,this.y);
    // body
    ctx.fillStyle='#d4b0ff';
    ctx.beginPath(); ctx.ellipse(0,2,13,14,0,0,Math.PI*2); ctx.fill();
    // ears
    ctx.fillStyle='#e8d0ff';
    ctx.beginPath(); ctx.ellipse(-7,-18,4,10,-.2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(7,-18,4,10,.2,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ffb7d5';
    ctx.beginPath(); ctx.ellipse(-7,-18,2,7,-.2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(7,-18,2,7,.2,0,Math.PI*2); ctx.fill();
    // head
    ctx.fillStyle='#d4b0ff';
    ctx.beginPath(); ctx.arc(0,-6,11,0,Math.PI*2); ctx.fill();
    // eyes (targeting)
    ctx.fillStyle='#ff3388'; ctx.beginPath(); ctx.arc(-4,-7,3,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(4,-7,3,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-3,-8,1.2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,-8,1.2,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ffaacc'; ctx.beginPath(); ctx.arc(0,-2,2,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  snapshot(){ return {...super.snapshot(),vy:this.vy,t:this.t,si:this.si}; }
  static fromSnapshot(s){ const e=new SniperEnemy(s.x,s.y); e.hp=s.hp; e.vy=s.vy; e.t=s.t; e.si=s.si; return e; }
}

// ── ChaserEnemy ──────────────────────────────────────────
class ChaserEnemy extends EnemyBase {
  constructor(x,y){ super(x,y,2,28,28); this.vx=0; this.vy=0.8; this.score=200; this.t=rand(0,60); this.si=90; }
  update(bullets,player){
    const dx=player.x-this.x, dy=player.y-this.y, len=Math.hypot(dx,dy)||1;
    this.vx+=(dx/len*1.5-this.vx)*0.04;
    this.vy+=(dy/len*1.5-this.vy)*0.04;
    this.x+=this.vx; this.y+=this.vy;
    if(this.y>canvas.height+60) this.dead=true;
    this.t++; if(this.t>=this.si){ this.t=0; bullets.push(new Bullet(this.x,this.y+14,0,3.5,false,4,8,'#f0a')); }
  }
  draw(){
    ctx.save(); ctx.translate(this.x,this.y);
    // tentacles
    ctx.strokeStyle='#7fffd4'; ctx.lineWidth=3; ctx.lineCap='round';
    for(let i=0;i<6;i++){
      const a=(Math.PI/5)*i-Math.PI/2+Math.PI*0.3;
      const wave=Math.sin(Date.now()/200+i)*4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a)*8,Math.sin(a)*8+4); ctx.quadraticCurveTo(Math.cos(a)*16+wave,Math.sin(a)*16+8,Math.cos(a)*14+wave,Math.sin(a)*20+12); ctx.stroke();
    }
    // body
    ctx.fillStyle='#40e0a0';
    ctx.beginPath(); ctx.arc(0,0,14,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#20c080';
    ctx.beginPath(); ctx.arc(0,-2,10,Math.PI,0); ctx.fill();
    // eyes
    ctx.fillStyle='#fff';
    ctx.beginPath(); ctx.arc(-5,-2,4,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,-2,4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#1a0030';
    ctx.beginPath(); ctx.arc(-5,-2,2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,-2,2,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-4,-3,1,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(6,-3,1,0,Math.PI*2); ctx.fill();
    // blush
    ctx.fillStyle='rgba(255,150,200,0.5)'; ctx.beginPath(); ctx.ellipse(-9,2,4,2.5,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9,2,4,2.5,0,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  snapshot(){ return {...super.snapshot(),vx:this.vx,vy:this.vy,t:this.t,si:this.si}; }
  static fromSnapshot(s){ const e=new ChaserEnemy(s.x,s.y); e.hp=s.hp; e.vx=s.vx; e.vy=s.vy; e.t=s.t; e.si=s.si; return e; }
}

// ── LaserEnemy ───────────────────────────────────────────
class LaserEnemy extends EnemyBase {
  constructor(x,y){ super(x,y,3,40,24); this.vy=0.5; this.t=0; this.si=200; this.score=300; this.lasers=[]; }
  update(bullets,player){
    this.y+=this.vy; if(this.y>canvas.height+60) this.dead=true;
    this.t++; if(this.t>=this.si){ this.t=0; this.lasers.push(new Laser(this.x,player.x)); }
    this.lasers.forEach(l=>l.update());
    this.lasers=this.lasers.filter(l=>!l.dead);
  }
  draw(){
    ctx.save(); ctx.translate(this.x,this.y);
    // body (pumpkin-ish)
    ctx.fillStyle='#ffcc44';
    ctx.beginPath(); ctx.ellipse(0,2,20,14,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ffaa00';
    ctx.beginPath(); ctx.ellipse(-8,2,6,13,-.2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8,2,6,13,.2,0,Math.PI*2); ctx.fill();
    // head top
    ctx.fillStyle='#4a8820'; ctx.fillRect(-4,-16,8,6); ctx.beginPath(); ctx.arc(0,-17,6,0,Math.PI*2); ctx.fill();
    // eyes — angry
    ctx.fillStyle='#cc2200';
    ctx.beginPath(); ctx.arc(-7,0,4,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(7,0,4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ff6600'; ctx.beginPath(); ctx.arc(-7,0,2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(7,0,2,0,Math.PI*2); ctx.fill();
    // charge glow when about to fire
    if(this.t>this.si*0.7){
      const glow=((this.t-this.si*0.7)/(this.si*0.3));
      ctx.fillStyle=`rgba(255,80,80,${glow*0.4})`;
      ctx.beginPath(); ctx.arc(0,2,22,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
    this.lasers.forEach(l=>l.draw());
  }
  snapshot(){ return {...super.snapshot(),vy:this.vy,t:this.t,si:this.si}; }
  static fromSnapshot(s){ const e=new LaserEnemy(s.x,s.y); e.hp=s.hp; e.vy=s.vy; e.t=s.t; e.si=s.si; return e; }
}

const ENEMY_CLASSES = { NormalEnemy, SniperEnemy, ChaserEnemy, LaserEnemy };


// ── Boss ─────────────────────────────────────────────────
class Boss extends EnemyBase {
  constructor(){
    super(canvas.width/2, -80, 60, 80, 60);
    this.targetY=80; this.phase=1; this.t=0; this.score=3000;
    this.lasers=[]; this.entryDone=false; this.moveDir=1; this.moveT=0;
  }
  get maxHp(){ return 60; }
  update(bullets,player){
    // entry
    if(!this.entryDone){ this.y+=2; if(this.y>=this.targetY) this.entryDone=true; return; }
    // phase transitions
    if(this.phase===1 && this.hp<=40) this.phase=2;
    if(this.phase===2 && this.hp<=20) this.phase=3;
    // lateral movement
    this.moveT++;
    this.x+=this.moveDir*1.2;
    if(this.x>canvas.width-50||this.x<50) this.moveDir*=-1;
    this.t++;
    if(this.phase===1 && this.t%90===0){
      // radial burst
      for(let i=0;i<12;i++){
        const a=(Math.PI*2/12)*i;
        bullets.push(new Bullet(this.x,this.y+30,Math.cos(a)*2.5,Math.sin(a)*2.5,false,6,6,'#f66'));
      }
    }
    if(this.phase===2 && this.t%80===0){
      // homing missiles (slow tracking)
      for(let i=-1;i<=1;i+=2){
        const b=new Bullet(this.x+i*20,this.y+30,i*1.5,2,false,7,14,'#f0f');
        b.homing=true; b.target=player;
        bullets.push(b);
      }
    }
    if(this.phase===3 && this.t%160===0){
      this.lasers.push(new Laser(this.x,player.x));
    }
    if(this.phase===3 && this.t%60===0){
      bullets.push(new Bullet(this.x,this.y+30,rand(-2,2),3,false,5,5,'#f84'));
    }
    this.lasers.forEach(l=>l.update());
    this.lasers=this.lasers.filter(l=>!l.dead);
  }
  draw(){
    ctx.save(); ctx.translate(this.x,this.y);
    const pc=this.phase===1?'#ff85c2':this.phase===2?'#b87fff':'#ff9944';
    const dark=this.phase===1?'#d44090':this.phase===2?'#7733cc':'#cc6600';
    // cape / wings
    ctx.fillStyle=dark;
    ctx.beginPath(); ctx.moveTo(-40,-10); ctx.bezierCurveTo(-70,20,-60,50,-30,40); ctx.lineTo(0,30); ctx.lineTo(30,40); ctx.bezierCurveTo(60,50,70,20,40,-10); ctx.closePath(); ctx.fill();
    // body
    ctx.fillStyle=pc;
    ctx.beginPath(); ctx.ellipse(0,10,30,26,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff8fc';
    ctx.beginPath(); ctx.ellipse(0,14,16,16,0,0,Math.PI*2); ctx.fill();
    // head
    ctx.fillStyle=pc;
    ctx.beginPath(); ctx.arc(0,-20,28,0,Math.PI*2); ctx.fill();
    // ears
    ctx.fillStyle=pc;
    ctx.beginPath(); ctx.moveTo(-20,-40); ctx.lineTo(-34,-62); ctx.lineTo(-6,-42); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(20,-40);  ctx.lineTo(34,-62);  ctx.lineTo(6,-42);  ctx.closePath(); ctx.fill();
    ctx.fillStyle='#ffb7d5';
    ctx.beginPath(); ctx.moveTo(-19,-42); ctx.lineTo(-28,-58); ctx.lineTo(-9,-44); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(19,-42);  ctx.lineTo(28,-58);  ctx.lineTo(9,-44);  ctx.closePath(); ctx.fill();
    // crown
    ctx.fillStyle='#ffe000';
    ctx.beginPath(); ctx.moveTo(-18,-44); ctx.lineTo(-14,-54); ctx.lineTo(-8,-46); ctx.lineTo(0,-58); ctx.lineTo(8,-46); ctx.lineTo(14,-54); ctx.lineTo(18,-44); ctx.closePath(); ctx.fill();
    ctx.fillStyle='#ff4466'; ctx.beginPath(); ctx.arc(0,-54,4,0,Math.PI*2); ctx.fill();
    // eyes (phase-tinted)
    const eyeCol=this.phase===1?'#5a3e7a':this.phase===2?'#cc0066':'#cc3300';
    ctx.fillStyle=eyeCol;
    ctx.beginPath(); ctx.arc(-11,-22,7,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(11,-22,7,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-9,-24,2.5,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(13,-24,2.5,0,Math.PI*2); ctx.fill();
    // nose & mouth
    ctx.fillStyle='#ff6699'; ctx.beginPath(); ctx.arc(0,-12,4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#cc0044'; ctx.lineWidth=2; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(-8,-7); ctx.quadraticCurveTo(0,-4,8,-7); ctx.stroke();
    // whiskers
    ctx.strokeStyle='rgba(255,255,255,0.7)'; ctx.lineWidth=1.5;
    for(const s of[-1,1]){ ctx.beginPath(); ctx.moveTo(s*5,-12); ctx.lineTo(s*26,-10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(s*5,-12); ctx.lineTo(s*26,-14); ctx.stroke(); }
    // phase label
    ctx.font='bold 11px sans-serif'; ctx.fillStyle='#fff'; ctx.textAlign='center';
    ctx.fillText(`PHASE ${this.phase}`,0,44);
    // HP bar
    const bw=80,bh=7,pct=this.hp/this.maxHp;
    ctx.fillStyle='rgba(0,0,0,0.4)'; ctx.fillRect(-40,50,bw,bh);
    ctx.fillStyle=pct>0.5?'#88ff88':pct>0.25?'#ffee44':'#ff4444';
    ctx.fillRect(-40,50,bw*pct,bh);
    ctx.strokeStyle='#fff'; ctx.lineWidth=1; ctx.strokeRect(-40,50,bw,bh);
    ctx.restore();
    this.lasers.forEach(l=>l.draw());
  }
}

// ── Player ───────────────────────────────────────────────
class Player {
  constructor(){
    this.x=canvas.width/2; this.y=canvas.height-80;
    this.w=32; this.h=32; this.speed=4;
    this.hp=3; this.shootCooldown=0; this.invincible=0;
    this.dead=false; this.moving=false;
  }
  update(keys,bullets){
    let dx=0,dy=0;
    if(keys['w']||keys['ArrowUp'])    dy-=this.speed;
    if(keys['s']||keys['ArrowDown'])  dy+=this.speed;
    if(keys['a']||keys['ArrowLeft'])  dx-=this.speed;
    if(keys['d']||keys['ArrowRight']) dx+=this.speed;
    this.moving=dx!==0||dy!==0;
    this.x=Math.max(this.w/2,Math.min(canvas.width-this.w/2,this.x+dx));
    this.y=Math.max(this.h/2,Math.min(canvas.height-this.h/2,this.y+dy));
    if(this.shootCooldown>0) this.shootCooldown--;
    if(keys[' ']&&this.shootCooldown===0){
      bullets.push(new Bullet(this.x,this.y-this.h/2,0,-10,true));
      this.shootCooldown=12; sfxShoot();
    }
    if(this.invincible>0) this.invincible--;
  }
  draw(){
    if(this.invincible>0&&Math.floor(this.invincible/4)%2===0) return;
    ctx.save(); ctx.translate(this.x,this.y);

    // ── tail (fluffy curl) ──
    ctx.strokeStyle='#ffd0e8'; ctx.lineWidth=5; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(6,14); ctx.bezierCurveTo(26,20,28,4,16,-4); ctx.stroke();
    ctx.strokeStyle='#fff0f8'; ctx.lineWidth=2.5;
    ctx.beginPath(); ctx.moveTo(6,14); ctx.bezierCurveTo(26,20,28,4,16,-4); ctx.stroke();

    // ── body (big round) ──
    ctx.fillStyle='#fff4fa';
    ctx.beginPath(); ctx.ellipse(0,6,15,17,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#f4b8d4'; ctx.lineWidth=1.5; ctx.stroke();

    // tummy
    ctx.fillStyle='#ffe8f4';
    ctx.beginPath(); ctx.ellipse(0,10,8,10,0,0,Math.PI*2); ctx.fill();

    // ── ears (rounded bezier) ──
    // left ear outer
    ctx.fillStyle='#fff4fa';
    ctx.beginPath(); ctx.moveTo(-12,-18); ctx.bezierCurveTo(-18,-32,-8,-36,-4,-22); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#f4b8d4'; ctx.lineWidth=1.5; ctx.stroke();
    // right ear outer
    ctx.beginPath(); ctx.moveTo(12,-18); ctx.bezierCurveTo(18,-32,8,-36,4,-22); ctx.closePath(); ctx.fill(); ctx.stroke();
    // left ear inner
    ctx.fillStyle='#ffb0d0';
    ctx.beginPath(); ctx.moveTo(-11,-20); ctx.bezierCurveTo(-15,-30,-7,-33,-5,-23); ctx.closePath(); ctx.fill();
    // right ear inner
    ctx.beginPath(); ctx.moveTo(11,-20); ctx.bezierCurveTo(15,-30,7,-33,5,-23); ctx.closePath(); ctx.fill();

    // ── head (big circle) ──
    ctx.fillStyle='#fff4fa';
    ctx.beginPath(); ctx.arc(0,-10,14,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#f4b8d4'; ctx.lineWidth=1.5; ctx.stroke();

    // cheek blush
    ctx.fillStyle='rgba(255,160,200,0.35)';
    ctx.beginPath(); ctx.ellipse(-10,-8,6,4,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(10,-8,6,4,0,0,Math.PI*2); ctx.fill();

    // ── eyes (big sparkly) ──
    // whites
    ctx.fillStyle='#fff';
    ctx.beginPath(); ctx.ellipse(-5,-12,4.5,5,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5,-12,4.5,5,0,0,Math.PI*2); ctx.fill();
    // irises
    ctx.fillStyle='#6a3ea0';
    ctx.beginPath(); ctx.ellipse(-5,-12,3,4,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5,-12,3,4,0,0,Math.PI*2); ctx.fill();
    // pupils
    ctx.fillStyle='#1a0030';
    ctx.beginPath(); ctx.ellipse(-5,-12,1.5,2.5,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5,-12,1.5,2.5,0,0,Math.PI*2); ctx.fill();
    // sparkle
    ctx.fillStyle='#fff';
    ctx.beginPath(); ctx.arc(-3.5,-13.5,1.2,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(6.5,-13.5,1.2,0,Math.PI*2); ctx.fill();

    // ── nose ──
    ctx.fillStyle='#ff88aa';
    ctx.beginPath(); ctx.moveTo(0,-6); ctx.lineTo(-2,-4); ctx.lineTo(2,-4); ctx.closePath(); ctx.fill();
    // mouth
    ctx.strokeStyle='#dd6688'; ctx.lineWidth=1.2; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(0,-4); ctx.lineTo(0,-3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4,-3); ctx.quadraticCurveTo(-2,-1,0,-3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4,-3);  ctx.quadraticCurveTo(2,-1,0,-3);  ctx.stroke();

    // ── whiskers ──
    ctx.strokeStyle='rgba(200,180,210,0.9)'; ctx.lineWidth=0.9; ctx.lineCap='round';
    for(const s of[-1,1]){
      ctx.beginPath(); ctx.moveTo(s*2,-5); ctx.lineTo(s*16,-3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s*2,-5); ctx.lineTo(s*16,-6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s*2,-5); ctx.lineTo(s*14,-8); ctx.stroke();
    }

    // ── paws ──
    ctx.fillStyle='#fff4fa'; ctx.strokeStyle='#f4b8d4'; ctx.lineWidth=1.2;
    ctx.beginPath(); ctx.ellipse(-7,20,6,4,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(7,20,6,4,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
    // toe beans
    ctx.fillStyle='#ffb8d4';
    for(const [ox,oy] of[[-10,19],[-7,17],[-4,19],[ 4,19],[7,17],[10,19]]){
      ctx.beginPath(); ctx.arc(ox,oy,1.4,0,Math.PI*2); ctx.fill();
    }

    ctx.restore();
  }
  hits(b){ return this.invincible===0&&rectHit(this.x,this.y,this.w,this.h,b.x,b.y,b.w,b.h); }
  takeDamage(){ if(this.invincible>0) return; this.hp--; this.invincible=90; sfxHit(); if(this.hp<=0) this.dead=true; }
  snapshot(){ return {x:this.x,y:this.y,hp:this.hp,invincible:this.invincible}; }
  applySnapshot(s){ this.x=s.x; this.y=s.y; this.hp=s.hp; this.invincible=s.invincible; this.dead=false; }
}


// ── Stage definitions ────────────────────────────────────
// Each wave: { type, count, interval }
const STAGES = [
  { name:'STAGE 1', waves:[{type:'NormalEnemy',count:10,interval:120}] },
  { name:'STAGE 2', waves:[{type:'NormalEnemy',count:8,interval:90},{type:'SniperEnemy',count:4,interval:150}] },
  { name:'STAGE 3', waves:[{type:'SniperEnemy',count:6,interval:110},{type:'ChaserEnemy',count:5,interval:130}] },
  { name:'STAGE 4', waves:[{type:'ChaserEnemy',count:6,interval:100},{type:'LaserEnemy',count:4,interval:180}] },
  { name:'BOSS',    waves:[] }, // boss handled separately
];

// ── Constants ─────────────────────────────────────────────
const HISTORY_FRAMES=180, REWIND_MAX=3;
const COMBO_MULT=[1,2,4,8];
const COMBO_TIMEOUT=180;

// ── Game ─────────────────────────────────────────────────
class Game {
  constructor(){
    this.keys={}; this.prevKeys={};
    this.scene='title';
    this.highScore=parseInt(localStorage.getItem('tss_hi')||'0');
    this.titleCursor=0;
    this.stars=new Stars();
    window.addEventListener('keydown',e=>{ if(!this.keys[e.key]) this.onKeyDown(e.key); this.keys[e.key]=true; });
    window.addEventListener('keyup',  e=>{ this.keys[e.key]=false; });
    requestAnimationFrame(()=>this.loop());
  }

  onKeyDown(key){
    audioCtx.resume();
    if(this.scene==='title'){
      if(key==='ArrowUp'||key==='w')   this.titleCursor=(this.titleCursor+1)%2;
      if(key==='ArrowDown'||key==='s') this.titleCursor=(this.titleCursor+1)%2;
      if(key==='Enter'||key===' '){
        if(this.titleCursor===0) this.startGame();
        else soundEnabled=!soundEnabled;
      }
    }
    if(this.scene==='playing'){
      if(key==='p'||key==='P') this.paused=!this.paused;
      if(key==='z'||key==='Z') this.doRewind();
    }
    if(this.scene==='gameover'||this.scene==='clear'){
      if(key==='r'||key==='R') this.scene='title';
    }
  }

  startGame(){
    this.player=new Player();
    this.enemies=[]; this.bullets=[]; this.particles=[]; this.lasers=[];
    this.boss=null; this.bossActive=false;
    this.score=0; this.paused=false;
    this.stageIdx=0;
    this.waveState=this.buildWaveState(0);
    this.history=[]; this.rewindLeft=REWIND_MAX; this.rewindFlash=0; this.rewindLabel=0;
    this.combo=0; this.comboTimer=0; this.comboFlash=0;
    this.announce=''; this.announceTimer=0;
    this.showAnnounce(STAGES[0].name, 120);
    this.scene='playing';
  }

  buildWaveState(si){
    const waves=STAGES[si].waves.map(w=>({...w,spawned:0,t:0}));
    return {waves,done:false};
  }

  showAnnounce(text,dur=90){ this.announce=text; this.announceTimer=dur; }

  doRewind(){
    if(this.rewindLeft<=0||this.history.length===0) return;
    this.rewindLeft--;
    const snap=this.history[0]; this.history=[];
    this.player.applySnapshot(snap.player);
    this.enemies=snap.enemies.map(s=>ENEMY_CLASSES[s.type].fromSnapshot(s));
    this.bullets=snap.bullets.map(s=>Bullet.fromSnapshot(s));
    this.score=snap.score;
    this.combo=snap.combo||0; this.comboTimer=snap.comboTimer||0;
    this.rewindFlash=20; this.rewindLabel=60;
    sfxRewind();
  }

  saveHistory(){
    this.history.push({
      player:this.player.snapshot(),
      enemies:this.enemies.map(e=>e.snapshot()),
      bullets:this.bullets.map(b=>b.snapshot()),
      score:this.score, combo:this.combo, comboTimer:this.comboTimer,
    });
    if(this.history.length>HISTORY_FRAMES) this.history.shift();
  }

  addParticles(arr){ this.particles.push(...arr); }

  updateWaves(){
    if(this.stageIdx>=4){ // boss stage
      if(!this.bossActive&&!this.boss){ this.boss=new Boss(); this.bossActive=true; sfxBoss(); this.showAnnounce('BOSS!',150); }
      return;
    }
    const ws=this.waveState;
    if(ws.done) return;
    let allDone=true;
    for(const w of ws.waves){
      if(w.spawned<w.count){ allDone=false; w.t++; if(w.t>=w.interval){ w.t=0; w.spawned++; const x=rand(40,canvas.width-40); this.enemies.push(new ENEMY_CLASSES[w.type](x,-30)); } }
    }
    if(allDone&&this.enemies.length===0){
      ws.done=true;
      this.stageIdx++;
      if(this.stageIdx>=STAGES.length){ this.endGame(true); return; }
      this.waveState=this.buildWaveState(this.stageIdx);
      this.showAnnounce(STAGES[this.stageIdx].name, 120);
    }
  }

  endGame(clear){
    if(this.score>this.highScore){ this.highScore=this.score; localStorage.setItem('tss_hi',this.highScore); }
    this.scene=clear?'clear':'gameover';
  }

  update(){
    if(this.scene==='title'){ this.stars.update(); return; }
    if(this.scene==='gameover'||this.scene==='clear') return;
    if(this.paused) return;

    if(this.rewindFlash>0) this.rewindFlash--;
    if(this.rewindLabel>0) this.rewindLabel--;
    if(this.announceTimer>0) this.announceTimer--;
    if(this.comboFlash>0) this.comboFlash--;

    this.saveHistory();
    this.player.update(this.keys,this.bullets);
    const frozen=!this.player.moving;

    if(!frozen){
      this.stars.update();
      this.updateWaves();
      // update enemies
      for(const e of this.enemies) e.update(this.bullets,this.player);
      // homing bullet steering
      for(const b of this.bullets){
        if(b.homing&&b.target){
          const dx=b.target.x-b.x, dy=b.target.y-b.y, len=Math.hypot(dx,dy)||1;
          b.vx+=(dx/len*3-b.vx)*0.04;
          b.vy+=(dy/len*3-b.vy)*0.04;
        }
      }
      for(const b of this.bullets) if(!b.isPlayer) b.update();
      // boss
      if(this.boss) this.boss.update(this.bullets,this.player);
    }
    if(!frozen){ for(const b of this.bullets) if(b.isPlayer) b.update(); }

    // particles always update
    for(const p of this.particles) p.update();
    this.particles=this.particles.filter(p=>!p.dead);

    // combo timer
    if(this.comboTimer>0){ this.comboTimer--; if(this.comboTimer===0) this.combo=0; }

    // collisions: player bullets vs enemies
    for(const b of this.bullets){
      if(!b.isPlayer) continue;
      for(const e of this.enemies){
        if(!e.dead&&e.hits(b)){
          e.takeDamage(); b.dead=true;
          this.addParticles(spawnExplosion(e.x,e.y,'#f84'));
          if(e.dead){
            this.comboTimer=COMBO_TIMEOUT;
            this.combo=Math.min(this.combo+1,3);
            const mult=COMBO_MULT[this.combo];
            this.score+=e.score*mult;
            this.comboFlash=30;
            sfxExplode(); if(mult>1) sfxCombo();
          }
        }
      }
      // vs boss
      if(this.boss&&!this.boss.dead&&this.boss.hits(b)){
        this.boss.takeDamage(); b.dead=true;
        this.addParticles(spawnExplosion(b.x,b.y,'#f44',6));
        if(this.boss.dead){
          this.addParticles(spawnExplosion(this.boss.x,this.boss.y,'#ff0',40));
          this.score+=this.boss.score; sfxExplode();
          this.boss=null; this.bossActive=false;
          this.endGame(true);
        }
      }
    }

    // collisions: enemy bullets vs player
    for(const b of this.bullets){
      if(b.isPlayer) continue;
      if(this.player.hits(b)){
        b.dead=true; this.player.takeDamage();
        this.addParticles(spawnExplosion(this.player.x,this.player.y,'#4af',10));
        this.combo=0; this.comboTimer=0;
      }
    }

    // laser vs player
    for(const e of this.enemies){
      if(e.lasers) for(const l of e.lasers) if(l.hitsPlayer(this.player)){ this.player.takeDamage(); }
    }
    if(this.boss&&this.boss.lasers) for(const l of this.boss.lasers) if(l.hitsPlayer(this.player)) this.player.takeDamage();

    this.bullets=this.bullets.filter(b=>!b.dead);
    this.enemies=this.enemies.filter(e=>!e.dead);

    if(this.player.dead) this.endGame(false);
  }

  // ── Draw helpers ──────────────────────────────────────
  drawHUD(){
    const frozen=!this.player.moving;
    if(frozen){ ctx.fillStyle='rgba(80,0,160,0.22)'; ctx.fillRect(0,0,canvas.width,canvas.height); }
    if(this.rewindFlash>0){ ctx.fillStyle=`rgba(255,255,255,${this.rewindFlash/20*0.7})`; ctx.fillRect(0,0,canvas.width,canvas.height); }
    // UI panel backdrop
    ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.roundRect(6,6,180,64,8); ctx.fill();
    ctx.font='bold 14px sans-serif'; ctx.fillStyle='#ffb7d5'; ctx.textAlign='left';
    ctx.fillText(`🐱 SCORE  ${this.score}`,12,24);
    ctx.fillText(`HP  ${'🩷'.repeat(this.player.hp)}${'🤍'.repeat(3-this.player.hp)}`,12,44);
    ctx.fillText(`⏪  ${'◆'.repeat(this.rewindLeft)}${'◇'.repeat(REWIND_MAX-this.rewindLeft)}`,12,64);
    // combo
    if(this.combo>0){
      const mult=COMBO_MULT[this.combo];
      ctx.font=`bold ${14+this.comboFlash/2}px sans-serif`;
      ctx.fillStyle=this.comboFlash>0?'#ffe066':'#ffaa44';
      ctx.textAlign='right';
      ctx.fillText(`COMBO ×${mult}`,canvas.width-12,44);
    }
    // title header
    ctx.font='bold 15px sans-serif'; ctx.fillStyle='#ffe0f8'; ctx.textAlign='center';
    ctx.fillText('🐾 TIME SHIFT SHOOTER 🐾',canvas.width/2,20);
    // stage
    ctx.font='bold 12px sans-serif'; ctx.fillStyle='#cc99ff'; ctx.textAlign='right';
    ctx.fillText(STAGES[Math.min(this.stageIdx,STAGES.length-1)].name,canvas.width-12,22);
    // frozen label
    if(frozen){
      ctx.font='bold 22px sans-serif'; ctx.fillStyle='#c0a0ff'; ctx.textAlign='center';
      ctx.fillText('❄️  TIME FROZEN  ❄️',canvas.width/2,canvas.height/2-10);
    }
    // announce
    if(this.announceTimer>0){
      const a=Math.min(1,this.announceTimer/20);
      ctx.font='bold 36px sans-serif'; ctx.fillStyle=`rgba(255,230,80,${a})`; ctx.textAlign='center';
      ctx.fillText(this.announce,canvas.width/2,canvas.height/2-60);
    }
    // rewind label
    if(this.rewindLabel>0){ ctx.font='bold 32px sans-serif'; ctx.fillStyle=`rgba(255,200,255,${Math.min(1,this.rewindLabel/20)})`; ctx.textAlign='center'; ctx.fillText('⏪ REWIND!',canvas.width/2,canvas.height/2+40); }
    // pause
    if(this.paused){
      ctx.fillStyle='rgba(20,0,40,0.65)'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.font='bold 40px sans-serif'; ctx.fillStyle='#ffb7d5'; ctx.textAlign='center'; ctx.fillText('⏸ PAUSE',canvas.width/2,canvas.height/2);
      ctx.font='16px sans-serif'; ctx.fillStyle='#cc99cc'; ctx.fillText('P to Resume',canvas.width/2,canvas.height/2+44);
    }
  }

  drawGame(){
    // pastel purple sky
    const grad=ctx.createLinearGradient(0,0,0,canvas.height);
    grad.addColorStop(0,'#2a1040'); grad.addColorStop(0.5,'#6a2080'); grad.addColorStop(1,'#c05090');
    ctx.fillStyle=grad; ctx.fillRect(0,0,canvas.width,canvas.height);
    this.stars.draw();
    if(this.boss) this.boss.draw();
    for(const e of this.enemies) e.draw();
    for(const b of this.bullets) b.draw();
    for(const p of this.particles) p.draw();
    this.player.draw();
    this.drawHUD();
  }

  drawTitle(){
    const grad=ctx.createLinearGradient(0,0,0,canvas.height);
    grad.addColorStop(0,'#1a0830'); grad.addColorStop(1,'#a03070');
    ctx.fillStyle=grad; ctx.fillRect(0,0,canvas.width,canvas.height);
    this.stars.draw();
    // decorative paw prints
    for(const [px,py] of[[60,80],[400,120],[80,400],[420,450]]){
      ctx.fillStyle='rgba(255,183,213,0.25)';
      ctx.beginPath(); ctx.arc(px,py,10,0,Math.PI*2); ctx.fill();
      for(const [ox,oy] of[[-8,-12],[0,-14],[8,-12],[-5,-8],[5,-8]]){ ctx.beginPath(); ctx.arc(px+ox,py+oy,4,0,Math.PI*2); ctx.fill(); }
    }
    ctx.textAlign='center';
    // title shadow
    ctx.font='bold 32px sans-serif'; ctx.fillStyle='rgba(255,100,180,0.4)';
    ctx.fillText('🐾 TIME SHIFT SHOOTER 🐾',canvas.width/2+2,152);
    ctx.fillStyle='#fff'; ctx.fillText('🐾 TIME SHIFT SHOOTER 🐾',canvas.width/2,150);
    ctx.font='13px sans-serif'; ctx.fillStyle='#f9c0d8';
    ctx.fillText('動かなければ世界は止まる。動けば危険が近づく。',canvas.width/2,182);
    // high score badge
    ctx.fillStyle='rgba(255,220,0,0.15)'; ctx.beginPath(); ctx.roundRect(canvas.width/2-90,212,180,30,8); ctx.fill();
    ctx.font='bold 16px sans-serif'; ctx.fillStyle='#ffe066';
    ctx.fillText(`⭐ HIGH SCORE  ${this.highScore}`,canvas.width/2,232);
    // menu items
    const items=[`▶  START GAME`,`🔊  SOUND  ${soundEnabled?'ON ✔':'OFF'}`];
    items.forEach((lb,i)=>{
      const sel=this.titleCursor===i;
      if(sel){ ctx.fillStyle='rgba(255,160,210,0.2)'; ctx.beginPath(); ctx.roundRect(canvas.width/2-100,286+i*46,200,32,10); ctx.fill(); }
      ctx.font='bold 18px sans-serif'; ctx.fillStyle=sel?'#ff88cc':'#aa6688';
      ctx.fillText(lb,canvas.width/2,308+i*46);
    });
    ctx.font='bold 13px sans-serif'; ctx.fillStyle='#cc88ff';
    ctx.fillText('── CONTROLS ──',canvas.width/2,406);
    const ctrl=['WASD/↑↓←→  Move  (time flows while moving)','Space  Shoot  (bullets stop when you stop)','Z  Rewind (×3)   P  Pause','R  Back to Title'];
    ctx.font='12px sans-serif'; ctx.fillStyle='#cc99cc';
    ctrl.forEach((l,i)=>ctx.fillText(l,canvas.width/2,424+i*17));
    ctx.font='12px sans-serif'; ctx.fillStyle='#886688';
    ctx.fillText('↑↓ Select   Enter / Space Confirm',canvas.width/2,canvas.height-14);
  }

  drawGameOver(){
    const grad=ctx.createLinearGradient(0,0,0,canvas.height);
    grad.addColorStop(0,'#1a0830'); grad.addColorStop(1,'#a03070');
    ctx.fillStyle=grad; ctx.fillRect(0,0,canvas.width,canvas.height);
    this.stars.draw();
    ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.textAlign='center';
    ctx.font='bold 44px sans-serif'; ctx.fillStyle='#ff6699'; ctx.fillText('😿 GAME OVER',canvas.width/2,canvas.height/2-50);
    ctx.font='bold 20px sans-serif'; ctx.fillStyle='#fff'; ctx.fillText(`SCORE  ${this.score}`,canvas.width/2,canvas.height/2+5);
    ctx.font='bold 16px sans-serif'; ctx.fillStyle='#ffe066'; ctx.fillText(`⭐ HIGH SCORE  ${this.highScore}`,canvas.width/2,canvas.height/2+32);
    ctx.font='15px sans-serif'; ctx.fillStyle='#cc99cc'; ctx.fillText('Press R to Title',canvas.width/2,canvas.height/2+70);
  }

  drawClear(){
    const grad=ctx.createLinearGradient(0,0,0,canvas.height);
    grad.addColorStop(0,'#1a0830'); grad.addColorStop(1,'#a03070');
    ctx.fillStyle=grad; ctx.fillRect(0,0,canvas.width,canvas.height);
    this.stars.update(); this.stars.draw();
    ctx.textAlign='center';
    ctx.font='bold 40px sans-serif'; ctx.fillStyle='#ffee44'; ctx.fillText('🎉 GAME CLEAR! 🎉',canvas.width/2,canvas.height/2-60);
    ctx.font='bold 20px sans-serif'; ctx.fillStyle='#fff'; ctx.fillText(`SCORE  ${this.score}`,canvas.width/2,canvas.height/2-10);
    ctx.font='bold 16px sans-serif'; ctx.fillStyle='#ffe066'; ctx.fillText(`⭐ HIGH SCORE  ${this.highScore}`,canvas.width/2,canvas.height/2+20);
    ctx.font='15px sans-serif'; ctx.fillStyle='#cc99cc'; ctx.fillText('Press R to Title',canvas.width/2,canvas.height/2+60);
  }

  loop(){
    this.update();
    if(this.scene==='title')    this.drawTitle();
    else if(this.scene==='playing')  this.drawGame();
    else if(this.scene==='gameover') this.drawGameOver();
    else if(this.scene==='clear')    this.drawClear();
    requestAnimationFrame(()=>this.loop());
  }
}

new Game();
