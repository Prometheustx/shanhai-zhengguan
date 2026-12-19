"use strict";
const assert=require('node:assert/strict');
const R=require('./rules'),{Game,routes,at}=require('./engine');
const {W,slots,paths,upper,lower}=R.board;
assert.deepEqual(Object.keys(R.heroes),['jingwei','houyi','nuwa','kuafu','shennong','dayu','lei','changxi']);
assert.equal(R.relics.qin.name,'伏羲琴');
const roster=new Game();
assert.equal(roster.state.players[0].hero,'jingwei');
for(const hero of Object.keys(R.heroes)) assert.ok(roster.command(0,{kind:'hero',hero}).ok);
for(const hero of ['fuxi','xuannv']) assert.ok(!roster.command(0,{kind:'hero',hero}).ok);
for (const route of routes.flat()) assert.equal(route.total,routes[0][0].total);
const northJunction=upper.findIndex((p,i)=>i>2 && p[0]===W/2);
assert.ok(northJunction>2 && northJunction<upper.length-2);
assert.ok(upper.slice(2,northJunction).every(([x])=>x<W/2));
assert.ok(upper.slice(northJunction,-1).every(([x])=>x>=W/2));
for (const path of paths.flat()) {
  assert.deepEqual(path[0],upper[0]);
  assert.deepEqual(path.slice(upper.length-1,upper.length+1),lower.slice(0,2));
  for(const p of slots) for(let i=1;i<path.length;i++){
    const [x,y]=path[i-1],[ex,ey]=path[i], dx=ex-x,dy=ey-y;
    const u=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy)));
    assert.ok(Math.hypot(p.x-x-dx*u,p.y-y-dy*u)>38);
  }
}
for (const p of slots) {
  assert.deepEqual([slots[p.id^1].x,slots[p.id^1].y],[W-p.x,p.y]);
  assert.ok(p.y-22>R.board.demonBoundary,`${p.label}压到魔界边界`);
}
assert.equal(R.waves.length,12);
assert.deepEqual(Object.values(R.enemies).map(enemy=>enemy.reward),[1,2,3,6,10,7,9]);
assert.equal(R.waveGold,9);
let previousHealthScale=0;
for(let i=0;i<R.waves.length;i++){
  const wave=R.waves[i];
  const g=new Game();g.state.wave=i;g.start();
  for(const enemy of g.queue) {
    g.spawn(enemy);
    const {maxHp}=g.state.enemies.at(-1);
    assert.equal(maxHp,Math.round(Math.round(R.enemies[enemy.type].hp*wave.hp)*wave.healthScale));
  }
  assert.ok(i===0 ? wave.healthScale===2 : wave.healthScale>previousHealthScale);
  previousHealthScale=wave.healthScale;
  assert.equal(g.queue.filter(e=>e.type==='taotie').length,i===R.waves.length-1?2:0);
  for(const type of Object.keys(R.enemies)){
    const tally=[0,0,0,0];
    for(const k of g.queue) if(k.type===type) tally[k.branch*2+k.gate]++;
    if(R.enemies[type].boss && tally.some(Boolean)) {
      assert.deepEqual(tally,[1,0,0,1]);
    } else assert.ok(tally.every(n=>n===tally[0]));
  }
}
const enter=g=>{for(const side of [0,1]) assert.ok(g.command(side,{kind:'confirmHero'}).ok);};
const place=(g,side,to,type='bow')=>{
  const p=g.state.players[side];
  p.shop[0]=type;
  return g.command(side,{kind:'place',to,card:0,revision:p.shopRevision});
};
const merge=(g,side,from,to)=>g.command(side,{kind:'merge',from,to});
const g=new Game();
const shared=new Game();
enter(g);enter(shared);
assert.ok(place(shared,0,1).ok);
assert.equal(shared.state.towers[1].owner,0);
assert.ok(place(shared,1,0).ok);
assert.equal(shared.state.towers[0].owner,1);
assert.ok(!place(shared,1,1,'hammer').ok);
shared.state.wave=2;
assert.ok(shared.command(0,{kind:'spirit',spirit:'qilin',to:1}).ok);
assert.ok(!g.command(0,{kind:'place',to:0,card:5,revision:0}).ok);
for(const i of [0,2,1,3]) assert.ok(place(g,i%2,i).ok);
assert.ok(!merge(g,0,1,0).ok);
assert.ok(!merge(g,0,0,10).ok);
assert.ok(merge(g,0,2,0).ok);
assert.ok(!merge(g,0,0,1).ok);
assert.ok(merge(g,1,3,1).ok);
assert.deepEqual(merge(g,0,0,1),{ok:true,stolen:true});
assert.equal(g.state.towers[0],null);
assert.equal(g.state.towers[1].owner,0);
assert.equal(g.state.towers[1].level,3);
assert.equal(g.state.players[0].steals,1);
assert.ok(!g.command(0,{kind:'relic',relic:'cauldron',to:1}).ok);
g.state.wave=2;
g.state.players[0].gold=R.relicCost;
assert.ok(g.command(0,{kind:'relic',relic:'cauldron',to:1}).ok);
const before=g.state.players.map(p=>p.gold);
g.start();
g.spawn({type:'ghost',branch:1,gate:1});
const e=g.state.enemies[0];
e.distance=65;Object.assign(e,at(e.branch,e.gate,e.distance));e.hp=1;
g.tick(1/60);
assert.equal(g.state.enemies.length,0);
assert.deepEqual(g.state.players.map(p=>p.gold),[before[0]+R.enemies.ghost.reward+R.relics.cauldron.bonus,before[1]]);
assert.deepEqual(g.state.players.map(p=>p.kills),[1,0]);

const relic=new Game();enter(relic);relic.state.wave=2;
relic.state.players[1].gold=R.relicCost;
assert.ok(place(relic,0,0).ok && place(relic,1,1).ok);
assert.ok(relic.command(1,{kind:'relic',relic:'mirror',to:1}).ok);
assert.ok(merge(relic,0,0,1).stolen);
assert.deepEqual(relic.state.players[1].relic,{kind:'mirror',slot:null});

const pass=new Game();
assert.ok(pass.command(1,{kind:'hero',hero:'nuwa'}).ok);
enter(pass);
for(const side of [0,1]) assert.ok(pass.command(side,{kind:'ready'}).ok);
assert.equal(pass.state.phase,'battle');
assert.ok(!pass.command(1,{kind:'hero',hero:'houyi'}).ok);
const init=pass.state.players.map(p=>p.hp);
for(let i=0;i<5 && pass.state.phase==='battle';i++) pass.tick(1/60);
pass.spawn({type:'demon',branch:0,gate:1});
pass.state.enemies.at(-1).distance=routes[0][1].total-.1;
pass.tick(1/60);
assert.deepEqual(pass.state.players.map(p=>p.hp),[init[0],init[1]-2]);
assert.ok(pass.command(1,{kind:'skill'}).ok);
assert.equal(pass.state.players[1].hp,R.hp);
assert.ok(!pass.command(1,{kind:'skill'}).ok);
assert.ok(pass.command(0,{kind:'skill',x:520,y:200}).ok);
assert.ok(!pass.command(0,{kind:'skill',x:520,y:200}).ok);
for(let i=0;i<4800 && pass.state.phase==='battle';i++) pass.tick(1/60);
assert.equal(pass.state.phase,'prepare');
assert.deepEqual(pass.state.players.map(p=>p.hp),[R.hp-4,R.hp-4]);
assert.deepEqual(pass.state.players.map(p=>p.gold),[R.gold+R.waveGold,R.gold+R.waveGold]);

function mirroredMatch(openingSide){
  const g=new Game(openingSide), layout=[0,5,3,8,4,2,6,10,9,7,11,1];
  const units=['bow','spear','bell','bow','hammer','seal'];
  enter(g);
  for(let wave=0;wave<R.waves.length;wave++){
    for (const side of [0,1]){
      for (const [i,n] of layout.entries()){
        const slot=n*2+side;
        if (!g.state.towers[slot] && !place(g,side,slot,units[i%units.length]).ok) break;
      }
      if(wave>=2) {
        for(const n of layout) {
          const slot=n*2+side,t=g.state.towers[slot];
          if(t?.level===1) assert.ok(place(g,side,slot,t.type).ok);
        }
      }
      if(wave===4) {
        for(let i=0;i<units.length;i++){
          const from=layout[i+units.length]*2+side,to=layout[i]*2+side;
          const {type}=g.state.towers[from];
          assert.ok(merge(g,side,from,to).ok);
          assert.ok(place(g,side,from,type).ok);
        }
      }
      if(wave===2) {
        assert.ok(g.command(side,{kind:'spirit',spirit:'xuanwu'}).ok);
        assert.ok(g.command(side,{kind:'relic',relic:'seal',to:side}).ok);
      }
      if(wave===0) assert.ok(g.command(side,{kind:'ready'}).ok);
    }
    if(wave>0) for(let i=0;i<Math.ceil(R.waveBreak*60)+1 && g.state.phase==='prepare';i++) g.tick(1/60);
    for(let t=0;t<7000 && g.state.phase==='battle';t++) g.tick(1/60);
    assert.equal(g.state.phase,wave===R.waves.length-1?'over':'prepare',R.waves[wave].name);
  }
  assert.equal(g.state.result.reason,'cleared');
  return g.state.players.map(p=>[p.hp,p.kills,p.bounty]);
}
assert.deepEqual(mirroredMatch(0).map(p=>p[0]),mirroredMatch(1).reverse().map(p=>p[0]));
const shop=new Game();
assert.deepEqual(shop.state.players[0].shop,shop.state.players[1].shop);
assert.equal(shop.state.players[0].shop.length,4);
assert.ok(!shop.command(0,{kind:'place',card:0,to:0,revision:0}).ok);
enter(shop);
assert.ok(!shop.command(0,{kind:'hero',hero:'nuwa'}).ok);
const p=shop.state.players[0],initial=p.gold,type=p.shop[0];
assert.deepEqual(shop.command(0,{kind:'place',card:0,to:0,revision:0}),{ok:true,type});
assert.equal(p.gold,initial);
assert.equal(p.shop[0],null);
assert.ok(!shop.command(0,{kind:'place',card:0,to:2,revision:0}).ok);
assert.ok(shop.command(0,{kind:'refreshShop'}).ok);
assert.equal(p.gold,initial-R.shop.refreshBase);
assert.equal(p.refreshCount,1);
assert.ok(!shop.command(0,{kind:'place',card:0,to:2,revision:0}).ok);
assert.ok(shop.command(0,{kind:'refreshShop'}).ok);
assert.equal(p.gold,initial-R.shop.refreshBase*2-R.shop.refreshStep);
p.gold=0;
const snapshot=JSON.stringify(p.shop);
assert.ok(!shop.command(0,{kind:'refreshShop'}).ok);
assert.equal(JSON.stringify(p.shop),snapshot);
const npc=new Game(0,{npc:true});
assert.equal(npc.state.players[1].heroConfirmed,true);
assert.ok(!npc.command(1,{kind:'hero',hero:'nuwa'}).ok);
assert.ok(npc.command(0,{kind:'confirmHero'}).ok);
for(let i=0;i<1200;i++) npc.tick(1/60);
assert.equal(npc.state.phase,'battle');
assert.ok(npc.state.towers.some(t=>t?.owner===1));
assert.ok(npc.state.towers.every((t,i)=>t?.owner!==1 || slots[i].side===1));
for(const openingSide of [0,1]) {
  const idle=new Game(openingSide,{npc:true}), s=idle.state, rival=s.players[1];
  // An uninterrupted supply of the longest-range attacker stresses the shared path coverage.
  idle.rollShop=()=>Array(R.shop.size).fill('bow');
  for(const p of s.players) p.shop=idle.rollShop();
  assert.ok(idle.command(0,{kind:'confirmHero'}).ok);
  for(let i=0;i<60*360 && s.phase!=='over';i++) {
    const {phase}=s, refreshes=rival.refreshCount;
    idle.tick(1/60);
    if(phase==='battle') assert.equal(rival.refreshCount,refreshes);
    assert.ok(rival.refreshCount<=s.wave+1);
  }
  assert.equal(s.result?.reason,'broken');
  assert.ok(s.wave<=5,'NPC 独自通过的波数最多为四波');
  assert.equal(s.players[0].kills,0);
}
const npcTactics=new Game(0,{npc:true});
assert.ok(npcTactics.command(0,{kind:'confirmHero'}).ok);
assert.ok(place(npcTactics,0,22,'hammer').ok);
npcTactics.state.players[1].shop=['cauldron','hammer',null,null];
assert.ok(!npcTactics.command(1,{kind:'place',card:1,revision:0,to:22},true).ok);
npcTactics.playNpc();
assert.equal(npcTactics.state.towers[22].owner,0);
const rightHammer=npcTactics.state.towers.findIndex(t=>t?.owner===1);
assert.ok(rightHammer>=0 && slots[rightHammer].side===1);
assert.equal(npcTactics.state.towers[rightHammer].type,'hammer');
assert.ok(!npcTactics.command(1,{kind:'merge',from:rightHammer,to:22},true).ok);
const spare=slots.find(p=>p.side===1 && !npcTactics.state.towers[p.id]);
assert.ok(place(npcTactics,0,spare.id,'bell').ok);
const shopMerge=new Game(0);enter(shopMerge);
shopMerge.state.players[0].shop=['bow','bow','hammer','spear'];
assert.ok(shopMerge.command(0,{kind:'place',card:0,to:0,revision:0}).ok);
const result=shopMerge.command(0,{kind:'place',card:1,to:0,revision:0});
assert.ok(result.ok && result.merged);
assert.equal(shopMerge.state.towers[0].level,2);
assert.equal(shopMerge.state.players[0].shop[1],null);
const shopSteal=new Game(0);enter(shopSteal);
shopSteal.state.players[1].shop[0]='bow';
assert.ok(shopSteal.command(1,{kind:'place',card:0,to:3,revision:0}).ok);
shopSteal.state.players[0].shop[0]='bow';
assert.ok(shopSteal.command(0,{kind:'place',card:0,to:3,revision:0}).stolen);
assert.equal(shopSteal.state.towers[3].owner,0);
assert.equal(shopSteal.state.towers[3].level,2);
const nextWave=new Game(0);enter(nextWave);
nextWave.state.wave=1;
nextWave.state.phase='prepare';
nextWave.state.preparationLeft=R.waveBreak;
assert.ok(!nextWave.command(0,{kind:'ready'}).ok);
for(let i=0;i<Math.ceil(R.waveBreak*60)+1;i++) nextWave.tick(1/60);
assert.equal(nextWave.state.wave,2);
assert.equal(nextWave.state.phase,'battle');
const controls=new Game(0,{npc:true});
assert.ok(controls.command(0,{kind:'confirmHero'}).ok);
const remaining=controls.state.preparationLeft;
assert.ok(controls.command(0,{kind:'pause'}).ok);
for(let i=0;i<120;i++) controls.tick(1/60);
assert.equal(controls.state.preparationLeft,remaining);
assert.ok(!controls.command(0,{kind:'ready'}).ok);
assert.ok(controls.command(0,{kind:'speed',value:2}).ok);
assert.ok(controls.command(0,{kind:'pause'}).ok);
for(let i=0;i<60;i++) controls.tick(1/60);
assert.ok(Math.abs(controls.state.preparationLeft-(remaining-2))<.001);
assert.ok(!controls.command(0,{kind:'speed',value:8}).ok);

const tick=(game,frames)=>{for(let i=0;i<frames;i++) game.tick(1/60);};
const fight=(type,slot=0)=>{
  const game=new Game(0);
  enter(game);
  assert.ok(place(game,0,slot,type).ok);
  game.start();
  game.queue=[];
  return game;
};
function addEnemy(game,distance,type='ghost',gate=0) {
  game.spawn({type,branch:0,gate});
  const enemy=game.state.enemies.at(-1);
  enemy.distance=distance;
  Object.assign(enemy,at(enemy.branch,gate,distance));
  return enemy;
}
const bell=fight('bell'), echo=addEnemy(bell,80), behind=addEnemy(bell,67);
tick(bell,1);
assert.equal(echo.hp,echo.maxHp-R.towers.bell.damage);
assert.equal(behind.hp,behind.maxHp);
assert.equal(bell.state.towers[0].cd,R.towers.bell.interval);
assert.equal(bell.state.effects.find(f=>f.kind==='attack').type,'bell');
tick(bell,25);
assert.equal(echo.hp,echo.maxHp-R.towers.bell.damage);

const bow=fight('bow'), short=addEnemy(bow,80), far=addEnemy(bow,218,'ghost',1);
const farDistance=Math.hypot(far.x-slots[0].x,far.y-slots[0].y);
assert.ok(farDistance>R.towers.bell.range && farDistance<=R.towers.bow.range);
tick(bow,1);
assert.equal(short.hp,short.maxHp);
assert.equal(far.hp,far.maxHp-R.towers.bow.damage);

const thunder=fight('seal'), stunned=addEnemy(thunder,92,'taotie'), near=addEnemy(thunder,72), out=addEnemy(thunder,17);
const flightFrames=Math.round(R.towers.seal.travel*60);
tick(thunder,flightFrames);
assert.equal(stunned.hp,stunned.maxHp);
assert.equal(near.hp,near.maxHp);
assert.equal(thunder.state.effects.find(f=>f.kind==='attack').target,stunned.id);
assert.ok(!thunder.state.effects.some(f=>f.kind==='sealStrike'));
const stopped=[stunned.distance,near.distance];
tick(thunder,1);
const strike=thunder.state.effects.find(f=>f.kind==='sealStrike');
assert.ok(strike);
assert.deepEqual([strike.x,strike.y],[stunned.x,stunned.y]);
assert.deepEqual(strike.spread,[[near.x,near.y]]);
assert.equal(near.hp,near.maxHp-R.towers.seal.damage);
assert.ok(stunned.hp<stunned.maxHp);
assert.equal(out.hp,out.maxHp);
tick(thunder,40);
assert.deepEqual([stunned.distance,near.distance],stopped);
tick(thunder,16);
assert.ok(stunned.distance>stopped[0] && near.distance>stopped[1]);

const sealAtGate=fight('seal',22), end=routes[0][0].total;
const passed=addEnemy(sealAtGate,end-2), follower=addEnemy(sealAtGate,end-46);
passed.hp=1;
tick(sealAtGate,flightFrames+1);
assert.equal(sealAtGate.state.players[0].hp,R.hp-1);
assert.equal(sealAtGate.state.players[0].bounty,0);
assert.equal(follower.hp,follower.maxHp-R.towers.seal.damage);

const spear=fight('spear'), burning=addEnemy(spear,75,'ghost',1);
burning.hp=R.towers.spear.damage+R.towers.spear.burn.damage*2-1;
tick(spear,1);
assert.ok(burning.burns[0] && burning.hp>0);
tick(spear,27);
assert.equal(burning.hp,R.towers.spear.burn.damage-1);
tick(spear,27);
assert.ok(burning.hp<=0);
assert.equal(spear.state.players[0].bounty,R.enemies.ghost.reward);
assert.equal(spear.state.players[1].bounty,0);

const hammer=fight('hammer'), heavy=addEnemy(hammer,83), nearby=addEnemy(hammer,69);
tick(hammer,1);
assert.equal(heavy.hp,heavy.maxHp-R.towers.hammer.damage);
assert.ok(Math.abs((nearby.maxHp-nearby.hp)-R.towers.hammer.damage*R.towers.hammer.splashRatio)<1e-7);

const urn=new Game(0);
enter(urn);
assert.ok(place(urn,0,0,'cauldron').ok && place(urn,0,0,'cauldron').merged);
tick(urn,420);
assert.equal(urn.state.players[0].gold,R.gold);
urn.start();
tick(urn,419);
assert.equal(urn.state.players[0].gold,R.gold);
tick(urn,1);
assert.equal(urn.state.players[0].gold,R.gold+R.levels[2].qi);
assert.equal(urn.state.players[0].bounty,0);
assert.ok(urn.state.effects.some(f=>f.kind==='harvest' && f.side===0));
assert.ok(urn.state.enemies.every(e=>e.hp===e.maxHp));
console.log('通过：十二波与灵气、NPC 单独守关上限、四路对称、灵器机制、合成、胜负及联机控制');

// 七阶段回归。把玩家操作通过正式命令入口送入同一套 60 Hz 战斗。
{
  const g=new Game(1,{seed:45}),s=g.state,[p,q]=s.players;enter(g);
  const card=p.shop[0];
  assert.ok(g.command(0,{kind:'lock',revision:0,card:0}).ok);
  assert.ok(g.command(0,{kind:'refreshShop'}).ok);
  assert.equal(p.shop[0],card);
  assert.ok(!g.command(0,{kind:'place',to:0,card:0,revision:0}).ok);
  assert.ok(place(g,0,0).ok);
  assert.equal(p.locked,null);
  assert.ok(g.command(0,{kind:'ward',to:0}).ok);
  assert.equal(p.gold,R.gold-8-R.guardCost);
  assert.ok(!place(g,1,0).ok);
  tick(g,601);
  assert.ok(g.command(0,{kind:'lure',to:0}).ok);
  assert.ok(!g.command(0,{kind:'lure',to:0}).ok);
  assert.ok(place(g,1,0).stolen);
  assert.equal(q.steals,1);assert.ok(s.towers[0].cd>=4);
  assert.equal(p.gold,12);
  assert.ok(g.command(0,{kind:'counter'}).ok);
  assert.ok(!g.command(0,{kind:'counter'}).ok);
  assert.ok(g.command(0,{kind:'place',to:4,card:4,revision:p.shopRevision}).ok);
  assert.equal(s.towers[4].type,'bow');assert.equal(p.bag.length,0);
  assert.ok(place(g,0,4).merged);
  assert.ok(merge(g,0,4,0).stolen);
  assert.equal(s.towers[0].level,3);assert.equal(s.towers[0].owner,0);
  assert.ok(s.effects.some(f=>f.kind==='awaken'));
  tick(g,481);
  assert.ok(!g.command(1,{kind:'counter'}).ok);
}
{
  const g=new Game(0,{seed:7,mode:'daily',day:2}),s=g.state;
  enter(g);
  for(const i of [3,6,9]){
    s.phase='battle';s.wave=i;g.queue=[];s.enemies=[];
    tick(g,1);
    const [a,b]=s.players, list=a.offers.slice(), first=b.offers[0];
    assert.equal(list.length,3);assert.equal(new Set(list).size,3);
    assert.ok(list.every(k=>!a.blessings.includes(k)));
    assert.ok(!g.command(0,{kind:'bless',blessing:'invalid'}).ok);
    assert.ok(g.command(0,{kind:'bless',blessing:list[1]}).ok);
    assert.ok(!g.command(0,{kind:'bless',blessing:list[0]}).ok);
    g.start();assert.ok(b.blessings.includes(first));
  }
  assert.equal(s.players[0].blessings.length,4);
  const endless=new Game(0,{mode:'endless'});enter(endless);
  endless.state.wave=12;endless.state.phase='battle';tick(endless,1);endless.start();
  assert.equal(endless.state.wave,13);assert.ok(endless.queue.length>0);
  assert.ok(R.waveAt(12).hp>R.waveAt(11).hp);
  const rank=new Game(0,{mode:'ranked'});enter(rank);
  assert.ok(!rank.command(0,{kind:'speed',value:2}).ok);
  assert.ok(!rank.command(1,{kind:'pause'}).ok);
}
{
  const g=fight('bell'), e=addEnemy(g,80);e.maxHp=1000;e.hp=350;
  g.state.towers[0].level=3;tick(g,1);assert.ok(e.hp<=0);
  const farm=fight('cauldron'),p=farm.state.players[0];
  farm.state.towers[0].level=3;p.hero='shennong';p.blessings=['fortune'];
  farm.queue=[{type:'ghost',branch:0,gate:0}];farm.spawnIn=40;
  tick(farm,1260);assert.equal(p.gold,R.gold+25);assert.equal(p.bag.length,1);
  for(const type of ['seal','hammer','spear','bow']){
    const g=fight(type),t=g.state.towers[0],e=addEnemy(g,86);
    e.maxHp=e.hp=3000;t.level=3;t.num=2;tick(g,14);
    if(type==='bow'){
      assert.ok(g.inFlight.length>0);tick(g,53);
      assert.equal(g.inFlight.length,0);
      assert.ok(g.state.players[0].damage.bow>R.towers.bow.damage*R.levels[3].damage*2);
    }else assert.equal(g.state.areas[0]?.type,type);
  }
  const q=fight('bell'),beast=addEnemy(q,20,'qiongqi');
  q.state.time=3.5;q.updateBosses();assert.ok(beast.charge);
  q.state.time=4.1;q.updateBosses();assert.ok(beast.dash);
  const boar=addEnemy(q,40,'taowu'),before=boar.hp;
  q.hit(boar,100,0,null,null,[]);assert.equal(before-boar.hp,50);
  q.state.time+=3;q.hit(boar,100,0,null,null,[]);assert.equal(before-boar.hp,135);
  const phoenix=fight('bow'),revive=phoenix.state.players[0];
  revive.hp=1;revive.blessings=['phoenix'];
  phoenix.leak({gate:0},3);assert.equal(revive.hp,1);
  phoenix.leak({gate:0},3);assert.equal(revive.hp,0);
}
{
  const game=new Game(0,{npc:true,seed:7281,mode:'daily',day:4});
  game.command(0,{kind:'hero',hero:'nuwa',skin:1});game.command(0,{kind:'confirmHero'});
  game.command(0,{kind:'place',to:2,card:0,revision:0});game.command(0,{kind:'ready'});
  tick(game,29);game.command(0,{kind:'speed',value:2});tick(game,42);
  game.command(0,{kind:'refreshShop'});tick(game,15000);
  const replay=JSON.parse(JSON.stringify(game.replay()));
  const copy=new Game(replay.opening,replay.options);
  let i=0;
  for(let n=0;n<replay.frames;n++){
    while(replay.actions[i]?.[0]===n){
      const [,side,action]=replay.actions[i++];assert.ok(copy.command(side,action).ok);
    }
    copy.stepTime(1/60);
  }
  assert.equal(game.state.phase,'over');
  assert.deepEqual(copy.state.players,game.state.players);
  assert.deepEqual(copy.state.result,game.state.result);
  assert.deepEqual(copy.state.towers,game.state.towers);
}
console.log('通过：护阵、诱阵、反制、锁牌、觉醒、赐福、首领、无尽、排位限制与逐帧回放');
