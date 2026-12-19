(function (root) {
  "use strict";
  const W = 1040, H = 550, cx = W / 2;
  const mirror = ([x,y]) => [W-x,y];
  // The upper routes cross sides at the first confluence, then meet again above the gorge.
  const upper = [[cx,51],[cx,82],[514,91],[495,99],[463,105],[443,120],[438,134],
    [445,149],[466,159],[491,165],[509,175],[cx,186],[cx,199],[527,212],
    [551,219],[584,222],[626,220],[661,231],[686,251],[693,270],[682,288],
    [653,299],[607,302],[569,303],[544,308],[527,319],[cx,329]];
  const lower = [[cx,329],[cx,357],[510,370],[488,381],[457,389],[421,386],
    [380,388],[344,396],[319,411],[302,434],[280,458],[245,482],[209,497],[175,504]];
  const paths = [upper, upper.map(mirror)].map(branch =>
    [lower,lower.map(mirror)].map(tail => branch.concat(tail.slice(1))));
  const demonBoundary = 62;
  const slots = [[410,87],[342,101],[385,157],[303,178],[427,261],[253,234],
    [282,286],[294,341],[429,345],[389,438],[426,485],[229,414]].flatMap((p,i) =>
    [p,mirror(p)].map(([x,y],side) => ({ id:i*2+side, x,y, side, label:(side ? '右' : '左') + (i+1) })));
  const config = {
    board:{W,H,upper,lower,paths,slots,gates:[lower.at(-1),mirror(lower.at(-1))],mirror,demonBoundary},
    gold:20, waveGold:9, hp:12, maxLevel:3, relicWave:3, relicCost:34, defaultHero:'jingwei',
    firstPreparation:20, waveBreak:8, npcInterval:1.1,
    shop:{size:4,refreshBase:8,refreshStep:4},
    levels:[null,{damage:1,range:0,qi:2},{damage:1.72,range:10,qi:3},{damage:2.9,range:22,qi:5}],
    guardCost:6, guardDuration:10, counterWindow:8,
    blessings:{
      craft:{name:'天工造物',glyph:'造',desc:'每次刷新，多得一张免费灵器，存入行囊。'},
      fortune:{name:'财源广进',glyph:'鼎',desc:'神农鼎产气提高 50%，零头累计。'},
      thunder:{name:'雷神降世',glyph:'雷',desc:'五雷令与雷锤每第三击追加一次半伤雷震。'},
      volley:{name:'万箭归宗',glyph:'弓',desc:'逐日弓分出一支箭，对附近另一只妖物造成 45% 伤害。'},
      valor:{name:'背水一战',glyph:'勇',desc:'守护值降至 4 或以下时，伤害提高 35%。'},
      theft:{name:'偷天换日',glyph:'夺',desc:'每波首次夺阵时，行囊获得一张同类灵器。'},
      phoenix:{name:'浴火重生',glyph:'生',desc:'本局首次受到致命伤害时保留 1 点守护值。'},
      streak:{name:'以战养战',glyph:'战',desc:'每波每击杀 4 只妖物，额外获得 3 灵气。'},
      flame:{name:'燎原之火',glyph:'炎',desc:'灼烧提高 40%，火尖枪每次命中都有机会蔓延至附近目标。'}
    },
    talents:{
      jingwei:'衔石阵中和受减速的妖物额外承伤 18%',
      houyi:'对首领和精英伤害提高 15%',
      nuwa:'每守过两波修复 1 点守护值',
      kuafu:'击杀后全阵攻速提高 15%，持续 3 秒',
      shennong:'每次神农鼎炼化多得 1 灵气',
      dayu:'两处汇流点周围 125 范围内的塔增伤 13%',
      lei:'五雷令和雷锤每第四击向附近传导雷电',
      changxi:'每第三次刷新少花 6 灵气'
    },
    awaken:{
      bell:['天地肃静','命中后斩杀低于 18% 生命的普通妖物。'],
      cauldron:['万物化生','每三次炼化，行囊额外获得一张灵器。'],
      bow:['九日连珠','每第三击连射九箭，依次追击射程内的妖物。'],
      seal:['天雷正法','命中后留下雷域，间歇电击并定身。'],
      spear:['焚天煮海','每三次刺击在路面留下持续灼烧的火海。'],
      hammer:['山崩地裂','震退普通妖物，震中再爆发两次余震。']
    },
    difficulties:{easy:'入门',normal:'标准',hard:'斗法'},
    modes:{story:'回龙谷',daily:'每日秘境',endless:'无尽',ranked:'排位',friend:'好友约战'},
    dailyRules:['风行 · 妖物移速提高 12%','丰年 · 每波多得 5 灵气','灵涌 · 开局持有雷神降世'],
    towers:{
      bell:{name:'东皇钟',glyph:'钟',color:'#93ebbc',damage:82,range:112,interval:2.7,fxTime:.76,
        role:'单体重击',desc:'缓慢敲响古钟，以音震重创单只妖物。'},
      cauldron:{name:'神农鼎',glyph:'鼎',color:'#cc9aff',income:true,interval:7,fxTime:1.12,
        role:'炼化灵气',desc:'战斗中每隔 7 秒炼化灵气。一至三阶每次分别获得 2、3、5 灵气。'},
      bow:{name:'逐日弓',glyph:'弓',color:'#ffcf60',damage:35,range:178,interval:1.27,fxTime:.51,
        role:'远程单体',desc:'射程最远，金箭优先射击离终点最近的妖物。'},
      seal:{name:'五雷令',glyph:'令',color:'#64caff',damage:10,range:112,interval:2.85,fxTime:.70,travel:.20,
        splash:46,splashRatio:1,stun:.85,role:'范围麻痹',desc:'放出一道闪电。命中后雷纹扩散，使范围内的妖物受伤并停步 0.85 秒。'},
      spear:{name:'火尖枪',glyph:'枪',color:'#ff7256',damage:21,range:105,interval:1.26,fxTime:.54,
        burn:{damage:6,tick:.45,duration:1.8},role:'持续灼烧',desc:'刺击会点燃妖物，持续 1.8 秒。同一方再度命中会刷新灼烧。'},
      hammer:{name:'雷锤',glyph:'锤',color:'#ffd679',damage:41,range:95,interval:1.55,fxTime:.60,
        splash:32,splashRatio:.51,role:'近程震击',desc:'雷公电母的雷锤落地震击，对目标周围的小范围造成溅射伤害。'}
    },
    heroes:{
      jingwei:{name:'精卫',glyph:'卫',skill:'衔石',cooldown:20,radius:86,duration:4,slow:.52,desc:'指定区域，碎石带让其中的妖物减速 4 秒。'},
      houyi:{name:'后羿',glyph:'羿',skill:'射日',cooldown:22,radius:100,duration:6,mark:1.52,desc:'标记选区内最强的一只妖物，己方塔对它伤害提高 52%。'},
      nuwa:{name:'女娲',glyph:'娲',skill:'补天',cooldown:23,heal:3,desc:'为己方镇关恢复最多 3 点关耐。'},
      kuafu:{name:'夸父',glyph:'夸',skill:'逐日',cooldown:20,radius:108,duration:6,range:42,desc:'选区内的己方攻击灵器在 6 秒内增加 42 射程。'},
      shennong:{name:'神农',glyph:'农',skill:'百草护生',cooldown:22,shield:2,duration:9,desc:'给己方镇关加一层 9 秒的护盾，最多吸收 2 点漏怪伤害。'},
      dayu:{name:'大禹',glyph:'禹',skill:'疏洪',cooldown:24,radius:89,push:47,desc:'击退选区内的妖物；凶兽只后退约三成。'},
      lei:{name:'雷公',glyph:'公',skill:'召雷',cooldown:23,radius:78,duration:6,shred:.25,desc:'击散选区内妖物的护甲，持续 6 秒。'},
      changxi:{name:'常羲',glyph:'月',skill:'照月',cooldown:23,haste:1.45,duration:5,desc:'己方全阵攻速提高 45%，持续 5 秒。'}
    },
    relics:{
      qin:{name:'伏羲琴',glyph:'琴',slow:.56,duration:2,desc:'佩戴塔首次命中山魈时减速 2 秒。'},
      stone:{name:'女娲石',glyph:'石',gate:true,threshold:5,shield:3,desc:'关耐首次降到 5 或以下时先抵消最多 3 点伤害。'},
      bell:{name:'敦煌钟',glyph:'钟',every:3,shred:.23,duration:5,desc:'佩戴塔每第三击削弱目标护甲 5 秒。'},
      mirror:{name:'昆仑镜',glyph:'镜',range:26,desc:'使佩戴塔的射程增加 26。'},
      cauldron:{name:'神农鼎·鼎纹',glyph:'鼎',bonus:1,desc:'佩戴塔每次尾刀额外获得 1 灵气。'},
      seal:{name:'崆峒印',glyph:'印',every:4,damage:1.65,desc:'佩戴塔每第四次攻击的伤害提高 65%。'}
    },
    spirits:{
      xuanwu:{name:'玄武',glyph:'武',block:2,desc:'每波抵消己方首次漏怪造成的最多 2 点伤害。'},
      qilin:{name:'麒麟',glyph:'麒',anchor:true,radius:95,haste:1.18,desc:'指定阵区，附近己方攻击灵器的攻速提升 18%。'},
      phoenix:{name:'凤凰',glyph:'凤',anchor:true,radius:88,every:4,burst:42,ratio:.43,desc:'附近己方塔每第四击引发一次余焰。'},
      fox:{name:'九尾狐',glyph:'狐',anchor:true,radius:100,damage:1.2,desc:'附近己方塔对山魈伤害提高 20%。'},
      baize:{name:'白泽',glyph:'泽',anchor:true,radius:100,shred:.12,desc:'附近己方塔攻击时忽略目标最多 12 个百分点护甲。'},
      whiteTiger:{name:'白虎',glyph:'虎',anchor:true,radius:95,damage:1.20,desc:'附近己方塔对凶兽和精英伤害提高 20%。'},
      azureDragon:{name:'青龙',glyph:'龙',anchor:true,radius:95,range:18,desc:'附近己方塔射程增加 18。'},
      bixie:{name:'辟邪',glyph:'辟',anchor:true,radius:95,splash:15,desc:'附近己方五雷令与雷锤的作用半径增加 15。'},
      chenghuang:{name:'乘黄',glyph:'乘',gold:6,desc:'每次过波时额外获得 6 灵气。'},
      luwu:{name:'陆吾',glyph:'陆',heal:1,desc:'过波后修复己方镇关 1 点关耐。'}
    },
    enemies:{
      ghost:{name:'游魂', glyph:'鬼', hp:62, speed:54, leak:1, reward:1, color:'#b3d4c9', radius:10, desc:'凡鬼 · 基础敌人'},
      spirit:{name:'山魈', glyph:'精', hp:64, speed:82, leak:1, reward:2, color:'#e5c573', radius:10, desc:'山精 · 快速穿阵'},
      demon:{name:'甲妖', glyph:'妖', hp:153, speed:49, leak:2, reward:3, color:'#ed9b74', radius:13, armor:.23, desc:'大妖 · 减免 23% 伤害'},
      lord:{name:'蚀月妖将', glyph:'将', hp:450, speed:48, leak:3, reward:6, color:'#e889aa', radius:15, minSlow:.74, elite:true, desc:'精英 · 抗减速'},
      taotie:{name:'饕餮',glyph:'餮',hp:980,speed:44,leak:5,reward:10,color:'#ffad73',radius:21,minSlow:.8,armor:.18,elite:true,
        devour:{threshold:.45,charge:1.65,radius:110,max:2,heal:.14},desc:'凶兽 · 低血蓄力吞食同路小妖回血',boss:true},
      qiongqi:{name:'穷奇',glyph:'奇',hp:492,speed:55,leak:3,reward:7,color:'#e47b46',radius:18,elite:true,boss:true,minSlow:.68,desc:'凶兽 · 蓄势后两次疾扑，麻痹可阻拦'},
      taowu:{name:'梼杌',glyph:'梼',hp:655,speed:43,leak:4,reward:9,color:'#5789b7',radius:20,elite:true,boss:true,armor:.15,minSlow:.73,desc:'凶兽 · 每隔 6 秒架盾 2 秒，额外减伤 35%'}
    },
    waves:[
      {name:'鬼灯离谷',groups:[['ghost',8]], hp:1, healthScale:2, gap:.86},
      {name:'山魈踏雾',groups:[['spirit',8],['ghost',4]], hp:1.12, healthScale:2.12, gap:.77},
      {name:'铁甲出山',groups:[['demon',8],['spirit',8]], hp:1.14, healthScale:2.24, gap:.68},
      {name:'百妖夜渡',groups:[['spirit',8],['demon',8],['ghost',4]], hp:1.38, healthScale:2.36, gap:.60},
      {name:'妖将叩关',groups:[['spirit',4],['demon',4],['lord',8],['demon',8],['spirit',4]], hp:1.48, healthScale:2.48, gap:.57},
      {name:'穷奇临风',groups:[['ghost',4],['qiongqi',2],['spirit',8],['demon',8]], hp:1.58, healthScale:2.50, gap:.55},
      {name:'铁阵压谷',groups:[['demon',12],['lord',4],['spirit',8]], hp:1.70, healthScale:2.52, gap:.60},
      {name:'双涧伏妖',groups:[['spirit',8],['demon',16],['spirit',8]], hp:1.82, healthScale:2.54, gap:.48},
      {name:'梼杌破阵',groups:[['demon',8],['taowu',2],['spirit',12],['demon',8]], hp:1.94, healthScale:2.56, gap:.55},
      {name:'万妖穿峡',groups:[['spirit',12],['demon',12],['lord',4],['spirit',8]], hp:2.06, healthScale:2.58, gap:.50},
      {name:'妖将列阵',groups:[['demon',12],['lord',4],['spirit',8],['lord',4]], hp:2.23, healthScale:2.60, gap:.57},
      {name:'饕餮破封',groups:[['demon',8],['spirit',8],['lord',4],['taotie',2],['demon',12]], hp:2.43, healthScale:2.62, gap:.55}
    ]
  };
  config.refreshPrice=p=>config.shop.refreshBase+p.refreshCount*config.shop.refreshStep-
    (p.hero==='changxi' && (p.refreshCount+1)%3===0?6:0);
  config.waveAt=index=>{
    if(index<config.waves.length) return config.waves[index];
    const wave=config.waves[6+(index-12)%6];
    return {...wave,name:'无尽 · '+wave.name,hp:Math.max(wave.hp,2.43)*1.09**(index-11),gap:Math.max(.3,wave.gap-.006*(index-11))};
  };
  if (typeof module === 'object') module.exports = config;
  else root.Rules = config;
})(globalThis);
