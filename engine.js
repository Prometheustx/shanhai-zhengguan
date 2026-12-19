(function (root) {
  "use strict";
  const R = typeof module === 'object' ? require('./rules') : root.Rules;
  const routes = R.board.paths.map(branch => branch.map(points => {
    const pieces = []; let total = 0;
    for (let i=1;i<points.length;i++) {
      const [x,y]=points[i-1], [ex,ey]=points[i], len=Math.hypot(ex-x,ey-y);
      pieces.push({x,y,dx:ex-x,dy:ey-y,len,start:total});
      total+=len;
    }
    return {pieces,total};
  }));
  function at(branch,gate,distance) {
    const route=routes[branch][gate];
    const p=route.pieces.find(p=>distance<=p.start+p.len) || route.pieces.at(-1);
    const t=Math.max(0,Math.min(1,(distance-p.start)/p.len));
    return {x:p.x+p.dx*t,y:p.y+p.dy*t};
  }
  const sq=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
  const fail=error=>({ok:false,error});
  const has=(set,key)=>typeof key==='string' && Object.hasOwn(set,key);
  const rightPads=R.board.slots.filter(pos=>pos.side===1);
  const rightLane=routes.flatMap((branch,i)=>{
    const span=branch[1].total;
    return Array.from({length:Math.floor(span/18)},(_,n)=>{
      const distance=(n+.5)*18;
      return {...at(i,1,distance),progress:distance/span};
    });
  });
  const player=()=>({gold:R.gold,hp:R.hp,kills:0,bounty:0,steals:0,hero:R.defaultHero,heroConfirmed:false,shop:[],shopRevision:0,refreshCount:0,cooldown:0,
    buff:0,shield:0,shieldUntil:0,relic:null,spirit:null,spiritUsed:false,ready:false,blessings:[],offers:[],bag:[],locked:null,ward:null,counter:null,lure:null,lureWave:-1,skin:0,damage:{},waveKills:0,furyUntil:0,revived:false,qiRemainder:0});
  class Game {
    constructor(openingSide=Math.random()<.5?0:1,options={}) {
      this.state={phase:'lobby',wave:0,time:0,players:[player(),player()],
        towers:R.board.slots.map(()=>null),enemies:[],effects:[],result:null,preparationLeft:null,paused:false,speed:1};
      this.npc=!!options.npc;
      const s=this.state;
      s.mode=options.mode||(this.npc?'story':'friend');
      s.difficulty=options.difficulty||'normal';s.day=options.day||0;
      this.seed=this.randomState=options.seed??Math.floor(Math.random()*4294967296);
      this.history=[];this.clock=0;s.highlights=[];s.encounters=[];s.areas=[];
      if(s.mode==='daily' && s.day%3===2) for(const p of s.players) p.blessings.push('thunder');
      this.npcWait=0;
      this.npcLastRefreshWave=-1;
      if(this.npc) {
        this.state.players[1].hero='houyi';
        this.state.players[1].heroConfirmed=true;
      }
      this.queue=[]; this.inFlight=[]; this.spawnIn=0; this.seq=0; this.step=openingSide;this.openingSide=openingSide;
      const opening=this.rollShop();
      for(const p of this.state.players) p.shop=opening.slice();
    }
    random() {
      this.randomState=(Math.imul(1664525,this.randomState)+1013904223)>>>0;
      return this.randomState/4294967296;
    }
    replay() {
      const {mode,difficulty,day,result}=this.state;
      return {version:1,opening:this.openingSide,options:{npc:this.npc,seed:this.seed,mode,difficulty,day},frames:this.clock,actions:this.history,result};
    }
    rollShop() {
      const types=Object.keys(R.towers);
      return Array.from({length:R.shop.size},()=>types[Math.floor(this.random()*types.length)]);
    }
    command(side,action,fromNpc=false) {
      const result=this.apply(side,action,fromNpc);
      if(result.ok && !fromNpc && !['pause','speed'].includes(action.kind)) {
        const copy={kind:action.kind};
        for(const k of ['hero','skin','to','from','card','revision','x','y','spirit','relic','blessing']) {
          const v=action[k];
          if(Number.isFinite(v)||typeof v==='string' && v.length<40) copy[k]=v;
        }
        this.history.push([this.clock,side,copy]);
      }
      return result;
    }
    apply(side,action,fromNpc) {
      const s=this.state;
      if ((side!==0 && side!==1) || !action || typeof action!=='object') return fail('无效操作。');
      if (this.npc && side===1 && !fromNpc) return fail('右关由 NPC 操控。');
      if (s.phase==='over') return fail('本局已结束。');
      const p=s.players[side], a=action, slot=i=>Number.isInteger(i) ? R.board.slots[i] : null;
      const ok={ok:true};
      if (a.kind==='hero') {
        if (s.phase!=='lobby' || p.heroConfirmed) return fail('守关人已确定。');
        if (!has(R.heroes,a.hero)) return fail('守关角色不存在。');
        p.hero=a.hero;p.skin=[1,2].includes(a.skin)?a.skin:0;return ok;
      }
      if (a.kind==='confirmHero') {
        if (s.phase!=='lobby' || p.heroConfirmed) return fail('守关人已确定。');
        p.heroConfirmed=true;
        if(s.players.every(x=>x.heroConfirmed)) {
          s.phase='prepare';s.preparationLeft=R.firstPreparation;
        }
        return ok;
      }
      if(s.phase==='lobby') return fail('双方先确定守关人。');
      if(s.mode==='ranked' && ['speed','pause'].includes(a.kind)) return fail('排位赛固定一倍速，不可暂停。');
      if(a.kind==='pause') {
        s.paused=!s.paused;
        return ok;
      }
      if(a.kind==='speed') {
        if(a.value!==1 && a.value!==2) return fail('无效的速度。');
        s.speed=a.value;
        return ok;
      }
      if(s.paused) return fail('对局暂停中。');
      if(a.kind==='bless'){
        if(s.phase!=='prepare'||!p.offers.includes(a.blessing)) return fail('赐福已变化。');
        p.blessings.push(a.blessing);p.offers=[];
        this.highlight(side,'赐福 · '+R.blessings[a.blessing].name);
        return ok;
      }
      if(a.kind==='lure'){
        const wave=s.wave+(s.phase==='prepare'?1:0);
        if(p.lureWave===wave)return fail('每波只能设一次诱阵。');
        if(!slot(a.to)||s.towers[a.to]?.owner!==side||s.towers[a.to].level>=3||p.ward?.slot===a.to) return fail('请选择未受保护的一或二阶己方灵器。');
        p.lure={slot:a.to};p.lureWave=wave;
        return ok;
      }
      if(a.kind==='ward'){
        if(!slot(a.to)||s.towers[a.to]?.owner!==side||s.towers[a.to].level>=3) return fail('请保护自己的低阶灵器。');
        if(p.ward?.until>s.time) return fail('护阵尚未结束。');
        if(p.gold<R.guardCost) return fail('护阵需要 '+R.guardCost+' 灵气。');
        if(p.lure?.slot===a.to)return fail('诱阵中的灵器无法护阵。');
        p.gold-=R.guardCost;p.ward={slot:a.to,until:s.time+R.guardDuration};
        this.effect('summon',slot(a.to),{side,text:'护阵'});return ok;
      }
      if(a.kind==='lock'){
        if(!Number.isInteger(a.card)||!p.shop[a.card]||p.shopRevision!==a.revision) return fail('请选择货架上未取用的灵器。');
        p.locked=p.locked===a.card?null:a.card;return ok;
      }
      if(a.kind==='counter'){
        if(!(p.counter?.until>s.time)) return fail('已错过反制时机。');
        this.gift(p,p.counter.type);p.counter=null;return ok;
      }
      if (a.kind==='refreshShop') {
        const price=R.refreshPrice(p), kept=p.shop[p.locked];
        if(p.gold<price) return fail('灵气不足，无法刷新。');
        p.gold-=price;p.refreshCount++;p.shop=this.rollShop();p.shopRevision++;
        if(kept) p.shop[p.locked]=kept;
        if(p.blessings.includes('craft')) this.gift(p);
        return ok;
      }
      if (a.kind==='ready') {
        if (s.phase!=='prepare' || s.wave!==0) return fail('只有首波可以提前就绪。');
        p.ready=!p.ready;
        if ((this.npc && s.players[0].ready) || s.players.every(x=>x.ready)) this.start();
        return ok;
      }
      if (a.kind==='place') {
        const pos=slot(a.to);
        if (!pos) return fail('请选择地图上的空阵位。');
        if (this.npc && side===1 && pos.side!==1) return fail('NPC 只在右侧布防。');
        const bag=a.card===R.shop.size,type=bag?p.bag[0]:p.shop[a.card];
        if(!Number.isInteger(a.card)||a.revision!==p.shopRevision||!type) return fail('货架已变化，请重新选择。');
        const consume=()=>{
          if(bag){p.bag.shift();p.shopRevision++;}
          else {p.shop[a.card]=null;if(p.locked===a.card)p.locked=null;}
        };
        const target=s.towers[a.to];
        if(target) {
          if(target.type!==type || target.level!==1) return fail('商店单位只能合成同种一级单位。');
          const stolen=target.owner!==side;
          if(stolen && !this.steal(side,a.to)) return fail('对方有护阵保护。');
          if(p.lure?.slot===a.to)p.lure=null;
          target.level=2;target.owner=side;target.shots=0;target.spiritShots=0;target.num=0;
          consume();
          this.effect('merge',pos,{side,text:stolen?'夺阵 · 贰':'升阶 · 贰'});
          return {ok:true,type,merged:true,stolen};
        }
        consume();
        const spec=R.towers[type];
        s.towers[a.to]={type,level:1,owner:side,cd:spec.income?spec.interval:0,shots:0,spiritShots:0};
        this.effect('summon',pos,{side});
        return {ok:true,type};
      }
      if (a.kind==='merge') {
        const target=slot(a.to);
        if (!slot(a.from) || !target || a.from===a.to) return fail('请选择另一个阵位。');
        if (this.npc && side===1 && target.side!==1) return fail('NPC 只在右侧布防。');
        const from=s.towers[a.from], dest=s.towers[a.to];
        if (!from || from.owner!==side) return fail('只能拖动自己的单位。');
        if (!dest || from.type!==dest.type || from.level!==dest.level || from.level>=R.maxLevel) {
          return fail('只能与同种、同级的单位合成，最高叁阶。');
        }
        const stolen=dest.owner!==side;
        if(stolen && !this.steal(side,a.to)) return fail('对方有护阵保护。');
        if(p.lure?.slot===a.from||p.lure?.slot===a.to)p.lure=null;
        if(p.ward?.slot===a.from) p.ward.slot=a.to;
        if (p.relic?.slot===a.from) p.relic.slot=a.to;
        s.towers[a.from]=null;
        s.towers[a.to]={...dest,owner:side,level:dest.level+1,cd:Math.max(from.cd,dest.cd),shots:0,spiritShots:0};
        s.towers[a.to].num=0;
        if(dest.level===2){
          const text=R.awaken[dest.type][0];
          this.highlight(side,(stolen?'夺阵 · ':'觉醒 · ')+text);
          this.effect('awaken',target,{text,side,type:dest.type,duration:1.25});
        } else this.effect('merge',target,{side,text:(stolen?'夺阵 · ':'升阶 · ')+('贰叁'[dest.level-1])});
        return {ok:true,stolen};
      }
      const supportOpen=s.wave>=R.relicWave || (s.wave===R.relicWave-1 && s.phase==='prepare');
      if (a.kind==='spirit') {
        if (!supportOpen || s.phase!=='prepare') return fail('第二波结束后可在布阵阶段选择灵兽。');
        if (p.spirit || !has(R.spirits,a.spirit)) return fail('每局只能选定一只灵兽。');
        const spirit=R.spirits[a.spirit], pos=slot(a.to);
        if (spirit.anchor && !pos) return fail('请选择地图上的阵位安置灵兽。');
        p.spirit={kind:a.spirit,slot:spirit.anchor?a.to:null};
        p.ready=false;
        const [x,y]=R.board.gates[side];
        this.effect('summon',spirit.anchor?pos:{x,y},{side,text:spirit.name});
        return ok;
      }
      if (a.kind==='relic') {
        if (!supportOpen) return fail('第二波结束后才开启神器。');
        if (!has(R.relics,a.relic)) return fail('请选择神器。');
        const relic=R.relics[a.relic];
        if (!relic.gate && (!slot(a.to) || s.towers[a.to]?.owner!==side)) return fail('请选择己方单位佩戴神器。');
        if (p.relic && (p.relic.kind!==a.relic || relic.gate)) return fail('每人一局只能选定一件神器。');
        if (!p.relic && p.gold<R.relicCost) return fail('灵气不足。');
        if (!p.relic) p.gold-=R.relicCost;
        if (p.relic?.slot!=null) s.towers[p.relic.slot].shots=0;
        if (!relic.gate) s.towers[a.to].shots=0;
        p.relic={kind:a.relic,slot:relic.gate?null:a.to};
        const [x,y]=R.board.gates[side];
        this.effect('summon',relic.gate?{x,y}:slot(a.to),{side,text:relic.name});
        return ok;
      }
      if (a.kind==='skill') {
        if (s.phase!=='battle') return fail('妖潮开始后才能施放守关技。');
        if (p.cooldown>s.time) return fail('守关技正在回息。');
        const hero=R.heroes[p.hero];
        const [x,y]=R.board.gates[side], gate={x,y};
        const pos={x:a.x,y:a.y};
        if (hero.radius && (!Number.isFinite(a.x)||!Number.isFinite(a.y)||a.x<0||a.y<0||a.x>R.board.W||a.y>R.board.H)) return fail('请选择战场上的位置。');
        let castAt=hero.radius?pos:gate;
        if (hero.heal) {
          if (p.hp===R.hp) return fail('镇关关耐已满。');
          const healed=Math.min(hero.heal,R.hp-p.hp);
          p.hp=Math.min(R.hp,p.hp+hero.heal);
          this.effect('summon',gate,{side,text:'补天 +' + healed});
        } else if (hero.shield) {
          p.shield=hero.shield;p.shieldUntil=s.time+hero.duration;
        } else if (hero.haste) {
          p.buff=s.time+hero.duration;
        } else if (hero.mark || hero.push) {
          const targets=s.enemies.filter(e=>e.hp>0 && sq(e,pos)<=hero.radius**2);
          if (!targets.length) return fail('施法范围内没有妖物。');
          if (hero.mark) {
            const target=targets.reduce((a,b)=>a.maxHp>=b.maxHp?a:b);
            target.mark ??= [0,0];
            target.mark[side]=s.time+hero.duration;
            castAt=target;
            this.effect('mark',target,{side,duration:.85,text:hero.skill});
          } else {
            for(const e of targets) {
              e.distance=Math.max(0,e.distance-hero.push*(R.enemies[e.type].boss ? .3 : 1));
              Object.assign(e,at(e.branch,e.gate,e.distance));
            }
            this.effect('burst',pos,{side,radius:hero.radius,text:hero.skill});
          }
        } else {
          this.effect('field',pos,{side,radius:hero.radius,duration:hero.duration,hero:p.hero});
        }
        if (!hero.radius && !hero.heal) this.effect('summon',gate,{side,text:hero.skill});
        this.effect('cast',gate,{side,hero:p.hero,tx:castAt.x,ty:castAt.y,duration:1.06});
        p.cooldown=s.time+hero.cooldown;
        return ok;
      }
      return fail('未知操作。');
    }
    gift(p,type){
      if(p.bag.length<4) p.bag.push(type||this.rollShop()[0]);
      else p.gold+=3;
    }
    highlight(side,text){
      const s=this.state;
      s.highlights.push({side,wave:s.wave,text,frame:this.clock});
      if(s.highlights.length>50) s.highlights.shift();
    }
    steal(side,id){
      const s=this.state, p=s.players[side], other=s.players[1-side], type=s.towers[id].type;
      if(other.ward?.slot===id && other.ward.until>s.time) return false;
      if(other.relic?.slot===id) other.relic.slot=null;
      if(other.lure?.slot===id){
        other.lure=null;other.gold+=6;
        s.towers[id].cd=Math.max(4,s.towers[id].cd);
        this.effect('burst',R.board.slots[id],{side:1-side,radius:48,duration:1.2,text:'诱阵 · +6 灵气'});
        this.highlight(1-side,'诱阵 · '+R.towers[type].name);
      }
      other.counter={type,until:s.time+R.counterWindow};
      p.steals++;
      if(p.blessings.includes('theft') && p.theftWave!==s.wave){
        this.gift(p,type);p.theftWave=s.wave;
      }
      this.highlight(side,'夺取'+R.towers[type].name);
      return true;
    }
    offerBlessings(){
      for(const p of this.state.players){
        const pool=Object.keys(R.blessings).filter(k=>!p.blessings.includes(k));
        p.offers=Array.from({length:3},()=>pool.splice(Math.floor(this.random()*pool.length),1)[0]);
      }
    }
    effect(kind,pos,params={}) {
      this.state.effects.push({kind,x:pos.x,y:pos.y,at:this.state.time,duration:.48,...params});
    }
    start() {
      const s=this.state;
      for(const p of s.players){
        if(p.offers.length){p.blessings.push(p.offers[0]);p.offers=[];}
        p.waveKills=0;
      }
      s.areas=[];s.wave++;s.phase='battle';s.preparationLeft=null;
      this.inFlight.length=0;
      for(const p of s.players) {p.ready=false;p.spiritUsed=false;}
      const wave=R.waveAt(s.wave-1);
      this.queue=wave.groups.flatMap(([type,n],group)=>{
        const flip=(s.wave+group+this.openingSide)%2;
        if(n===2) return [flip,1-flip].map(side=>({type,branch:side,gate:side}));
        // Each block of four is one copy for each combination of upper branch and gate.
        return Array.from({length:n},(_,i)=>({
          type,branch:((i+(i>>1))&1)^flip,gate:(i&1)^(flip^((i>>2)&1))
        }));
      });
      this.spawnIn=.35;
    }
    spawn({type,branch,gate}) {
      const s=this.state,d=R.enemies[type], wave=R.waveAt(s.wave-1);
      const hp=Math.round(Math.round(d.hp*wave.hp)*wave.healthScale);
      if(!s.encounters.includes(type)) s.encounters.push(type);
      if(d.boss) this.effect('boss',at(branch,gate,0),{side:gate,text:d.name,duration:2});
      s.enemies.push({id:++this.seq,type,born:s.time,branch,gate,distance:0,...at(branch,gate,0),hp,maxHp:hp,slow:1,slowUntil:0});
    }
    hit(e, damage, owner, relic, spirit, fields, type, execute=false) {
      if (e.hp<=0) return;
      const d=R.enemies[e.type];
      const time=this.state.time;
      const armorBreak=Math.max(e.shredUntil>time?R.relics.bell.shred:0,
        fields.some(f=>R.heroes[f.hero].shred && sq(e,f)<=f.radius**2)?R.heroes.lei.shred:0);
      const p=this.state.players[owner], shell=e.type==='taowu' && (time-e.born)%6<2;
      const armor=Math.max(0,(d.armor||0)+(shell?.35:0)-armorBreak-(spirit?.shred||0));
      const marked=e.mark?.[owner]>time?R.heroes.houyi.mark:1;
      const spiritBoost=(spirit===R.spirits.fox && e.type==='spirit') || (spirit===R.spirits.whiteTiger && d.elite);
      if(p.hero==='jingwei' && (e.slowUntil>time || e.qinUntil>time || fields.some(f=>f.hero==='jingwei' && sq(e,f)<=f.radius**2)))damage*=1.18;
      if(p.hero==='houyi' && d.elite)damage*=1.15;
      if(p.blessings.includes('valor') && p.hp<=4)damage*=1.35;
      const before=e.hp;
      e.hp-=damage*(1-armor)*marked*(spiritBoost?spirit.damage:1);
      if(execute && !d.elite && e.hp>0 && e.hp<=e.maxHp*.18){
        e.hp=0;this.effect('burst',e,{text:'肃静',side:owner,radius:39});
      }
      if(type)p.damage[type]=(p.damage[type]||0)+before-Math.max(e.hp,0);
      e.hitAt=time;
      if(e.hp>0) return;
      p.waveKills++;
      if(p.hero==='kuafu')p.furyUntil=time+3;
      if(d.boss)this.highlight(owner,'斩杀'+d.name);
      const reward=d.reward+(relic?.bonus||0)+(p.waveKills%4===0 && p.blessings.includes('streak')?3:0);
      p.gold+=reward;p.bounty+=reward;p.kills++;
      this.effect('bounty',e,{side:owner,text:'+'+reward+' 灵气',duration:.68});
    }

    useTower(i,dt,fields) {
      const s=this.state, t=s.towers[i], pos=R.board.slots[i];
      const spec=R.towers[t.type], lv=R.levels[t.level], owner=s.players[t.owner];
      if(spec.income) {
        t.cd=Math.max(0,t.cd-dt);
        if(t.cd>1e-8) return;
        t.cd=spec.interval;
        const sum=owner.qiRemainder+lv.qi*(owner.blessings.includes('fortune')?1.5:1)+(owner.hero==='shennong'?1:0);
        const amount=Math.floor(sum);owner.gold+=amount;owner.qiRemainder=sum-amount;
        t.num=(t.num||0)+1;
        if(t.level===3 && t.num%3===0)this.gift(owner);
        this.effect('harvest',pos,{slot:i,side:t.owner,type:t.type,text:'+'+amount+' 灵气',duration:spec.fxTime});
        return;
      }

      const localFields=fields.filter(f=>f.side===t.owner && sq(pos,f)<=f.radius**2).map(f=>R.heroes[f.hero]);
      const selectedSpirit=owner.spirit && R.spirits[owner.spirit.kind];
      const spirit=selectedSpirit?.anchor && sq(pos,R.board.slots[owner.spirit.slot])<=selectedSpirit.radius**2?selectedSpirit:null;
      const relic=owner.relic?.slot===i ? R.relics[owner.relic.kind] : null;
      const haste=(owner.buff>s.time ? R.heroes.changxi.haste : 1)*(spirit?.haste||1)*(owner.furyUntil>s.time?1.15:1);
      t.cd=Math.max(0,t.cd-dt*haste);
      if(t.cd>1e-8) return;
      const ranged=localFields.reduce((total,h)=>total+(h.range||0),0);
      const limit=(spec.range+lv.range+ranged+(relic?.range||0)+(spirit?.range||0))**2;
      let target=null;
      for(const e of s.enemies) {
        if(e.hp>0 && sq(e,pos)<=limit && (!target || e.distance>target.distance)) target=e;
      }
      if(!target) return;
      const relicProc=relic?.every && ++t.shots%relic.every===0;
      const phoenix=spirit?.burst && ++t.spiritShots%spirit.every===0;
      const boost=relicProc ? (relic.damage||1) : 1;
      const river=owner.hero==='dayu' && [186,329].some(y=>sq(pos,{x:520,y})<=125**2);
      const power=lv.damage*boost*(river?1.13:1);
      t.num=(t.num||0)+1;
      const radius=spec.splash ? spec.splash+(spirit?.splash||0) : 0;
      t.cd=spec.interval;
      t.facing=target.x<pos.x?-1:1;
      this.effect('attack',pos,{slot:i,tx:target.x,ty:target.y,target:target.id,side:t.owner,type:t.type,radius,duration:spec.travel||spec.fxTime});
      const strike={target,pos,slot:i,num:t.num,level:t.level,limit,type:t.type,side:t.owner,power,radius,relic,relicProc,phoenix,spirit,spiritKind:owner.spirit?.kind};
      if(spec.travel) this.inFlight.push({...strike,when:s.time+spec.travel});
      else this.impact(strike,fields);
    }

    impact(strike,fields) {
      const s=this.state;
      const {target,pos,type,side,power,radius,relic,relicProc,phoenix,spirit,spiritKind}=strike;
      const spec=R.towers[type], damage=spec.damage*power, spread=[];
      const p=s.players[side];
      if(strike.extra){
        const next=s.enemies.filter(e=>e.hp>0 && sq(pos,e)<=strike.limit && (!strike.split||target!==e))
          .sort((a,b)=>b.distance-a.distance)[0];
        if(!next)return;
        this.effect('attack',pos,{slot:strike.slot,tx:next.x,ty:next.y,target:next.id,side,type,duration:.32});
        this.hit(next,damage*strike.extra,side,relic,spirit,fields,type);return;
      }
      if(!spec.travel || s.enemies.includes(target)) {
        if(relicProc && relic.shred) target.shredUntil=s.time+relic.duration;
        if(relic?.slow && target.type==='spirit' && !((target.qinSides||0)&(1<<side))) {
          target.qinSides=(target.qinSides||0)|(1<<side);
          target.qinUntil=s.time+relic.duration;
        }
        this.hit(target,damage,side,relic,spirit,fields,type,type==='bell' && strike.level===3);
        if(spec.stun && target.hp>0) target.stunUntil=Math.max(target.stunUntil||0,s.time+spec.stun);
        if(spec.burn && target.hp>0) {
          target.burns??=[null,null];
          const previous=target.burns[side];
          target.burns[side]={
            damage:spec.burn.damage*power*(p.blessings.includes('flame')?1.4:1), interval:spec.burn.tick,
            next:previous?.next??s.time+spec.burn.tick, until:s.time+spec.burn.duration,
            bonus:relic?.bonus||0, spirit:spirit ? spiritKind : null
          };
          if(p.blessings.includes('flame') && this.random()<.45){
            const near=s.enemies.find(e=>e!==target && e.hp>0 && sq(e,target)<65**2);
            if(near){near.burns??=[null,null];near.burns[side]={...target.burns[side]};}
          }
        }
      }
      const {num,level}=strike;
      if(type==='bow'){
        if(p.blessings.includes('volley')) this.inFlight.push({...strike,extra:.45,split:true,when:s.time+.05});
        if(level===3 && num%3===0) for(let n=1;n<=8;n++)
          this.inFlight.push({...strike,extra:.16,when:s.time+n*.109});
      }
      if(type==='hammer'||type==='seal'){
        const chain=p.hero==='lei'&&num%4===0, shock=p.blessings.includes('thunder')&&num%3===0;
        if(chain||shock){
          const spread=[];
          for(const e of s.enemies) if(e.hp>0 && sq(e,target)<82**2){
            const ratio=(chain && e!==target?.55:0)+(shock?.5:0);
            if(ratio){spread.push([e.x,e.y]);this.hit(e,damage*ratio,side,relic,spirit,fields,type);}
          }
          this.effect('sealStrike',target,{side,radius:82,spread,fromX:pos.x,fromY:pos.y,duration:.56});
        }
      }
      if(level===3){
        const area=type==='seal'?[64,.42,4,.47]:type==='spear'&&num%3===0?[65,.48,6,.33]:type==='hammer'?[49,.32,2,.22]:null;
        if(area){
          const [radius,interval,count,ratio]=area;
          s.areas.push({x:target.x,y:target.y,side,type,radius,interval,next:s.time+interval,until:s.time+interval*count+.04,damage:damage*ratio,bonus:relic?.bonus||0});
        }
      }
      if(!radius && !phoenix) return;
      if(phoenix) this.effect('burst',target,{side,radius:spirit.burst,type:'phoenix'});
      for(const e of s.enemies) {
        if(e===target || e.hp<=0) continue;
        const distance=sq(e,target);
        const inRange=radius>0 && distance<=radius**2;
        const extra=(inRange?spec.splashRatio:0)+(phoenix&&distance<=spirit.burst**2?spirit.ratio:0);
        if(extra>0) this.hit(e,damage*extra,side,relic,spirit,fields,type);
        if(spec.travel && inRange) spread.push([e.x,e.y]);
        if(spec.stun && inRange && e.hp>0) e.stunUntil=Math.max(e.stunUntil||0,s.time+spec.stun);
      }
      if(type==='hammer' && level===3)for(const e of s.enemies){
        if(!R.enemies[e.type].elite && e.hp>0 && sq(e,target)<=49**2) e.distance=Math.max(0,e.distance-22);
      }
      if(spec.travel) this.effect('sealStrike',target,{side,radius,spread,fromX:pos.x,fromY:pos.y,duration:spec.fxTime});
    }

    updateBurns(fields,initiative) {
      const {enemies,time}=this.state;
      for(const e of enemies) {
        if(e.hp<=0 || !e.burns) continue;
        for(const side of [initiative,1-initiative]) {
          const burn=e.burns[side];
          if(!burn) continue;
          // Finish any due ticks without resetting their clock when a hit refreshes the burn.
          while(e.hp>0 && burn.next<=Math.min(time,burn.until)+1e-8) {
            this.hit(e,burn.damage,side,burn,R.spirits[burn.spirit],fields,'spear');
            burn.next+=burn.interval;
          }
          if(time>=burn.until) e.burns[side]=null;
        }
      }
    }
    tick(dt) {
      if(this.state.paused) return;
      for(let i=0;i<this.state.speed;i++) this.stepTime(dt);
    }
    stepTime(dt) {
      const s=this.state;
      if(s.phase==='over'||s.phase==='lobby') return;
      this.clock++;s.time+=dt;
      s.effects=s.effects.filter(f=>s.time-f.at<f.duration);
      for(const p of s.players) for(const key of ['counter','ward']) if(p[key]?.until<=s.time)p[key]=null;
      if(this.npc) {
        this.npcWait-=dt;
        if(this.npcWait<=0) {this.npcWait=({easy:1.7,normal:R.npcInterval,hard:.67})[s.difficulty];this.playNpc();}
      }
      if(s.phase==='prepare') {
        s.preparationLeft=Math.max(0,s.preparationLeft-dt);
        if(s.preparationLeft<=0) this.start();
        return;
      }
      this.spawnIn-=dt;
      if (this.queue.length && this.spawnIn<=0) {
        this.spawn(this.queue.shift());this.spawnIn+=R.waveAt(s.wave-1).gap;
      }
      const fields=s.effects.filter(f=>f.kind==='field');
      const step=this.step++;
      const delayed=this.inFlight;
      this.inFlight=[];
      for(const strike of delayed) {
        if(strike.when<=s.time+1e-8) this.impact(strike,fields);
        else this.inFlight.push(strike);
      }
      // Alternate initiative and traversal across the mirrored board.
      for(let k=0;k<s.towers.length;k++) {
        const i=(step&1) ? s.towers.length-1-k : k;
        if(s.towers[i]) this.useTower(i,dt,fields);
      }
      s.areas=s.areas.filter(a=>a.until>s.time);
      for(const a of s.areas) if(a.next<=s.time){
        a.next+=a.interval;
        for(const e of s.enemies) if(e.hp>0&&sq(a,e)<=a.radius**2){
          this.hit(e,a.damage,a.side,a,null,fields,a.type);
          if(a.type==='seal')e.stunUntil=Math.max(e.stunUntil||0,s.time+.14);
        }
      }
      this.updateBurns(fields,step&1);
      this.updateBosses();
      const live=[];
      for(const e of s.enemies) {
        if(e.hp<=0) continue;
        const d=R.enemies[e.type];
        const inField=fields.some(f=>R.heroes[f.hero].slow && sq(e,f)<=f.radius**2);
        const slow=Math.max(d.minSlow||0,Math.min(e.slowUntil>s.time?e.slow:1,
          e.qinUntil>s.time?R.relics.qin.slow:1,inField?R.heroes.jingwei.slow:1));
        if (!(e.devourAt>s.time || e.stunUntil>s.time)) e.distance+=d.speed*slow*dt*(e.dash?2.65:1)*(s.mode==='daily'&&s.day%3===0?1.12:1);
        Object.assign(e,at(e.branch,e.gate,e.distance));
        if(e.distance>=routes[e.branch][e.gate].total) {
          this.leak(e,d.leak);
        } else live.push(e);
      }
      s.enemies=live;
      if (s.players.some(p=>p.hp===0)) this.finish('broken');
      else if (!this.queue.length && !live.length) {
        if (s.wave===R.waves.length && s.mode!=='endless') this.finish('cleared');
        else {
          for(const p of s.players) {
            p.lure=null;
            const spirit=p.spirit && R.spirits[p.spirit.kind];
            p.gold+=R.waveGold+(s.mode==='daily' && s.day%3===1?5:0)+(spirit?.gold||0);
            p.hp=Math.min(R.hp,p.hp+(spirit?.heal||0)+(p.hero==='nuwa' && s.wave%2===0?1:0));
          }
          s.phase='prepare';s.preparationLeft=R.waveBreak;s.areas=[];
          if([3,6,9].includes(s.wave))this.offerBlessings();
        }
      }
    }
    playNpc() {
      const s=this.state,p=s.players[1];
      if(s.phase!=='prepare' && s.phase!=='battle') return;
      const hard=s.difficulty==='hard',easy=s.difficulty==='easy';
      if(p.offers.length){
        const prefs=['phoenix','valor','thunder','volley','flame','craft','fortune','streak','theft'];
        const blessing=easy?p.offers[0]:prefs.find(k=>p.offers.includes(k));
        this.command(1,{kind:'bless',blessing},true);
      }
      if(p.counter && !easy)this.command(1,{kind:'counter'},true);
      if(s.phase==='prepare' && s.wave>=2 && !p.spirit) {
        this.command(1,{kind:'spirit',spirit:'xuanwu'},true);
        return;
      }
      if(s.phase==='battle' && p.cooldown<=s.time) {
        const target=s.enemies.filter(e=>e.hp>0 && e.gate===1 && R.enemies[e.type].elite)
          .sort((a,b)=>b.maxHp-a.maxHp)[0];
        if(target) {
          this.command(1,{kind:'skill',x:target.x,y:target.y},true);
          return;
        }
      }
      const own=rightPads.filter(pos=>s.towers[pos.id]?.owner===1);
      const attackers=own.filter(pos=>!R.towers[s.towers[pos.id].type].income);
      const empty=rightPads.length-rightPads.filter(pos=>s.towers[pos.id]).length;
      if(hard && s.wave>=3 && !p.relic && p.gold>=R.relicCost+10){
        const strong=attackers.find(pos=>s.towers[pos.id].level===3);
        if(strong)this.command(1,{kind:'relic',relic:'seal',to:strong.id},true);
      }
      if(hard && p.lureWave<s.wave && s.phase==='battle' && s.wave>1){
        const bait=attackers.find(pos=>s.towers[pos.id].level===1 && p.ward?.slot!==pos.id);
        if(bait)this.command(1,{kind:'lure',to:bait.id},true);
      }
      if(hard && !p.ward && p.gold>=R.guardCost+8){
        const danger=attackers.find(pos=>{
          const t=s.towers[pos.id];
          return t.level===2 && s.towers.some(x=>x?.owner===0 && x.type===t.type && x.level===2);
        });
        if(danger)this.command(1,{kind:'ward',to:danger.id},true);
      }
      const protectedSlot=s.players[0].ward?.slot;
      const urgent=p.hp<=5;
      const threats=s.enemies.filter(e=>e.hp>0 && e.gate===1);
      const lane=rightLane.map(point=>{
        const coverage=attackers.filter(pos=>{
          const t=s.towers[pos.id], spec=R.towers[t.type];
          return sq(pos,point)<=(spec.range+R.levels[t.level].range)**2;
        }).length;
        return {point,weight:(1+(urgent?1.6:.5)*point.progress**3)/(1+.54*coverage)};
      });
      const score=(type,pos,level)=>{
        const spec=R.towers[type], lv=R.levels[level];
        if(spec.income) {
          const busy=lane.filter(({point})=>sq(point,pos)<105**2).length;
          return (attackers.length>=2?33:-24)+lv.qi*3-(own.length-attackers.length)*19
            -busy*.8+(pos.y>355?5:0);
        }
        const reach=(spec.range+lv.range)**2;
        const coverage=lane.reduce((sum,{point,weight})=>sum+(sq(point,pos)<=reach?weight:0),0);
        const danger=threats.reduce((sum,e)=>sum+(sq(e,pos)<=reach?
          (3+R.enemies[e.type].leak)*e.distance/routes[e.branch][1].total:0),0);
        const strength=spec.damage/spec.interval+(spec.stun?14:0)+(spec.burn?8:0)+(spec.splash?5:0);
        return coverage*(.66+strength/50)*lv.damage+Math.min(22,danger)*1.6;
      };
      let best=null;
      const consider=(value,action)=>{if(value>(best?.value??0)) best={value,action};};
      for(const [card,type] of [...p.shop,p.bag[0]].entries()) {
        if(!type) continue;
        for(const pos of rightPads) {
          const t=s.towers[pos.id];
          if(pos.id===protectedSlot)continue;
          if(t && (t.type!==type || t.level!==1)) continue;
          const value=score(type,pos,1);
          const gain=t ? value*(t.owner===1 ? .82 : hard?2.5:1.65) : value;
          consider(gain,{kind:'place',card,to:pos.id,revision:p.shopRevision});
        }
      }
      // Combine compatible units when a stronger location or freeing a pad is worth the move.
      if(attackers.length>=4) for(const from of own) {
        const unit=s.towers[from.id];
        if(unit.level>=R.maxLevel) continue;
        const lost=score(unit.type,from,unit.level);
        for(const pos of rightPads) {
          const t=s.towers[pos.id];
          if(pos.id===protectedSlot || pos===from || t?.type!==unit.type || t.level!==unit.level) continue;
          const steal=t.owner===0, previous=score(t.type,pos,t.level);
          const value=score(t.type,pos,t.level+1)-lost+previous*(steal ? .45 : -1)+(empty<2?12:0);
          consider(value,{kind:'merge',from:from.id,to:pos.id});
        }
      }
      if(best) {
        this.command(1,best.action,true);
      } else if(s.phase==='prepare' && this.npcLastRefreshWave!==s.wave && (!easy || s.wave%2===0) &&
                (empty || rightPads.some(pos=>s.towers[pos.id]?.level===1))) {
        if(this.command(1,{kind:'refreshShop'},true).ok) this.npcLastRefreshWave=s.wave;
      }
    }
    leak(e,damage) {
      const {time,players}=this.state, p=players[e.gate];
      if (p.spirit?.kind==='xuanwu' && !p.spiritUsed) {
        p.spiritUsed=true;
        damage=Math.max(0,damage-R.spirits.xuanwu.block);
      }
      if(p.shieldUntil>time && damage>0) {
        const blocked=Math.min(p.shield,damage);
        p.shield-=blocked;damage-=blocked;
      }
      const stone=R.relics.stone;
      if (damage>0 && p.relic?.kind==='stone' && !p.relic.used && p.hp-damage<=stone.threshold) {
        p.relic.used=true;
        damage=Math.max(0,damage-stone.shield);
      }
      p.hp=Math.max(0,p.hp-damage);
      if(!p.hp && !p.revived && p.blessings.includes('phoenix')){
        p.hp=1;p.revived=true;this.highlight(e.gate,'浴火重生');
        this.effect('burst',e,{side:e.gate,text:'浴火重生',radius:76});
      }
      this.effect('leak',e,{side:e.gate,text:damage?'−'+damage:'抵挡',duration:.8});
    }
    updateBosses() {
      const {enemies,time}=this.state;
      for(const boss of enemies) {
        if(boss.type==='qiongqi'){
          const age=time-boss.born;
          boss.charge=[4,10].some(t=>age>=t-1 && age<t);
          boss.dash=[4,10].some(t=>age>=t && age<t+.95);
        }
        if(boss.type==='taowu')boss.armored=(time-boss.born)%6<2;
        const ability=R.enemies[boss.type].devour;
        if(!ability || boss.hp<=0 || boss.devoured) continue;
        if(!boss.devourAt && boss.hp<=boss.maxHp*ability.threshold) {
          boss.devourAt=time+ability.charge;
          this.effect('devour',boss,{side:boss.gate,radius:ability.radius,duration:ability.charge,text:'饕餮 · 吞食'});
        }
        if(boss.devourAt && time>=boss.devourAt) {
          boss.devoured=true;
          const prey=enemies.filter(e=>e.hp>0 && !R.enemies[e.type].elite && e.gate===boss.gate && sq(e,boss)<=ability.radius**2)
            .sort((a,b)=>sq(a,boss)-sq(b,boss)).slice(0,ability.max);
          for (const e of prey) e.hp=0;
          boss.hp=Math.min(boss.maxHp,boss.hp+boss.maxHp*ability.heal*prey.length);
          if(prey.length) this.effect('burst',boss,{side:boss.gate,radius:ability.radius,text:'吞食回血'});
        }
      }
    }
    finish(reason) {
      const s=this.state,[a,b]=s.players;
      const delta=(a.hp-b.hp) || (reason==='cleared' ? a.bounty-b.bounty : 0);
      s.result={winner:delta>0?0:delta<0?1:null,reason};
      s.phase='over';
    }
  }
  const api={Game,at,routes};
  if (typeof module==='object') module.exports=api;
  else root.Engine=api;
})(globalThis);
