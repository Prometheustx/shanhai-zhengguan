(() => {
  'use strict';
  const R=Rules, $=id=>document.getElementById(id);
  const board=$('board'), c=$('map').getContext('2d'), dialog=$('dialog'), body=$('dialogBody');
  const mark=$('dragMark');
  const names=['左关','右关'];
  const iconGrids={
    enemy:{ids:Object.keys(R.enemies),columns:5},
    relic:{ids:Object.keys(R.relics),columns:3},
    spirit:{ids:Object.keys(R.spirits),columns:5}
  };
  function icon(family,id) {
    if(family==='enemy' && ['qiongqi','taowu'].includes(id))return '<span class="myth-art siege-art" style="background-position:0 '+(id==='taowu'?100:0)+'%"></span>';
    const {ids,columns}=iconGrids[family], index=ids.indexOf(id);
    const x=index%columns/(columns-1)*100, y=Math.floor(index/columns)*100;
    return '<span class="myth-art '+family+'-art" aria-hidden="true" style="background-position:'+x+'% '+y+'%"></span>';
  }
  let game=new Engine.Game(undefined,{npc:true}), s=game.state, side=0, session=null, online=[false,false], restart=[false,false];
  let picked=null, from=null, hover=null, targeting=null, drag=null, lastUI='', lastSlots='', last=performance.now(), acc=0;
  let chosenHero=R.defaultHero, confirming=false, lobbyError='', snapshotAt=last;
  let mode='story',difficulty='normal',lockMode=false,offerWave=-1,summary=null;
  const J=Journey;
  const inventory=p=>[...p.shop,p.bag[0]];
  const protectedAt=i=>s.players[1-side].ward?.slot===i;
  for(const b of document.querySelectorAll('[data-mode],[data-diff]')) b.onclick=()=>{
    if(session||s.phase!=='lobby')return;
    if(b.dataset.mode)mode=b.dataset.mode;
    if(b.dataset.diff)difficulty=b.dataset.diff;
    reset();
  };
  $('codex').onclick=()=>J.codex(show,icon);
  $('progress').onclick=()=>J.progress(show,()=>lastUI='');
  $('records').onclick=()=>J.records(show);
  $('guide').onclick=()=>$('help').click();
  function lockCard(card){
    lockMode=false;from=targeting=picked=null;
    command({kind:'lock',card,revision:s.players[side].shopRevision});
  }
  $('lock').onclick=()=>{
    if(picked!=null&&picked<4)return lockCard(picked);
    if(s.players[side].locked!=null)return lockCard(s.players[side].locked);
    lockMode=!lockMode;targeting=from=picked=null;
    msg(lockMode?'点选一张灵器，换货时保留这张。':'已取消锁牌。');
  };
  $('ward').onclick=()=>{
    lockMode=false;picked=from=null;targeting=targeting?.kind==='ward'?null:{kind:'ward'};
    msg(targeting?'选中己方一或二阶灵器，花 6 灵气防止被夺，持续 10 秒。':'已取消。');
  };
  $('lure').onclick=()=>{
    lockMode=false;picked=from=null;targeting=targeting?.kind==='lure'?null:{kind:'lure'};
    msg(targeting?'点己方一或二阶灵器设伏。被夺时返 6 灵气，延迟对手开火。':'已取消诱阵。');
  };
  $('bag').onclick=()=>{
    const p=s.players[side];
    if(p.counter)return command({kind:'counter'});
    if(!p.bag.length)return;
    lockMode=false;targeting=from=null;picked=picked===4?null:4;
    msg(picked==null?'收起行囊。':'点选阵台部署'+R.towers[p.bag[0]].name+'。');
  };
  $('bag').onpointerdown=e=>{
    const p=s.players[side];
    if(p.bag.length&&!p.counter)beginDrag(e,{kind:'place',card:4,type:p.bag[0],revision:p.shopRevision});
  };
  function blessings(){
    const p=s.players[side], choosing=p.offers.length>0;
    const list=choosing?p.offers:p.blessings;
    show(choosing?'天赐机缘 · 三选一':'本局赐福',
      (choosing?'<p id="blessTime"></p>':'<p>守过第三、六、九波获得赐福。行囊按顺序取用，装满四件后多余灵器折为 3 灵气。</p>')+
      '<div class="blessings">'+list.map(k=>'<button data-gift="'+k+'" '+(choosing?'':'disabled')+'><i>'+R.blessings[k].glyph+'</i><strong>'+R.blessings[k].name+'</strong><span>'+R.blessings[k].desc+'</span></button>').join('')+'</div>');
    for(const b of body.querySelectorAll('[data-gift]'))b.onclick=async()=>{
      if(await command({kind:'bless',blessing:b.dataset.gift}))dialog.close();
    };
    lastUI='';
  }
  $('bless').onclick=blessings;
  const tiers=score=>score>=1250?'天尊':score>=1150?'真仙':score>=1050?'金丹':score>=950?'筑基':'炼气';
  $('rank').onclick=async()=>{
    if(session)return;
    if(location.protocol==='file:')return show('排位 · 同服匹配','<p>双击游戏目录里的「联机启动.cmd」，用打开的页面进入排位。两人需要连接同一台服务器，积分榜按服务器保存。</p>');
    show('争印排位','<p>正在读取本月战绩…</p>');
    try{
      const data=await post('ladder',{id:J.profile.id});
      if(!dialog.open||session)return;
      show('争印排位 · '+data.season,
        '<div class="season-strip">'+data.me.name+'　'+tiers(data.me.points)+' · '+data.me.points+' 分　'+(data.rank?'第 '+data.rank+' 名':'未定名次')+'</div>'+
        '<p>同服真人对战，双方连接后 45 秒自动确认。固定一倍速，离开或断线超过 45 秒判负。</p><button id="queue">开始匹配</button> <span id="queueInfo"></span><h3>本月榜单</h3>'+
        (data.list.map((m,i)=>'<div class="ladder"><b>'+(i+1)+'</b><span>'+m.name+'</span><span>'+m.wins+' 胜</span><strong>'+tiers(m.points)+' · '+m.points+'</strong></div>').join('')||'<p>本月还没有已结算的排位赛。</p>'));
      const btn=$('queue'),note=$('queueInfo');
      let active=false;
      const cancel=async()=>{
        if(!active)return;
        active=false;
        try{const info=await post('rank',{id:J.profile.id,cancel:true});if(info.room&&!session)connect(info);}catch{}
      };
      dialog.addEventListener('close',cancel,{once:true});
      btn.onclick=async()=>{
        if(active)return;
        active=btn.disabled=true;btn.textContent='匹配中';
        const start=Date.now();
        while(active && dialog.open && btn.isConnected){
          try{
            const info=await post('rank',{id:J.profile.id});
            if(info.room){active=false;if(!session)connect(info);return;}
            note.textContent='等待对手 · '+Math.round((Date.now()-start)/1000)+' 秒，关闭可取消';
          }catch(err){note.textContent=err.message;active=btn.disabled=false;btn.textContent='重新匹配';return;}
          await new Promise(r=>setTimeout(r,1200));
        }
      };
    }catch(err){body.textContent=err.message;}
  };
  function resultScreen(){
    if(summary)return;
    if(dialog.open)dialog.close();
    const w=s.result.winner,champ=s.players[w??side],p=s.players[side],rating=s.ratings?.[side];
    const view=$('verdict'), reason=s.result.reason;
    $('cue').hidden=true; $('omen').hidden=true;
    $('msg').textContent='本局结束 · 可在战斗回放中查看夺阵与首领战。';$('msg').classList.remove('error');
    const top=Object.entries(p.damage).sort((a,b)=>b[1]-a[1])[0];
    const lead=top?R.towers[top[0]].name+' · '+Math.round(top[1])+' 伤害':'暂无输出';
    summary=J.record(s,side,session?null:game.replay());
    const item=summary.item;
    const high=item.highlights.filter(h=>h.side===side).at(-1);
    const title=w==null?'双关共同落印':names[w]+' · '+R.heroes[champ.hero].name+' 执掌封印';
    const win=w===side,other=s.players[1-side];
    const cause=reason==='forfeit'?'对局提前结束':p.hp!==other.hp?'守护值较高的一方获胜':reason==='broken'?'双方同时失守':p.bounty===other.bounty?'守护值与击杀灵气均相同':'守护值相同，按击杀灵气判胜';
    const phrases={jingwei:'衔石不息，沧海可平。',houyi:'一矢定山河。',nuwa:'山河无恙，众生安宁。',kuafu:'今日，我追上了太阳。',shennong:'百草又逢春。',dayu:'江河归海，苍生得安。',lei:'雷霆既止，云开天青。',changxi:'明月照归途。'};
    view.innerHTML='<div class="champion skin-'+champ.skin+'"></div><div class="result-copy"><div class="eyebrow">'+R.modes[s.mode]+' · '+(reason==='broken'?'镇关失守':reason==='forfeit'?'一方离场':'妖潮散尽')+'</div>'+
      '<div class="result">'+(w==null?'平局':win?'争印成功':'惜败')+'</div><strong>'+title+'</strong><p>'+(w==null?'共守山河。':phrases[champ.hero])+'</p>'+
      '<div class="result-line"><b>'+cause+'</b><div class="scores">'+[p,other].map((x,i)=>'<span>'+(i?'对方':'我方')+'　守护 '+x.hp+'</span><span>'+x.kills+' 击杀</span><span>'+x.steals+' 夺阵</span><span>'+x.bounty+' 灵气</span>').join('')+'</div>主力灵器　'+lead+'<br>'+
      (rating?tiers(rating.points)+' '+rating.points+' 分（'+(rating.delta>=0?'+':'')+rating.delta+'）'+(s.unsaved?' · 暂未存盘':''):'修为 +'+summary.earned)+(high?'　'+high.text:'')+'</div>'+
      '<div class="outcome"><button id="again">'+(session?'返回大厅':'再来一局')+'</button><button id="watch">回放</button></div></div>';
    BoardArt.guardianPortrait(view.firstChild,champ.hero);
    $('again').onclick=async()=>{
      if(!session)return reset();
      const prev=session;
      try{await post('leave',{room:prev.room,token:prev.token});}catch{}
      if(session===prev)disconnect('已离开房间。');
    };
    const watch=$('watch');
    watch.onclick=()=>J.play(show,item,high?Math.max(0,high.frame-180):0);
    if(session){
      watch.disabled=true;
      post('replay',{room:session.room,token:session.token}).then(r=>{
        item.replay=r;J.save();watch.disabled=!r.frames;
      }).catch(()=>watch.textContent='回放不可用');
    }
    (win?[392,523,659,784,1046]:[392,330,294]).forEach((n,i)=>J.note(n,.7,.14*i,.041));
  }
  const slotButtons=R.board.slots.map(slot=>{
    const btn=document.createElement('button');
    btn.type='button';btn.className='slot';btn.dataset.slot=slot.id;
    btn.style.left=100*slot.x/R.board.W+'%';btn.style.top=100*slot.y/R.board.H+'%';
    $('slots').append(btn);
    btn.addEventListener('click',()=>onSlot(slot.id));
    btn.addEventListener('pointerenter',()=>hover=slot.id);
    btn.addEventListener('pointerleave',()=>{if(hover===slot.id) hover=null;});
    btn.addEventListener('pointerdown',e=>{
      if(targeting || s.towers[slot.id]?.owner!==side) return;
      beginDrag(e,{kind:'merge',slot:slot.id,type:s.towers[slot.id].type});
    });
    return btn;
  });
  for(const [i,name] of names.entries()){
    $('player'+i).innerHTML='<div class="identity"><span class="crest"></span><div><strong>'+name+' · '+(i+1)+'P</strong><small></small></div></div><div class="player-values"><div class="wealth"><span class="qi-icon" aria-hidden="true">✧</span><span>灵气</span><b></b></div><div class="hp"><span class="heart-icon" aria-hidden="true">♥</span><span>守护值</span><b class="hp-num"></b></div></div><button type="button" class="ready"></button>';
    $('player'+i).querySelector('.ready').onclick=()=>command({kind:'ready'},i);
  }
  const cards=Array.from({length:R.shop.size},(_,card)=>{
    const b=document.createElement('button');
    b.type='button';b.className='card';
    b.onclick=()=>{if(lockMode)return lockCard(card);const type=s.players[side].shop[card];if(!type)return;from=null;picked=card;targeting=null;msg('把'+R.towers[type].name+'拖到空阵台，或点选空阵台。');};
    b.onpointerdown=e=>{if(lockMode)return;const p=s.players[side],type=p.shop[card];if(type)beginDrag(e,{kind:'place',type,card,revision:p.shopRevision});};
    $('cards').append(b);
    return b;
  });
  const heroCards=Object.entries(R.heroes).map(([id,h])=>{
    const card=document.createElement('button');
    card.type='button';
    card.className='hero-card';
    card.dataset.hero=id;
    card.title=h.desc;
    card.innerHTML='<span class="hero-art" aria-hidden="true"></span><strong>'+h.name+'</strong><small>'+h.skill+'</small>';
    BoardArt.guardianPortrait(card.firstElementChild,id);
    card.onclick=()=>{if(!confirming){J.note(659,.13);chosenHero=id;lobbyError='';}};
    $('heroGrid').append(card);
    return card;
  });
  $('confirmHero').onclick=async()=>{
    if(confirming || s.phase!=='lobby' || s.players[side].heroConfirmed) return;
    const current=session;
    hintUntil=0;lastCounter=null;
    confirming=true;lobbyError='';
    const selected=await command({kind:'hero',hero:chosenHero,skin:J.profile.skin});
    if(session!==current) return;
    const confirmed=selected && await command({kind:'confirmHero'});
    if(session===current && (!confirmed || !session)) confirming=false;
  };
  $('refresh').onclick=()=>{clearDrag();picked=null;command({kind:'refreshShop'});};
  $('pause').onclick=()=>{clearDrag();command({kind:'pause'});};
  $('speed').onclick=()=>command({kind:'speed',value:s.speed===1?2:1});
  $('skill').onclick=()=>{
    const p=s.players[side], h=R.heroes[p.hero];
    if(!h.radius) return command({kind:'skill'});
    from=null;targeting=targeting?.kind==='skill'?null:{kind:'skill'};
    msg(targeting?'点选地图施放'+h.skill+'，再点技能可取消。':'已取消施放。');
  };
  const relicOpen=()=>s.wave>=R.relicWave || (s.wave===R.relicWave-1 && s.phase==='prepare');
  $('relic').onclick=()=>{
    const p=s.players[side];
    show('神器 · '+names[side],'<p>每人选定一件。塔上神器可免费换装，合成后随塔升阶，被夺阵时回到原主。女娲石直接守护镇关。</p><div class="choices"></div>');
    for(const [key,a] of Object.entries(R.relics)){
      const b=document.createElement('button');b.type='button';b.className='choice';
      b.innerHTML=icon('relic',key)+'<span><strong>'+a.name+' · '+(p.relic?.kind===key?'已购':'灵气 '+R.relicCost)+'</strong>'+a.desc+'</span>';
      b.disabled=!!p.relic && (p.relic.kind!==key || a.gate);
      b.onclick=()=>{
        dialog.close();from=null;targeting=null;
        if(a.gate) return command({kind:'relic',relic:key});
        targeting={kind:'relic',relic:key};msg('请选择'+names[side]+'的一座防守单位佩戴'+a.name+'。');
      };
      body.querySelector('.choices').append(b);
    }
  };
  $('spirit').onclick=()=>{
    show('灵兽 · '+names[side],'<p>选定一只灵兽，随后自动助阵。阵区型灵兽可以安置在地图任意阵位。</p><div class="choices"></div>');
    for (const [key,spirit] of Object.entries(R.spirits)) {
      const button=document.createElement('button');
      button.type='button';button.className='choice';
      button.innerHTML=icon('spirit',key)+'<span><strong>'+spirit.name+'</strong>'+spirit.desc+'</span>';
      button.onclick=()=>{
        dialog.close();from=null;targeting=null;
        if(!spirit.anchor) return command({kind:'spirit',spirit:key});
        targeting={kind:'spirit',spirit:key};msg('选择地图上的一个阵位安置'+spirit.name+'。');
      };
      body.querySelector('.choices').append(button);
    }
  };
  let toastTimer,hintUntil=0,lastCounter=null;
  function msg(message,error=false){
    hintUntil=performance.now()+2700; $('msg').textContent=message;$('msg').classList.toggle('error',error);
    if(error||targeting||lockMode||actionNotice(message)){
      $('cue').textContent=message;$('cue').hidden=false;
      clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('cue').hidden=true,2300);
    }
  }
  function actionNotice(text){return /诱阵|反制|护阵|阵位|成功/.test(text);}
  function show(title,html){
    clearDrag();
    $('dialogTitle').textContent=title;body.innerHTML=html;
    if(!dialog.open) dialog.showModal();
  }
  $('closeDialog').onclick=()=>dialog.close();
  const displayedWave=()=>Math.max(0,s.wave-(s.phase==='prepare'?0:1));
  $('waveDetails').onclick=()=>{
    const index=displayedWave(), wave=R.waveAt(index), counts=new Map();
    for(const [type,count] of wave.groups) counts.set(type,(counts.get(type)||0)+count);
    const enemies=[...counts].map(([type,count])=>{
      const enemy=R.enemies[type];
      return '<li class="wave-enemy">'+icon('enemy',type)+'<span><strong>'+enemy.name+' × '+count+'</strong>　'+enemy.desc+' · 每只 '+enemy.reward+' 灵气</span></li>';
    }).join('');
    show('第 '+(index+1)+' 波 · '+wave.name,
      '<p>本波生命强化倍率 '+wave.healthScale.toFixed(2)+' 倍。</p><ul>'+enemies+'</ul>');
  };
  $('help').onclick=()=>show('回龙谷 · 对战规则',
    '<ol><li>妖潮从北面的魔界裂隙涌出，两次分流汇合，最后各自穿过南边的河谷关口。本地对局的右关由 NPC 操控。</li><li>商店单位免费取用，拖到空阵台召唤，或拖到同种一级塔上合成并夺取。刷新消耗灵气。</li><li>妖物脚下的箭头表示目标关口。击杀灵气归最后一击的塔主。受伤时显出裂纹，重伤时色泽变黯、动作变沉。</li><li>首波可点就绪提前开战，也会在 20 秒后自动开始。后续各波自动开始。点击波次标题查看妖物阵容和击杀灵气。</li><li>锁牌后点一张灵器，换货时保留它。花 6 灵气护阵 10 秒。被夺后 8 秒内点反制，行囊会补回一张同类一级灵器，每波还可以免费设一次隐蔽诱阵，灵器被夺后返 6 灵气，并使该塔进入至少 4 秒的攻击冷却。</li><li>第三波可选灵兽和神器。灵器升至三阶觉醒。第三、六、九波结束时三选一赐福，逾时默认第一项。</li><li>第六波穷奇蓄力疾扑，第九波梼杌周期架盾，第十二波饕餮吞食小妖。守护值归零即负，双方守到最后比守护值，再比击杀灵气。</li></ol>');
  function reset(){
    clearDrag();
    game=J.newGame(mode,difficulty);s=game.state;offerWave=-1;summary=null;lockMode=false;side=0;picked=null;from=null;targeting=null;lastUI='';lastSlots='';
    confirming=false;lobbyError='';
    $('cue').hidden=true;
    msg('拖动单位，修饰空阵台。');
  }
  $('restart').onclick=()=>{
    if(session && s.mode==='ranked')return $('room').click();
    if(session) return command({kind:'restart'});
    if(s.wave===0 && s.towers.every(t=>!t) || s.phase==='over') return reset();
    show('重开对局','<p>将清空本局阵位和进度。</p><button id="confirmRestart" type="button">开始新一局</button>');
    $('confirmRestart').onclick=()=>{dialog.close();reset();};
  };
  async function post(path,payload){
    const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const data=await res.json();
    if(!res.ok) throw Error(data.error||'房间请求失败。');
    return data;
  }
  function disconnect(note){
    session?.source?.close();session=null;online=[false,false];restart=[false,false];reset();msg(note);
    if(dialog.open) dialog.close();
  }
  function connect(info){
    const credentials={room:info.room,token:info.token,side:info.side};
    summary=null;offerWave=-1;picked=null;lockMode=false;side=info.side;s=info.state;online=info.online;restart=info.restart;from=null;targeting=null;lastUI='';
    snapshotAt=performance.now();
    chosenHero=s.players[side].hero;confirming=false;lobbyError='';
    const source=new EventSource('/api/events?'+new URLSearchParams({room:info.room,token:info.token}));
    session={...credentials,source};
    source.onmessage=e=>{
      if(session?.source!==source) return;
      const data=JSON.parse(e.data);
      if(data.state.wave<s.wave){from=null;targeting=null;picked=null;}
      if(data.state.phase==='lobby' && s.phase!=='lobby') {
        summary=null;offerWave=-1;lockMode=false;chosenHero=data.state.players[side].hero;confirming=false;lobbyError='';
      }
      if(data.state.players[side].heroConfirmed) confirming=false;
      snapshotAt=performance.now();
      s=data.state;online=data.online;restart=data.restart;
    };
    source.onerror=()=>{
      if(session?.source!==source) return;
      if(source.readyState===EventSource.CLOSED) return disconnect('房间连接已关闭，已返回本地。');
      online=[false,false];msg('连接中断，正在自动重连。',true);
    };
    source.onopen=()=>{if(session?.source===source) msg('房间 '+info.room+' · 你的席位是'+names[side]+'。');};
    source.addEventListener('ended',()=>{if(session?.source===source) disconnect('房间已关闭。');});
    dialog.close();
  }
  $('room').onclick=$('lobbyRoom').onclick=()=>{
    if(location.protocol==='file:'){
      show('联机房间','<p>在游戏目录内运行 <code>node server.js</code>，再打开 <code>http://localhost:8787</code>。两台电脑对战时，另一位用主机的局域网 IP 和相同端口打开页面。</p>');return;
    }
    if(session){
      show('房间 · '+session.room,(s.mode==='ranked'?'<p>排位中途退出判负。</p>':'<p>分享房间号，另一位玩家可在本页面选择加入。退出会关闭房间。</p>')+'<button type="button" id="leaveRoom">退出房间</button>');
      $('leaveRoom').onclick=async()=>{
        const current=session;
        try{await post('leave',{room:current.room,token:current.token});if(session===current) disconnect('已退出房间，返回本地。');}catch(e){msg(e.message,true);}
      };
      return;
    }
    show('联机房间','<p>创建一个房间，或输入对方的六位房间号。连接房间会切换到新的对局。</p><label for="roomCode">房间号</label><input id="roomCode" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="例如 325476"><div class="room-controls"><button type="button" id="createRoom">创建房间</button><button type="button" id="joinRoom">加入房间</button></div><p role="status" id="roomStatus"></p>');
    const launch=async create=>{
      const code=$('roomCode').value.trim(), status=$('roomStatus');
      if(!create && !/^\d{6}$/.test(code)){status.textContent='请输入六位房间号。';return;}
      const buttons=[$('createRoom'),$('joinRoom')];
      buttons.forEach(b=>b.disabled=true);
      try{connect(await post(create?'create':'join',create?{}:{room:code}));}
      catch(e){status.textContent=e.message;buttons.forEach(b=>b.disabled=false);}
    };
    $('createRoom').onclick=()=>launch(true);$('joinRoom').onclick=()=>launch(false);
  };
  async function command(action,actor=side){
    const inLobby=s.phase==='lobby';
    const reportError=message=>{if(inLobby) lobbyError=message;else msg(message,true);};
    if(session && (actor!==side || !online[side])){reportError('等待房间连接。');return false;}
    const current=session;
    let result;
    try{result=current ? await post('action',{room:current.room,token:current.token,action}) : game.command(actor,action);}
    catch(e){if(session===current) reportError(e.message);return false;}
    if(session!==current) return false;
    if(!result.ok){reportError(result.error);return false;}
    if(action.kind==='merge') msg(names[actor]+(result.stolen?'夺下一座阵位，合成塔今后为该方获取灵气。':'完成合成，单位已升阶。'));
    if(action.kind==='place') {picked=null;msg(result.merged?(result.stolen?'夺取并升为二级。':'合成升为二级。'):names[actor]+'已召唤'+R.towers[result.type].name+'。');}
    if(action.kind==='lure')msg('已设诱阵，敌方看不到标记。本波结束时失效。');
    if(action.kind==='ward')msg('护阵已生效，10 秒内不能被夺。');
    if(action.kind==='counter')msg('反制成功，行囊已满时补偿折为 3 灵气。');
    if(action.kind==='lock')msg('已更新锁牌。');
    if(action.kind==='refreshShop') msg('商店已刷新。');
    if(action.kind==='hero') msg(names[actor]+'由'+R.heroes[action.hero].name+'守关。');
    if(action.kind==='skill') msg(names[actor]+'施放守关技。');
    if(action.kind==='relic') msg(names[actor]+'已装备'+R.relics[action.relic].name+'。');
    if(action.kind==='spirit') msg(R.spirits[action.spirit].name+'已为'+names[actor]+'助阵。');
    if(action.kind==='ready') msg(session?'已切换就绪状态。':'妖潮已开始。');
    if(action.kind==='restart') msg('双方同意即重开。');
    return true;
  }
  function validMerge(f,t){
    const a=s.towers[f], b=s.towers[t];
    return f!==t && !protectedAt(t) && a?.owner===side && b && a.type===b.type && a.level===b.level && a.level<R.maxLevel;
  }
  function onSlot(i){
    if(s.phase==='over') return;
    const t=s.towers[i];
    if(targeting?.kind==='lure'||targeting?.kind==='ward'||targeting?.kind==='relic'||targeting?.kind==='spirit'){
      const selection=targeting;
      command({...selection,to:i}).then(ok=>{if(ok && targeting===selection) targeting=null;});
      return;
    }
    if(from===i){from=null;return;}
    if(from!=null){
      const f=from;from=null;
      command({kind:'merge',from:f,to:i});return;
    }
    const shop=inventory(s.players[side]);
    if(picked!=null && shop[picked] && t && t.type===shop[picked] && t.level===1) {
      return command({kind:'place',card:picked,revision:s.players[side].shopRevision,to:i});
    }
    if(t?.owner===side){from=i;msg('选择同种同阶的目标塔，可夺取对手的阵位。');return;}
    if(t){msg('这是对手的塔。先选择自己同种同阶的塔，才能夺阵。',true);return;}
    const p=s.players[side];
    if(picked==null || !shop[picked]) return msg('请先选择商店中的单位。',true);
    command({kind:'place',card:picked,revision:p.shopRevision,to:i});
  }
  function position(e){
    const bounds=board.getBoundingClientRect();
    return {x:(e.clientX-bounds.left)/bounds.width*R.board.W,y:(e.clientY-bounds.top)/bounds.height*R.board.H};
  }
  let suppressPointerClick=false;
  document.addEventListener('pointerdown',()=>{suppressPointerClick=false;},true);
  function beginDrag(e,source){
    if(drag || e.button!==0 || !e.isPrimary || s.phase==='over') return;
    drag={...source,side,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,over:null,element:e.currentTarget,session};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function clearDrag(){
    if(!drag) return;
    const {element,id,moved}=drag;
    drag=null;mark.hidden=true;
    if(moved) {from=null;suppressPointerClick=true;}
    if(element.hasPointerCapture(id)) element.releasePointerCapture(id);
  }
  function slotAt(e){
    const button=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]');
    return button?Number(button.dataset.slot):null;
  }
  const canPlace=source=>s.phase!=='over' && s.phase!=='lobby' && !s.paused && (!session||online[side]) &&
    s.players[side].shopRevision===source.revision && inventory(s.players[side])[source.card]===source.type;
  const canPlaceOn=(source,t)=>!t || (t.type===source.type && t.level===1);
  document.addEventListener('pointermove',e=>{
    if(!drag || e.pointerId!==drag.id) return;
    if(!drag.moved && Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<6) return;
    if(!drag.moved){
      drag.moved=true;targeting=null;
      board.classList.remove('aim');
      from=drag.kind==='merge'?drag.slot:null;
      if(drag.kind==='place') picked=drag.card;
      if(drag.kind==='place') {
        const available=canPlace(drag);
        msg(available?'松手放置，或拖到同种一级塔上升级。':'货架已变化，请重新选择。',!available);
      }
      mark.hidden=false;mark.className='drag-mark item-art item-'+drag.type;
    }
    drag.over=slotAt(e);
    mark.style.left=e.clientX+'px';mark.style.top=(e.clientY-(e.pointerType==='touch'?18:0))+'px';
  });
  document.addEventListener('click',e=>{
    if(suppressPointerClick && e.detail>0){
      suppressPointerClick=false;e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  board.addEventListener('click',e=>{
    if(targeting?.kind==='skill'){
      const a=position(e);targeting=null;command({kind:'skill',...a});
    }
  },true);
  for (const name of ['pointerup','pointercancel','lostpointercapture']) document.addEventListener(name,e=>{
    if(!drag || drag.id!==e.pointerId) return;
    const d=drag;
    clearDrag();
    if(!d.moved || name!=='pointerup' || d.side!==side || d.session!==session) return;
    const to=slotAt(e);
    if(to==null) return msg(d.kind==='place'?'已取消修饰。':'拖到同种同阶的塔上才会合成。');
    if(d.kind==='place') command({kind:'place',card:d.card,revision:d.revision,to},d.side);
    else command({kind:'merge',from:d.slot,to},d.side);
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open){clearDrag();from=null;targeting=null;}});
  function renderUI(){
    const p=s.players[side], skillWait=Math.max(0,Math.ceil(p.cooldown-s.time)), hero=R.heroes[p.hero], relic=p.relic && R.relics[p.relic.kind];
    const remaining=s.preparationLeft==null?null:Math.ceil(s.preparationLeft);
    const key=JSON.stringify([s.phase,s.wave,s.paused,s.speed,remaining,s.players.map(x=>[x.hp,x.gold,x.kills,x.bounty,x.steals,x.ready,x.hero,x.heroConfirmed,x.shop,x.shopRevision,x.refreshCount,x.relic,x.spirit,x.locked,x.skin,x.bag,x.blessings,x.offers,x.lure?.slot,x.lureWave,x.ward?.slot,Math.ceil((x.ward?.until||0)-(x.ward?s.time:0)),Math.ceil((x.counter?.until||0)-(x.counter?s.time:0)),lockMode]),side,skillWait,picked,targeting?.kind,from,s.result,session?.room,online,restart,chosenHero,confirming,lobbyError]);
    if(s.phase==='battle'&&!s.paused&&!targeting&&!lockMode&&!drag&&performance.now()>hintUntil){
      const values=s.players.map(x=>x.bounty);
      const status='击杀灵气　左关 '+values[0]+'　·　右关 '+values[1]+'　　守护值相同时，击杀灵气多者胜';
      if($('msg').textContent!==status){$('msg').textContent=status;$('msg').classList.remove('error');}
    }
    if(!s.result && p.counter && p.counter.until!==lastCounter){
      lastCounter=p.counter.until;msg('对手夺走了'+R.towers[p.counter.type].name+'，点反制取回同类灵器！');
      J.note(262,.4,0,.05);
    }
    if(key!==lastUI){
      lastUI=key;
      const inLobby=s.phase==='lobby';
      $('lobby').hidden=!inLobby;
      document.querySelector('main').inert=inLobby;
      if(inLobby) {
        const id=p.heroConfirmed?p.hero:chosenHero, selected=R.heroes[id];
        const disabled=p.heroConfirmed || confirming || !!(session&&!online[side]);
        for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',b.dataset.mode===mode);
        for(const b of document.querySelectorAll('[data-diff]'))b.setAttribute('aria-pressed',b.dataset.diff===difficulty);
        $('modePick').hidden=!!session;$('difficulty').hidden=!!session||mode==='daily';
        $('rank').hidden=!!session;$('lobbyRoom').textContent=session?'退出房间':'好友约战';
        $('progress').textContent='赛季 · '+(1+Math.floor(J.profile.xp/100))+'级';
        for(const card of heroCards) {
          card.firstChild.className='hero-art skin-'+J.profile.skin;
          card.disabled=disabled;
          card.setAttribute('aria-pressed',card.dataset.hero===id);
        }
        $('heroSelection').textContent=selected.name+'　·　'+selected.skill+'　'+selected.cooldown+' 秒';
        $('heroDescription').innerHTML=selected.desc+'<br><b>天赋</b>　'+R.talents[id]+'。';
        $('confirmHero').disabled=disabled;
        $('confirmHero').textContent=p.heroConfirmed?'已确认':confirming?'确认中…':'确认出战　›';
        $('lobbyNote').textContent=session?(s.mode==='ranked'?'争印排位 · 45 秒自动确认':'好友约战')+'　你守'+names[side]:mode==='daily'?R.dailyRules[s.day%3]+' · 标准':mode==='endless'?'无尽妖潮 · 逐波增强':'选一位守关人，挑战右关 NPC';
        $('lobbyStatus').textContent=lobbyError || (session
          ? '房间 '+session.room+' · '+(!online.every(Boolean)?'等待另一位玩家连接':s.players[1-side].heroConfirmed?'对方已确认':'等待对方确认')
          : '');
      }
      const index=displayedWave(), wave=R.waveAt(index);
      const boss=wave.groups.find(([type])=>R.enemies[type].boss)?.[0];
      $('omen').hidden=!(s.phase==='prepare'&&boss);
      if(boss)$('omen').textContent=R.enemies[boss].name+'将至　'+R.enemies[boss].desc.split(' · ')[1];
      $('waveNum').textContent='第 '+(index+1)+(s.mode==='endless'?' / ∞':' / '+R.waves.length)+' 波';
      $('waveName').textContent=wave.name;
      $('waveDetails').setAttribute('aria-label','查看第 '+(index+1)+' 波 · '+wave.name+'的妖物阵容');
      $('waveHint').textContent=s.phase==='over'?'本局结束':session&&!online.every(Boolean)?(s.phase==='battle'?'暂停 · 等待重连':'等待另一席位'):s.paused?'已暂停':s.phase==='battle'?'妖潮来袭':s.phase==='prepare'?remaining+' 秒后开战':'选择守关人';
      $('mode').textContent=session?'房间 '+session.room:'单人 · NPC';
      $('pause').parentNode.hidden=s.mode==='ranked';
      $('pause').disabled=s.phase==='lobby'||s.phase==='over'||!!(session&&!online.every(Boolean));
      $('speed').disabled=s.phase==='lobby'||s.phase==='over'||!!(session&&!online.every(Boolean));
      $('pause').setAttribute('aria-label',s.paused?'继续':'暂停');
      $('pause').title=s.paused?'继续':'暂停';
      $('pause').firstElementChild.textContent=s.paused?'▶':'Ⅱ';
      $('speed').querySelector('.speed-value').textContent='×'+s.speed;
      $('pauseIndicator').hidden=!s.paused;
      $('restart').hidden=s.mode==='ranked';
      $('restart').textContent=session && restart[side]?'已同意重开':'重开';
      for(const [i,x] of s.players.entries()){
        const el=$('player'+i), h=R.heroes[x.hero], ready=el.querySelector('.ready');
        el.querySelector('.identity strong').textContent=names[i]+(session&&side===i?' · 我':i===1&&!session?' · NPC':' · '+(i+1)+'P');
        el.querySelector('small').textContent=h.name+' · '+x.kills+' 击杀 · '+x.bounty+' 击杀灵气';
        el.querySelector('.wealth b').textContent=x.gold;el.querySelector('.hp-num').textContent=x.hp;
        BoardArt.guardianPortrait(el.querySelector('.crest'),x.hero,true);
        el.querySelector('.crest').className='crest skin-'+(x.skin||0);
        ready.hidden=(!session&&i===1)||s.wave>0;
        ready.disabled=s.paused||s.phase!=='prepare'||s.wave!==0||(session&&(side!==i||!online[side]));
        ready.textContent=s.phase==='battle'?'迎战中':s.phase==='over'?'已结算':x.ready?'已就绪':'就绪';
        ready.setAttribute('aria-label',names[i]+ready.textContent);ready.setAttribute('aria-pressed',x.ready);
      }
      $('activeSide').textContent=names[side]+' · '+(side+1)+'P';
      $('selectedTitle').textContent=lockMode?'点选要锁的牌':targeting?.kind==='lure'?'点选诱阵灵器':targeting?.kind==='ward'?'点选己方灵器':targeting?.kind==='spirit'?'选择灵兽阵区':targeting?.kind==='relic'?'选择佩戴单位':targeting?.kind==='skill'?'选择施法位置':from!=null?'选择合成目标':session?names[side]+' · 灵台商店':'灵台商店';
      cards.forEach((btn,i)=>{
        const type=p.shop[i],t=R.towers[type];
        btn.disabled=!t || s.paused || s.phase==='over' || s.phase==='lobby';
        btn.setAttribute('aria-pressed',i===picked&&from==null&&!targeting&&!!t);
        btn.title=t?t.desc+'  三阶觉醒 · '+R.awaken[type].join(' '):'已取用';
        btn.classList.toggle('locked',p.locked===i);
        btn.dataset.unit=type||'';
        btn.innerHTML=t?'<span class="item-art item-'+type+'" aria-hidden="true"></span><span><strong>'+t.name+'</strong><small>'+t.role+'</small></span><b>'+(p.locked===i?'锁定':'免费')+'</b>':'<span class="empty-card">已取用</span>';
      });
      const cost=R.refreshPrice(p),inactive=s.phase==='over'||s.paused||inLobby;
      $('lock').textContent=lockMode?'取消':p.locked!=null?'解锁':'锁牌';
      $('lock').disabled=inactive||!p.shop.some(Boolean);
      $('ward').textContent=p.ward?'护 '+Math.ceil(p.ward.until-s.time)+'秒':'护阵 6';
      $('ward').disabled=inactive||!!p.ward||p.gold<R.guardCost;
      $('lure').disabled=inactive||p.lureWave===s.wave+(s.phase==='prepare'?1:0);
      $('lure').classList.toggle('notify',targeting?.kind==='lure');
      $('lure').title='每波一次，被夺返 6 灵气并延迟对方开火。';
      $('bag').textContent=p.counter?'反制 '+Math.ceil(p.counter.until-s.time):p.bag.length?R.towers[p.bag[0]].glyph+' ×'+p.bag.length:'行囊';
      $('bag').disabled=inactive||(!p.counter&&!p.bag.length);
      $('bag').title=p.bag.map(k=>R.towers[k].name).join(' · ')||'被夺时在此反制';
      $('bag').classList.toggle('notify',!!p.counter);
      $('lock').classList.toggle('notify',lockMode);
      $('ward').classList.toggle('notify',targeting?.kind==='ward');
      $('bag').setAttribute('aria-pressed',picked===4);
      $('bless').disabled=!!s.result;
      $('bless').textContent=p.offers.length?'三选一':p.blessings.length?'赐福 '+p.blessings.length:'赐福';
      $('bless').classList.toggle('notify',!!p.offers.length);
      if(p.offers.length && offerWave!==s.wave && !s.paused && !s.result){
        offerWave=s.wave;blessings();
      }
      if(targeting?.kind==='lure'&&$('lure').disabled)targeting=null;
      if(dialog.open && $('blessTime')){
        if(!p.offers.length)dialog.close();
        else $('blessTime').textContent=remaining+' 秒后自动选第一项，本次效果持续至本局结束。';
      }
      $('refresh').textContent='换一批 · '+cost+' 灵气';
      $('refresh').disabled=s.paused||s.phase==='over'||s.phase==='lobby'||p.gold<cost||!!(session&&!online[side]);
      $('skill').textContent=hero.skill+(skillWait?' · '+skillWait+'秒':'');$('skill').title=hero.desc;
      $('skill').disabled=s.paused||s.phase!=='battle'||skillWait>0;
      $('relic').disabled=s.paused||!relicOpen()||s.phase==='over';
      $('spirit').disabled=s.paused||!relicOpen()||s.phase!=='prepare'||!!p.spirit;
      $('spirit').innerHTML=icon('spirit',p.spirit?.kind||'xuanwu')+(p.spirit?R.spirits[p.spirit.kind].name:'灵兽');
      $('relic').innerHTML=icon('relic',p.relic?.kind||'qin')+'神器';
      $('relicNote').textContent=relic ? relic.name+(relic.gate?' · 镇关':p.relic.slot==null?' · 待佩戴':' · '+R.board.slots[p.relic.slot].label) : relicOpen()?('神器 '+R.relicCost+' 灵气'):'第二波后开启灵兽与神器';
      $('verdict').hidden=!s.result;
      if(s.result)resultScreen();
      board.classList.toggle('aim',targeting?.kind==='skill');
      board.classList.toggle('choosing-spirit',targeting?.kind==='spirit');
    }
    const placement=drag?.moved&&drag.kind==='place'&&canPlace(drag);
    const dropSlot=drag?.moved?drag.over:null;
    const skey=JSON.stringify([s.towers.map(t=>t&&[t.owner,t.type,t.level]),s.players.map(p=>[p.relic,p.ward?.slot,p.lure?.slot]),from,side,placement,dropSlot,drag?.type,targeting?.kind]);
    if(skey!==lastSlots){
      lastSlots=skey;
      for(const pos of R.board.slots){
        const i=pos.id, btn=slotButtons[i], t=s.towers[i], a=t&&s.players[t.owner].relic;
        const r=a?.slot===i?R.relics[a.kind]:null;
        const label=pos.label+(t?' · '+names[t.owner]+' '+R.towers[t.type].name+' '+t.level+'级'+(r?' · '+r.name:''):' · 空阵台');
        btn.style.setProperty('--side',t?BoardArt.colors[t.owner]:'#b5aa82');btn.setAttribute('aria-label',label);btn.title=label;
        btn.classList.toggle('occupied',!!t);btn.classList.toggle('on',i===from);btn.classList.toggle('drop',from!=null&&!!validMerge(from,i));
        btn.classList.toggle('lure',p.lure?.slot===i);
        const choosing=targeting?.kind==='lure' && p.ward?.slot!==i || targeting?.kind==='ward'&&p.lure?.slot!==i;
        btn.classList.toggle('place-target',!!placement&&!protectedAt(i)&&canPlaceOn(drag,t)||choosing&&t?.owner===side&&t.level<3);
        btn.classList.toggle('place-hover',!!placement&&!protectedAt(i)&&canPlaceOn(drag,t)&&i===dropSlot);
      }
    }
  }
  function frame(now){
    const dt=Math.min(.2,(now-last)/1000);last=now;
    if(!session){
      acc+=dt;
      while(acc>=1/60){game.tick(1/60);acc-=1/60;}
    }
    renderUI();
    const pos=drag?.moved?drag.over:from??hover, t=s.towers[pos];
    const spec=R.towers[t?t.type:inventory(s.players[side])[picked]];
    const preview=pos!=null && !targeting && spec?.range ? {slot:pos,range:spec.range+(t?R.levels[t.level].range:0)} : null;
    const visualTime=s.time+(session && !s.paused && online.every(Boolean)?Math.max(0,Math.min(.05,(now-snapshotAt)/1000))*s.speed:0);
    if(s.phase!=='lobby'){BoardArt.draw(c,s,preview,visualTime);J.music(s);}
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
