(() => {
  'use strict';
  const R=Rules, $=id=>document.getElementById(id);
  const key='shan-hai-v1', day=()=>Math.floor((Date.now()+28800000)/86400000);
  const month=()=>new Date(day()*86400000).toISOString().slice(0,7);
  const skinNames=['本相','碧霄','丹霞'];
  const profile={xp:0,games:0,wins:0,seen:[],heroes:[],records:[],skin:0,sound:true,best:0};
  let stored=true;
  try{Object.assign(profile,JSON.parse(localStorage.getItem(key)||'{}'));}catch{stored=false;}
  function save(){
    try{localStorage.setItem(key,JSON.stringify(profile));stored=true;}catch{stored=false;}
  }
  function season(){
    if(profile.month!==month()){
      profile.month=month();profile.monthXp=0;profile.monthWins=0;
    }
    if(profile.day!==day()){profile.day=day();profile.today=0;}
  }
  season();
  if(!profile.id)profile.id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  save();
  function newGame(mode,difficulty){
    const daily=mode==='daily';
    return new Engine.Game(daily?day()%2:undefined,{npc:true,mode,day:day(),difficulty:daily?'normal':difficulty,seed:daily?day()*1709:undefined});
  }
  function record(s,side,replay){
    season();
    const win=s.result.winner===side, p=s.players[side], earned=s.result.reason==='forfeit'?0:
      (p.kills||p.steals?Math.min(120,s.wave*6+p.steals*4+(win?25:0)):0);
    const passed=s.result.reason==='cleared'?s.wave:Math.max(0,s.wave-1);
    const daily=s.mode==='daily' && s.day===day() && passed>=6 && profile.today<6?40:0;
    if(s.mode==='daily' && s.day===day())profile.today=Math.max(profile.today,passed);
    if(s.mode==='endless')profile.best=Math.max(profile.best,passed);
    profile.games++;
    if(win){profile.wins++;profile.monthWins++;}
    profile.xp+=earned+daily;profile.monthXp+=earned+daily;
    profile.seen=[...new Set([...profile.seen,...s.encounters])];
    profile.heroes=[...new Set([...profile.heroes,p.hero])];
    const title=R.modes[s.mode]+' · '+R.heroes[p.hero].name+' · 第'+s.wave+'波 · '+(win?'胜':s.result.winner==null?'平':'负');
    const item={title,date:new Date().toLocaleString('zh-CN'),side,replay,highlights:s.highlights.slice(-10)};
    if(replay?.frames>0 || !replay && s.time>0){profile.records.unshift(item);profile.records.length=Math.min(6,profile.records.length);}
    save();
    return {item,earned:earned+daily};
  }
  function progress(show,change){
    season();
    const unlock=[0,100,300];
    show('山海行记 · '+profile.month,
      '<div class="season-strip"><strong>修行 '+(1+Math.floor(profile.xp/100))+' 级</strong>　累计 '+profile.xp+' 修为　'+profile.wins+' 胜 / '+profile.games+' 局</div>'+
      '<p>本月争印 '+profile.monthWins+' 胜 · 赛季修为 '+profile.monthXp+'　无尽纪录 '+profile.best+' 波<br>今日秘境 '+profile.today+' 波 · '+(profile.today>=6?'首通奖励已领':'首次守过六波可得 40 修为')+'</p>'+
      '<h3>守关人衣装</h3><div class="skin-grid">'+skinNames.map((n,i)=>'<button data-skin="'+i+'" '+(profile.xp<unlock[i]?'disabled':'')+' aria-pressed="'+(profile.skin===i)+'"><span class="skin-preview skin-'+i+'"></span>'+n+' · '+(profile.xp>=unlock[i]?(i===profile.skin?'穿戴中':'穿戴'):unlock[i]+' 修为')+'</button>').join('')+'</div>'+
      '<p>衣装仅改变配色与环身灵光。每月更新赛季统计，累计修为和衣装永久保留在本浏览器。</p>'+(!stored?'<p>浏览器未允许保存，进度只在本次打开时有效。</p>':''));
    for(const btn of document.querySelectorAll('[data-skin]')){
      BoardArt.guardianPortrait(btn.firstChild,'houyi');
      btn.onclick=()=>{profile.skin=+btn.dataset.skin;save();change();progress(show,change);};
    }
  }
  function codex(show,icon,section='灵器'){
    const families={'灵器':['towers','item'],'守关人':['heroes','hero'],'凶妖':['enemies','enemy'],'灵兽':['spirits','spirit'],'神器':['relics','relic'],'赐福':['blessings','blessing']};
    const [set,family]=families[section];
    const rows=Object.entries(R[set]).map(([id,a])=>{
      const art=family==='hero'?'<span class="mini" data-mini="'+id+'"></span>':family==='item'?'<span class="item-art item-'+id+'"></span>':family==='blessing'?'<i>'+a.glyph+'</i>':icon(family,id);
      const note=family==='hero'?a.skill+' · '+R.talents[id]:family==='item'?'三阶 · '+R.awaken[id].join('　'):family==='enemy'?'掉落 '+a.reward+' 灵气 · 漏过扣 '+a.leak:'';
      const badge=family==='hero' && profile.heroes.includes(id)?' · 已出战':family==='enemy'&&profile.seen.includes(id)?' · 已遭遇':'';
      return '<article>'+art+'<div><strong>'+a.name+badge+'</strong><div>'+a.desc+'</div><small>'+note+'</small></div></article>';
    }).join('');
    show('山海图鉴 · '+profile.seen.length+' / 7 妖物','<div class="tabset">'+Object.keys(families).map(n=>'<button data-tab="'+n+'" aria-pressed="'+(section===n)+'">'+n+'</button>').join('')+'</div><div class="entries">'+rows+'</div>');
    for(const btn of document.querySelectorAll('[data-tab]'))btn.onclick=()=>codex(show,icon,btn.dataset.tab);
    for(const el of document.querySelectorAll('[data-mini]'))BoardArt.guardianPortrait(el,el.dataset.mini);
    $('dialog').scrollTop=0;
  }
  function records(show){
    show('战斗回放',profile.records.length?'<p>最近六局保存在本浏览器，可从高光前 3 秒开始。</p>'+profile.records.map((item,i)=>
      '<div class="record"><strong>'+item.title+'</strong><small>'+item.date+'</small><div><button data-record="'+i+'" '+(!item.replay?'disabled':'')+'>从头播放</button> '+
      item.highlights.filter(h=>h.side===item.side).slice(-2).map(h=>'<button data-record="'+i+'" data-at="'+h.frame+'">'+h.text+'</button>').join(' ')+'</div></div>').join(''):'<p>完成一局后，这里可以回看完整战斗。</p>');
    for(const b of document.querySelectorAll('[data-record]'))b.onclick=()=>play(show,profile.records[b.dataset.record],Math.max(0,(+b.dataset.at||0)-180));
  }
  function play(show,item,start=0){
    const r=item.replay;
    if(!r||r.version!==1)return show('战斗回放','<p>此局录像暂不可用。</p>');
    show(item.title,'<canvas id="film" width="1040" height="550"></canvas><div id="filmBar"><button id="play">暂停</button><button id="fast">× 2</button><input id="seek" type="range" min="0" max="'+r.frames+'" value="0" aria-label="回放进度"><button id="back">返回</button></div><div id="filmState"></div>');
    const canvas=$('film'),ctx=canvas.getContext('2d'), slider=$('seek');
    let g,index,frame,speed=2,running=true,last=performance.now(),carry=0;
    function seek(to){
      if(!g||to<frame){g=new Engine.Game(r.opening,r.options);frame=index=0;}
      while(frame<to){
        while(index<r.actions.length&&r.actions[index][0]<=frame){
          const [,side,action]=r.actions[index++];g.command(side,action);
        }
        g.stepTime(1/60);frame++;
      }
      if(frame>=r.frames){running=false;$('play').textContent='重播';}
      const s=g.state;
      slider.value=frame;
      BoardArt.draw(ctx,s,null);
      $('filmState').textContent='第 '+s.wave+' 波 · '+Math.floor(frame/60)+' / '+Math.floor(r.frames/60)+' 秒　'+s.players.map((p,i)=>(i?'右':'左')+'关 '+p.hp+' · '+p.kills+' 击杀').join('　')+(frame===r.frames?'　'+item.title.split(' · ').at(-1):'');
    }
    $('play').onclick=()=>{if(frame===r.frames)seek(0);running=!running;$('play').textContent=running?'暂停':'继续';};
    $('back').onclick=()=>records(show);
    $('fast').onclick=()=>{speed=speed===8?1:speed*2;$('fast').textContent='× '+speed;};
    slider.oninput=()=>{seek(+slider.value);$('play').textContent=frame===r.frames?'重播':running?'暂停':'继续';};
    seek(Math.min(r.frames,Math.max(1,start)));
    function loop(now){
      if(!canvas.isConnected||!$('dialog').open)return;
      if(running){
        carry+=Math.min(200,now-last)*.06*speed;
        const n=Math.floor(carry);carry-=n;
        if(n>0)seek(Math.min(r.frames,frame+n));
      }
      last=now;requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }
  let audio,prev=-1,prevAttack=0;
  function init(){
    if(!profile.sound||!globalThis.AudioContext)return;
    try{audio??=new AudioContext();if(audio.state==='suspended')audio.resume().catch(()=>{});}catch{}
  }
  function note(f,duration=.18,delay=0,gain=.025,kind='sine'){
    if(!profile.sound||!audio)return;
    const tone=audio.createOscillator(), amp=audio.createGain(),at=audio.currentTime+delay;
    tone.type=kind;tone.frequency.setValueAtTime(f,at);tone.frequency.exponentialRampToValueAtTime(f*.96,at+duration);
    amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(gain,at+.008);amp.gain.exponentialRampToValueAtTime(.0001,at+duration);
    tone.connect(amp).connect(audio.destination);tone.start(at);tone.stop(at+duration+.01);
  }
  function music(s){
    if(s.time<prev){prev=-1;prevAttack=0;}
    for(const f of s.effects){
      if(f.at<=prev)continue;
      if(f.kind==='boss') [130,98,65].forEach((n,i)=>note(n,.58,.19*i,.047,'triangle'));
      if(['awaken','merge','cast'].includes(f.kind)) [523,659,784,1046].slice(0,f.kind==='merge'?2:4).forEach((n,i)=>note(n,.36,.067*i));
      if(f.kind==='leak')note(90,.35,0,.055,'triangle');
      if(f.kind==='attack' && f.at>prevAttack+.22){
        prevAttack=f.at;
        note(({bell:330,bow:880,hammer:140,seal:990,spear:230})[f.type],f.type==='bell'?.62:.12,0,.012,'triangle');
      }
    }
    prev=s.time;
  }
  function toggle(){
    $('sound').textContent=profile.sound?'音效开':'音效关';$('mute').textContent=profile.sound?'静音':'开声';
  }
  $('sound').onclick=$('mute').onclick=()=>{profile.sound=!profile.sound;toggle();save();init();note(880);};
  toggle();
  document.addEventListener('pointerdown',init);
  window.Journey={profile,save,day,newGame,record,progress,codex,records,play,music,note};
})();
