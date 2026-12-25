/**
 * Street Grudge v3 — Configuration, Playable Roster, Rival Roster & Localization (TR/EN)
 */
window.StreetGrudge = window.StreetGrudge || {};

(function (SG) {
  'use strict';

  SG.WORLD_W = 3000;
  SG.WORLD_H = 2200;
  SG.DOWNTOWN_SPLIT_X = 1520;

  SG.clampArenaCoords = function clampArenaCoords(x, y) {
    const safeX = Number.isFinite(x) ? Math.max(0, Math.min(SG.WORLD_W, x)) : 0;
    const safeY = Number.isFinite(y) ? Math.max(0, Math.min(SG.WORLD_H, y)) : 0;
    return { x: safeX, y: safeY, clamped: safeX !== x || safeY !== y };
  };

  // Shared painted fighter sprite loader (offline local PNGs, automatic fallback if unavailable)
  SG.FIGHTER_SPRITE_MAP = Object.freeze({
    kerem: 'assets/fighter_kerem.png?v=19',
    ryo: 'assets/fighter_kerem.png?v=19',
    demir: 'assets/fighter_demir.png?v=19',
    brutus: 'assets/fighter_demir.png?v=19',
    zeynep: 'assets/fighter_zeynep.png?v=19',
    chun: 'assets/fighter_zeynep.png?v=19',
    kadir: 'assets/fighter_kadir.png?v=19',
    kenji: 'assets/fighter_kadir.png?v=19',
    dorado: 'assets/fighter_kadir.png?v=19',
    selin: 'assets/fighter_selin.png?v=19',
    bison: 'assets/fighter_selin.png?v=19',
    boss_tarik: 'assets/fighter_tarik.png?v=19',
    tarik: 'assets/fighter_tarik.png?v=19'
  });
  SG.FIGHTER_ACTION_SPRITE_MAP = Object.freeze({
    kerem: Object.freeze({
      punch: 'assets/fighter_kerem_punch.png?v=19',
      kick: 'assets/fighter_kerem_kick.png?v=19',
      block: 'assets/fighter_kerem_block.png?v=19',
      hit: 'assets/fighter_kerem_hit.png?v=19',
      ko: 'assets/fighter_kerem_ko.png?v=19'
    }),
    demir: Object.freeze({
      punch: 'assets/fighter_demir_punch.png?v=19',
      kick: 'assets/fighter_demir_kick.png?v=19',
      block: 'assets/fighter_demir_block.png?v=19',
      hit: 'assets/fighter_demir_hit.png?v=19',
      ko: 'assets/fighter_demir_ko.png?v=19'
    }),
    kadir: Object.freeze({
      punch: 'assets/fighter_kadir_punch.png?v=19',
      kick: 'assets/fighter_kadir_kick.png?v=19',
      block: 'assets/fighter_kadir_block.png?v=19',
      hit: 'assets/fighter_kadir_hit.png?v=19',
      ko: 'assets/fighter_kadir_ko.png?v=19'
    }),
    boss_tarik: Object.freeze({
      punch: 'assets/fighter_tarik_punch.png?v=19',
      kick: 'assets/fighter_tarik_kick.png?v=19',
      block: 'assets/fighter_tarik_block.png?v=19',
      hit: 'assets/fighter_tarik_hit.png?v=19',
      ko: 'assets/fighter_tarik_ko.png?v=19'
    }),
    zeynep: Object.freeze({
      punch: 'assets/fighter_zeynep_punch.png?v=19',
      kick: 'assets/fighter_zeynep_kick.png?v=19',
      block: 'assets/fighter_zeynep_block.png?v=19',
      hit: 'assets/fighter_zeynep_hit.png?v=19',
      ko: 'assets/fighter_zeynep_ko.png?v=19'
    }),
    selin: Object.freeze({
      punch: 'assets/fighter_selin_punch.png?v=19',
      kick: 'assets/fighter_selin_kick.png?v=19',
      block: 'assets/fighter_selin_block.png?v=19',
      hit: 'assets/fighter_selin_hit.png?v=19',
      ko: 'assets/fighter_selin_ko.png?v=19'
    })
  });
  SG.FIGHTER_ACTION_SPRITES = {};
  SG.getFighterActionSprite = function getFighterActionSprite(id, action) {
    let key = String(id || '').toLowerCase();
    if (key === 'ryo') key = 'kerem';
    else if (key === 'brutus') key = 'demir';
    else if (key === 'chun') key = 'zeynep';
    else if (key === 'kenji' || key === 'dorado') key = 'kadir';
    else if (key === 'bison') key = 'selin';
    else if (key === 'tarik' || key === 'boss_tarik') key = 'boss_tarik';
    const act = String(action || '').toLowerCase();
    const map = SG.FIGHTER_ACTION_SPRITE_MAP[key];
    const src = map && map[act];
    if (!src) return null;
    if (!SG.FIGHTER_ACTION_SPRITES[src] && typeof Image === 'function') {
      const img = new Image();
      img._ready = false;
      img.onload = () => { img._ready = img.naturalWidth > 0; };
      img.onerror = () => { img._ready = false; };
      img.src = src;
      SG.FIGHTER_ACTION_SPRITES[src] = img;
    }
    const found = SG.FIGHTER_ACTION_SPRITES[src];
    return found && found._ready ? found : null;
  };
  SG.FIGHTER_PUNCH_SPRITE_MAP = Object.freeze({
    kerem: 'assets/fighter_kerem_punch.png?v=19',
    ryo: 'assets/fighter_kerem_punch.png?v=19',
    demir: 'assets/fighter_demir_punch.png?v=19',
    brutus: 'assets/fighter_demir_punch.png?v=19',
    kadir: 'assets/fighter_kadir_punch.png?v=19',
    kenji: 'assets/fighter_kadir_punch.png?v=19',
    dorado: 'assets/fighter_kadir_punch.png?v=19',
    boss_tarik: 'assets/fighter_tarik_punch.png?v=19',
    tarik: 'assets/fighter_tarik_punch.png?v=19',
    zeynep: 'assets/fighter_zeynep_punch.png?v=19',
    chun: 'assets/fighter_zeynep_punch.png?v=19',
    selin: 'assets/fighter_selin_punch.png?v=19',
    bison: 'assets/fighter_selin_punch.png?v=19'
  });
  SG.FIGHTER_PUNCH_SPRITES = {};
  SG.getFighterPunchSprite = function getFighterPunchSprite(id) {
    return SG.getFighterActionSprite(id, 'punch');
  };

  SG.FIGHTER_SPRITES = {};
  SG.getFighterSprite = function getFighterSprite(id) {
    const key = String(id || '').toLowerCase();
    const src = SG.FIGHTER_SPRITE_MAP[key] || 'assets/fighter_kerem.png?v=19';
    if (!SG.FIGHTER_SPRITES[src] && typeof Image === 'function') {
      const img = new Image();
      img._ready = false;
      img.onload = () => { img._ready = img.naturalWidth > 0; };
      img.onerror = () => { img._ready = false; };
      img.src = src;
      SG.FIGHTER_SPRITES[src] = img;
    }
    const found = SG.FIGHTER_SPRITES[src];
    return found && found._ready ? found : null;
  };

  // Shared painted stage panoramas & prop sprites (offline local assets, automatic fallback)
  SG.STAGE_BG_MAP = Object.freeze({
    0: 'assets/stage_subway.jpg?v=19',
    1: 'assets/stage_street.jpg?v=19'
  });
  // Floor 2 (the rooftop) is drawn by src/rooftop.js, so it has no entry in STAGE_BG_MAP.
  SG.ARENAS = Object.freeze([
    Object.freeze({ floor: 1, id: 'street', labelEn: 'MAIN STREET', labelTr: 'ANA CADDE' }),
    Object.freeze({ floor: 0, id: 'subway', labelEn: 'SUBWAY STATION', labelTr: 'METRO İSTASYONU' }),
    Object.freeze({ floor: 2, id: 'rooftop', labelEn: 'ROOFTOP WATCH PARTY', labelTr: 'ÇATI İZLEME PARTİSİ' })
  ]);
  // "ONE PASS, 2019": one front-row pass travels from the street to the rooftop.
  // {P1} and {P2} are replaced with the fighters on screen.
  SG.STORY_ACTS = Object.freeze([
    Object.freeze({
      floor: 1,
      id: 'act1',
      actEn: 'ACT I · MAIN STREET',
      headlineEn: 'ONE PASS. TWO NEIGHBORS. 2019 WAS NEVER SETTLED.',
      banterEn: Object.freeze(['{P1}: "That front-row pass has been mine since 2019."', '{P2}: "You still owe me an iced oat latte."']),
      actTr: 'PERDE I · ANA CADDE',
      headlineTr: 'TEK BİLET. İKİ KOMŞU. 2019 HESABI HİÇ KAPANMADI.',
      banterTr: Object.freeze(['{P1}: "O ön sıra bileti 2019\'dan beri benim."', '{P2}: "Sen de hâlâ buzlu lattemi ısmarlamadın."'])
    }),
    Object.freeze({
      floor: 0,
      id: 'act2',
      actEn: 'ACT II · SUBWAY STATION',
      headlineEn: 'THE PASS CAUGHT THE EXPRESS. THEIR FRIENDSHIP DID NOT.',
      banterEn: Object.freeze(['{P2}: "The watch party starts in ten minutes."', '{P1}: "Then hand over the pass in nine."']),
      actTr: 'PERDE II · METRO İSTASYONU',
      headlineTr: 'BİLET EKSPRESE YETİŞTİ. DOSTLUK YETİŞEMEDİ.',
      banterTr: Object.freeze(['{P2}: "İzleme partisine on dakika kaldı."', '{P1}: "O zaman bileti dokuz dakikada ver."'])
    }),
    Object.freeze({
      floor: 2,
      id: 'act3',
      actEn: 'ACT III · GOLDEN HOUR',
      headlineEn: 'ONE PASS. ONE FRONT-ROW SEAT LEFT.',
      banterEn: Object.freeze(['{P1}: "My jacket was on that chair."', '{P2}: "Your jacket is not a person."']),
      actTr: 'PERDE III · GÜN BATIMI',
      headlineTr: 'TEK BİLET. ÖN SIRADA TEK KOLTUK.',
      banterTr: Object.freeze(['{P1}: "O sandalyede montum vardı."', '{P2}: "Mont insan sayılmıyor."'])
    })
  ]);
  // The rooftop has its own line for every round because the evening moves on: sunset, dusk, night.
  SG.ROOFTOP_ACTS = Object.freeze([
    SG.STORY_ACTS[2],
    Object.freeze({
      floor: 2,
      id: 'act3-dusk',
      actEn: 'ACT III · DUSK',
      headlineEn: 'THE FINAL STARTED. NOBODY IS SITTING.',
      banterEn: Object.freeze(['{P2}: "You are blocking the screen."', '{P1}: "You are blocking my seat."']),
      actTr: 'PERDE III · ALACAKARANLIK',
      headlineTr: 'FİNAL BAŞLADI. HÂLÂ KİMSE OTURMADI.',
      banterTr: Object.freeze(['{P2}: "Ekranın önünü kapatıyorsun."', '{P1}: "Sen de koltuğumun önünü."'])
    }),
    Object.freeze({
      floor: 2,
      id: 'act3-night',
      actEn: 'ACT III · NIGHT',
      headlineEn: 'WINNER SITS. LOSER HOLDS THE SNACKS.',
      banterEn: Object.freeze(['{P1}: "Last chance to stand in the back."', '{P2}: "Enjoy the view of my head."']),
      actTr: 'PERDE III · GECE',
      headlineTr: 'KAZANAN OTURUR. KAYBEDEN ÇEREZ TAŞIR.',
      banterTr: Object.freeze(['{P1}: "Arkada ayakta durmak için son şansın."', '{P2}: "Bütün gece ensemi izlersin."'])
    })
  ]);
  SG.BOSS_ACT = Object.freeze({
    floor: 2,
    id: 'boss',
    actEn: 'FINAL BOSS · DOOR CHECK',
    headlineEn: 'CHIEF INSPECTOR TARIK FOUND 47 WARNINGS.',
    banterEn: Object.freeze(['TARIK: "Unresolved grudge, line 2019."', '{P1}: "Stamp the pass and step aside."']),
    actTr: 'FİNAL BOSS · KAPI KONTROLÜ',
    headlineTr: 'BAŞMÜFETTİŞ TARIK 47 UYARI BULDU.',
    banterTr: Object.freeze(['TARIK: "Çözülmemiş kin, satır 2019."', '{P1}: "Bileti mühürle ve çekil."'])
  });
  SG.getStoryAct = function getStoryAct(floor, roundNumber = 1, isBoss = false) {
    if (isBoss) return SG.BOSS_ACT;
    if (floor === 2) {
      return SG.ROOFTOP_ACTS[Math.max(0, Math.min(SG.ROOFTOP_ACTS.length - 1, roundNumber - 1))];
    }
    return SG.STORY_ACTS.find((act) => act.floor === floor) || SG.STORY_ACTS[0];
  };
  // Index of "Took my front-row seat at the esports watch party" in both reason lists
  SG.ROOFTOP_REASON_IDX = 7;
  SG.STAGE_BGS = {};
  SG.getStageBg = function getStageBg(floor) {
    const src = SG.STAGE_BG_MAP[floor];
    if (!src) return null;
    if (!SG.STAGE_BGS[src] && typeof Image === 'function') {
      const img = new Image();
      img._ready = false;
      img.onload = () => { img._ready = img.naturalWidth > 0; };
      img.onerror = () => { img._ready = false; };
      img.src = src;
      SG.STAGE_BGS[src] = img;
    }
    const found = SG.STAGE_BGS[src];
    return found && found._ready ? found : null;
  };

  SG.PROP_SPRITE_MAP = Object.freeze({
    hydrant: 'assets/prop_hydrant.png?v=19',
    trash: 'assets/prop_trash.png?v=19',
    espresso: 'assets/prop_espresso.png?v=19'
  });
  SG.PROP_SPRITES = {};
  SG.getPropSprite = function getPropSprite(kind) {
    const src = SG.PROP_SPRITE_MAP[String(kind || '').toLowerCase()];
    if (!src) return null;
    if (!SG.PROP_SPRITES[src] && typeof Image === 'function') {
      const img = new Image();
      img._ready = false;
      img.onload = () => { img._ready = img.naturalWidth > 0; };
      img.onerror = () => { img._ready = false; };
      img.src = src;
      SG.PROP_SPRITES[src] = img;
    }
    const found = SG.PROP_SPRITES[src];
    return found && found._ready ? found : null;
  };

  // Explicit Enemy AI Finite State Machine states
  SG.AI_STATES = Object.freeze({
    WANDER: 'DailyRoutine_Wander',
    SEARCH: 'Searching',
    COMBAT: 'Aggro_Combat',
    CALMED: 'CalmedDown'
  });

  // Playable Fighters with Distinct Stats & Special Moves
  SG.PLAYABLE_ROSTER = [
    {
      id: 'kerem',
      name: 'KEREM "VOLT RUNNER"',
      nameEn: 'KEREM "VOLT RUNNER"',
      short: 'KEREM',
      shortEn: 'KEREM',
      roleTr: 'Dengeli Dövüşçü • Volt Dalgası',
      roleEn: 'Balanced Brawler • Volt Pulse',
      giColor: '#38bdf8',
      trimColor: '#0f172a',
      skinColor: '#f5cfa0',
      hairColor: '#1e293b',
      bandanaColor: '#38bdf8',
      r: 20,
      maxHp: 125,
      speed: 260,
      powerMult: 1.0,
      specialKind: 'fireball',
      specialNameTr: 'VOLT DALGASI!!',
      specialNameEn: 'VOLT PULSE!!',
      specialColor: '#38bdf8'
    },
    {
      id: 'demir',
      name: 'DEMİR "BÜRO TANKI"',
      nameEn: 'DEMIR "OFFICE TANK"',
      short: 'DEMİR',
      shortEn: 'DEMIR',
      roleTr: 'Ağır Dövüşçü (+HP) • Asfalt Şoku',
      roleEn: 'Heavy Tank (+HP) • Asphalt Slam',
      giColor: '#4d7c0f',
      trimColor: '#facc15',
      skinColor: '#e9b98a',
      hairColor: '#1c1917',
      bandanaColor: '#f97316',
      r: 23,
      maxHp: 155,
      speed: 228,
      powerMult: 1.18,
      specialKind: 'shockwave',
      specialNameTr: 'ASFALT DEPREMİ!!',
      specialNameEn: 'ASPHALT SLAM!!',
      specialColor: '#84cc16'
    },
    {
      id: 'zeynep',
      name: 'ZEYNEP "METRO RÜZGARI"',
      nameEn: 'ZEYNEP "METRO WIND"',
      short: 'ZEYNEP',
      shortEn: 'ZEYNEP',
      roleTr: 'Çok Hızlı • Kasırga Tekmesi',
      roleEn: 'Ultra Fast • Cyclone Spin',
      giColor: '#facc15',
      trimColor: '#111111',
      skinColor: '#fde2c4',
      hairColor: '#18181b',
      bandanaColor: '#3b82f6',
      r: 18,
      maxHp: 112,
      speed: 292,
      powerMult: 0.96,
      specialKind: 'cyclone',
      specialNameTr: 'METRO KASIRGASI!!',
      specialNameEn: 'SUBWAY CYCLONE!!',
      specialColor: '#38bdf8'
    },
    {
      id: 'kadir',
      name: 'KADİR "KALDIRIM KRALI"',
      nameEn: 'KADIR "CURB KING"',
      short: 'KADİR',
      shortEn: 'KADIR',
      roleTr: 'Agresif • 3\'lü Alev Yayılımı',
      roleEn: 'Aggressive • Triple Flame Wave',
      giColor: '#dc2626',
      trimColor: '#fde047',
      skinColor: '#f0c294',
      hairColor: '#fbbf24',
      bandanaColor: '#111111',
      r: 20,
      maxHp: 122,
      speed: 266,
      powerMult: 1.08,
      specialKind: 'triple_flame',
      specialNameTr: 'ÜÇLÜ KİN ALEVİ!!',
      specialNameEn: 'TRIPLE PETTY FLAME!!',
      specialColor: '#fb923c'
    },
    {
      id: 'selin',
      name: 'SELİN "TESPİT ŞİMŞEĞİ"',
      nameEn: 'SELIN "AUDIT SPARK"',
      short: 'SELİN',
      shortEn: 'SELIN',
      roleTr: 'Şimşek Atılım • Yıldırım Ok',
      roleEn: 'Lightning Blitz • Spark Bolt',
      giColor: '#7c3aed',
      trimColor: '#38bdf8',
      skinColor: '#fde2c4',
      hairColor: '#0f172a',
      bandanaColor: '#fde047',
      r: 19,
      maxHp: 118,
      speed: 282,
      powerMult: 1.05,
      specialKind: 'lightning_blitz',
      specialNameTr: 'TESPİT ŞİMŞEĞİ!!',
      specialNameEn: 'AUDIT LIGHTNING!!',
      specialColor: '#38bdf8'
    }
  ];

  // Secret 1P Win-Streak Boss Challenger (Appears every 2nd consecutive win!)
  SG.BOSS_RIVAL = {
    id: 'boss_tarik',
    name: 'AMİR TARIK "MÜHÜR"',
    nameEn: 'CHIEF TARIK "THE STAMP"',
    short: 'TARIK',
    shortEn: 'TARIK',
    isBoss: true,
    giColor: '#991b1b',
    trimColor: '#fde047',
    skinColor: '#eab308',
    hairColor: '#1e293b',
    bandanaColor: '#fde047',
    r: 23,
    maxHp: 175,
    speed: 224,
    powerMult: 1.15,
    specialKind: 'triple_flame',
    specialName: 'MÜHÜR DARBESİ!!',
    specialColor: '#fde047',
    taunts: ['TUTANAK HAZIR!!', 'KALDIRIM İŞGALİ YASAK!', 'MÜHRÜ VURDUM!!', 'UNRESOLVED GRUDGE, LINE 2019!', '47 WARNINGS DETECTED!']
  };

  // 6 Distinct AI Rival Fighters
  SG.RIVAL_ROSTER = [
    {
      id: 'ryo',
      name: 'EMRE "COMMUTER"',
      short: 'EMRE',
      giColor: '#facc15',
      trimColor: '#111111',
      skinColor: '#f5cfa0',
      hairColor: '#1e1b18',
      bandanaColor: '#ef4444',
      r: 20,
      maxHp: 115,
      speed: 196,
      specialKind: 'fireball',
      specialName: 'ESPRESSO SURGE!',
      specialColor: '#38bdf8',
      taunts: ['MY TRAIN WAS DELAYED!', 'TORN GI, FULL FURY!', 'DON\'T TOUCH MY BRIEFCASE!']
    },
    {
      id: 'brutus',
      name: 'BORA "POTHOLER"',
      short: 'BORA',
      giColor: '#4ade80',
      trimColor: '#1d4ed8',
      skinColor: '#86efac',
      hairColor: '#14532d',
      bandanaColor: '#f97316',
      r: 24,
      maxHp: 150,
      speed: 170,
      specialKind: 'shockwave',
      specialName: 'ASPHALT SLAM!',
      specialColor: '#84cc16',
      taunts: ['BORA SMASH SIDEWALK!', 'GET OUTTA MY ALLEY!', 'GRAAAH!!']
    },
    {
      id: 'chun',
      name: 'LARA "TURBO"',
      short: 'LARA',
      giColor: '#3b82f6',
      trimColor: '#fde047',
      skinColor: '#fde2c4',
      hairColor: '#1c1917',
      bandanaColor: '#ffffff',
      r: 18,
      maxHp: 108,
      speed: 230,
      specialKind: 'cyclone',
      specialName: 'LIGHTNING SPIN!',
      specialColor: '#60a5fa',
      taunts: ['TOO SLOW FOR UPTOWN!', 'WATCH THE KICKS!', 'JUST FINISHED PILATES!']
    },
    {
      id: 'dorado',
      name: 'MERT "GOLD"',
      short: 'MERT',
      giColor: '#f59e0b',
      trimColor: '#b91c1c',
      skinColor: '#eab308',
      hairColor: '#dc2626',
      bandanaColor: '#ef4444',
      r: 21,
      maxHp: 125,
      speed: 200,
      specialKind: 'lariat',
      specialName: 'QUARTERLY LARIAT!',
      specialColor: '#fbbf24',
      taunts: ['GOING DOWN?!', 'MY CAPE CAUGHT IN THE DOOR!', 'SYNERGY SUPLEX!!']
    },
    {
      id: 'kenji',
      name: 'KAAN "JAYWALKER"',
      short: 'KAAN',
      giColor: '#ef4444',
      trimColor: '#111111',
      skinColor: '#f3caa0',
      hairColor: '#fde047',
      bandanaColor: '#111111',
      r: 20,
      maxHp: 120,
      speed: 212,
      specialKind: 'triple_flame',
      specialName: 'FLAME CROSSWALK!',
      specialColor: '#fb923c',
      taunts: ['I NEVER WAIT FOR GREEN!', 'YOU LOOKIN\' AT ME?!', 'FEEL THE HEAT!']
    },
    {
      id: 'bison',
      name: 'DEFNE "VOLT"',
      short: 'DEFNE',
      giColor: '#9333ea',
      trimColor: '#facc15',
      skinColor: '#f5d0b5',
      hairColor: '#3b0764',
      bandanaColor: '#dc2626',
      r: 21,
      maxHp: 138,
      speed: 208,
      specialKind: 'psycho_beam',
      specialName: 'VOLT COMMUTE!',
      specialColor: '#c084fc',
      taunts: ['OUT OF MY LANE!', 'BOW TO THE BOSS!', 'BOWL \'EM OVER!']
    }
  ];

  // v3.3 Arcade Tournament Ladder (5 Escalating Street Rivals + Stage 6 Final Boss AMİR TARIK)
  SG.ARCADE_TOTAL_STAGES = 6;
  SG.ARCADE_STAGE_SCALES = Object.freeze([0.95, 0.99, 1.03, 1.08, 1.12]);

  SG.buildArcadeLadder = function buildArcadeLadder(rng = Math.random) {
    const pool = [...SG.RIVAL_ROSTER];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const ladder = pool.slice(0, 5).map((tpl, idx) => {
      const scale = SG.ARCADE_STAGE_SCALES[idx];
      return {
        ...tpl,
        arcadeStage: idx + 1,
        arcadeScale: scale,
        maxHp: Math.round((tpl.maxHp || 120) * scale),
        speed: Math.round((tpl.speed || 200) * scale),
        powerMult: Number(((tpl.powerMult || 1.0) * scale).toFixed(2))
      };
    });
    ladder.push({
      ...SG.BOSS_RIVAL,
      arcadeStage: 6,
      arcadeScale: SG.BOSS_RIVAL.powerMult || 1.15
    });
    return ladder;
  };

  SG.I18N = {
    en: {
      subtitle: 'v3 DIRECTOR\'S CUT — ARCADE STREET BRAWLER',
      pitch: 'Pick your fighter and start your day scattered across <b>Downtown &amp; Uptown</b>. Track down rivals, execute <b>Perfect Parries</b>, hurl <b>street weapons</b>, dodge the <b>Segway Mall Cop</b>, and unleash <b>ULTRA SUPER</b> moves before your <b>GRUDGE METER</b> hits 0% and you forget why you were mad!',
      card1Title: '1. ROAM & CAFFEINE',
      card1Body: 'Ride Subway Express, grab Espresso at kiosks (+Grudge & Speed), and press <b>[E]</b> to locate rivals.',
      card2Title: '2. PARRY & WEAPONS',
      card2Body: 'Time <b>Block [L]</b> right before a hit for a <b>PARRY!</b> Pick up trash lids, briefcases & cones to throw <b>[C]</b>.',
      card3Title: '3. SUPER & GRUDGE',
      card3Body: 'Build <b>SUPER 100%</b> for an Ultra Finisher <b>[U]</b>. If Grudge hits <b>0%</b>, the fight is canceled!',
      pickFighter: 'SELECT YOUR FIGHTER:',
      pickArena: 'ARENA:',
      arenaStreet: 'MAIN STREET',
      arenaSubway: 'SUBWAY STATION',
      arenaRooftop: 'ROOFTOP WATCH PARTY',
      startBtn: 'START THE DAY!',
      playAgainBtn: 'START A NEW PETTY GRUDGE [R]',
      pauseBtn: 'PAUSE',
      resumeBtn: 'RESUME',
      pauseTitle: 'PAUSED',
      pauseHint: 'The grudge meter holds still. Esc resumes the beef.',
      pauseRestart: 'NEW DAY [R]',
      pauseMenu: 'MAIN MENU',
      backTitleBtn: 'MAIN MENU / MODE & FIGHTER SELECT',
      modeSf1pBtn: '🥊 1V1 STREET DUEL (1P vs AI)',
      modeArcade: '🏆 ARCADE LADDER (5 RIVALS + BOSS)',
      modeSf2pBtn: '🥊 2P LOCAL DUEL',
      modeTopBtn: '🗺️ OPEN-WORLD TOP-DOWN (6 AI)',
      arcadeStageLbl: 'STAGE',
      arcadeFinalLbl: 'FINAL',
      arcadeStageBanner: 'ARCADE LADDER',
      arcadeBossBanner: 'FINAL BOSS: AMIR TARIK "MUHUR"!!',
      arcadeBossSub: 'FINAL 6/6 — CHAMPIONSHIP BOUT!',
      nextStageBtn: 'NEXT STAGE',
      arcadeRetryBtn: 'RETRY ARCADE LADDER [R]',
      arcadeNewRunBtn: 'NEW ARCADE TOURNAMENT [R]',
      arcadeStageClearBadge: 'ARCADE STAGE CLEARED!',
      arcadeStageClearTitle: 'RIVAL KNOCKED OUT!',
      arcadeStageClearQuote: '"One petty beef settled — grab an espresso, your next tournament challenger is already marching across town!"',
      arcadeChampBadge: '🏆 UNDISPUTED ARCADE TOURNAMENT CHAMPION',
      arcadeChampTitle: '🏆 ARCADE LADDER CHAMPION!',
      arcadeChampQuote: '"5 street rivals folded and Chief Inspector AMIR TARIK\'s official stamp shattered! You rule all three floors of the city!"',
      leftScreen: 'LEFT SCREEN',
      rightScreen: 'RIGHT SCREEN',
      distanceLbl: 'DIST',
      p1Controls: 'P1 (LEFT→):',
      p2Controls: 'P2 (←RIGHT):',
      controlsSf1p: [
        ['A/D', 'Walk'],
        ['W', 'Jump'],
        ['S', 'Crouch'],
        ['J', 'Punch'],
        ['K', 'Kick'],
        ['L', 'Block / Parry'],
        ['U', 'Special / Super'],
        ['W+U', 'Uppercut'],
        ['E', 'Yell']
      ],
      controlsP1: [
        ['WASD', ''], ['F', 'Punch'], ['G', 'Kick'], ['H', 'Block'],
        ['T', 'Special'], ['Space', 'Dash'], ['E', 'Yell']
      ],
      controlsP2: [
        ['Arrows', ''], ['J', 'Punch'], ['K', 'Kick'], ['L', 'Block'],
        ['U', 'Special'], ['RShift', 'Dash'], ['O', 'Yell']
      ],
      controlsTop: [
        ['WASD', 'Walk'],
        ['J', 'Punch'],
        ['K', 'Kick'],
        ['L', 'Block / Parry'],
        ['U', 'Special / Super'],
        ['C', 'Throw weapon'],
        ['Space', 'Dash'],
        ['E', 'Yell']
      ],
      grudge: 'GRUDGE',
      noRival: 'NO RIVAL IN SIGHT',
      searchingCity: 'ROAMING CITY',
      roamHint: 'ROAM STREETS OR PRESS [E]',
      fuming: 'FUMING',
      annoyed: 'ANNOYED',
      cooling: 'COOLING OFF',
      calm: 'CALMED DOWN',
      grudgeHigh: 'PURE RAGE (+35% DMG, SPECIAL READY)',
      grudgeMid: 'STILL MAD (SPECIAL > 40%)',
      grudgeLow: 'FORGETTING WHY... (-25% DMG)',
      grudgeZero: 'TOTALLY OVER IT',
      forgotBadge: 'ANTICLIMACTIC DRAW — FIGHT CANCELED',
      forgotTitle: 'FORGOT WHY YOU WERE MAD!',
      forgotQuotes: [
        '"Wait... why did I even put on my fighting headband today? Honestly, I could go for a sandwich."',
        '"You know what? Walking 12 blocks really cleared my head. Great cardio."',
        '"Was I mad at them, or just hungry? Probably just hungry. Let\'s call it a draw."'
      ],
      defeatBadge: 'KNOCKED OUT IN PUBLIC',
      defeatTitle: 'DOWN FOR THE COUNT!',
      defeatQuote: '"You got folded right next to a broken fire hydrant while three commuters filmed it."',
      victoryBadge: 'UNDEFEATED MENACE',
      victoryTitle: 'PETTY CHAMPION OF THE CITY!',
      victoryQuote: '"Every rival in Downtown & Uptown has been settled. Your petty grudge is finally satisfied."',
      p1WinTitle: 'PLAYER 1 WINS THE BEEF!',
      p2WinTitle: 'PLAYER 2 WINS THE BEEF!',
      vsWinQuote: '"Settled in front of the whole crowd. Somebody filmed it."',
      rooftopWinQuote: '"The seat is taken. The loser is getting snacks."',
      challengerBanner: 'RIVAL FOUND!',
      fightSub: 'LOCKED IN STREET COMBAT!',
      mergedBanner: 'BEEF LOCATED!',
      mergedSub: 'SPLIT-SCREEN MERGED — FIGHT!!',
      koBanner: 'K.O.!',
      koSub: 'PETTY BEEF SETTLED! +GRUDGE',
      subwayBanner: 'SUBWAY EXPRESS',
      subwaySub: 'COMMUTER RAGE! +5% GRUDGE',
      copBanner: 'MALL COP ALERT!',
      copSub: 'SEGWAY SECURITY IS CHASING YOU!',
      superBanner: 'ULTRA SUPER!!',
      reasons: [
        'Took the last iced oat-milk latte',
        'Stepped on fresh sneakers back in 2019',
        'Didn\'t hold the office elevator door',
        'Spoiled the season finale on the subway',
        'Left the group chat message on "Read"',
        'Parked across TWO spaces outside the library',
        'Chewed popcorn way too loudly at the movies',
        'Took my front-row seat at the esports watch party',
        'Backseat-coached my ranked match from behind the monitor',
        'Unplugged my arcade stick mid-combo at the booth',
        'Spoiled the grand finals bracket in the lobby chat',
        'Claimed the controller was drifting after losing 3-0'
      ],
      playerLowGrudgeLines: [
        'Wait... why was I mad again?',
        'Nice weather today, honestly...',
        'Maybe I overreacted?',
        'My legs hurt. Coffee sounds nice.',
        'Was it really THAT big a deal?'
      ],
      playerShoutLines: [
        'HEY!! GET OVER HERE!!',
        'DON\'T WALK AWAY FROM ME!!',
        'WE HAVE UNFINISHED BUSINESS!!',
        'SQUARE UP RIGHT NOW!!'
      ],
      calmedRivalLines: [
        'Bro, I\'m totally over it now.',
        'Deep breaths... inner peace...',
        'That was 10 minutes ago, let it go.',
        'Wanna grab ramen instead?'
      ],
      languageToggle: 'EN | TR',
      radarLabel: 'RADAR',
      mapLabel: 'MAP',
      startMetaNote: 'Chiptune BGM • Parry • Ultra Super • 3 Arenas',
      modeBooth: 'BOOTH DUEL (BAN ONE MOVE, BEST OF 3)',
      moreModesCollapsed: '+ More Modes (1v1, Arcade, 2P)',
      moreModesExpanded: '− Hide Extra Modes',
      boothSubtitle: 'EVENT BOOTH DUEL: BAN ONE MOVE, WIN TWO ROUNDS',
      boothPitch: 'Two neighbors, one front-row seat. Ban one of your rival\'s moves in <b>10 seconds</b>, then win <b>two rounds of 35 seconds</b>. The winner stays on, and everyone leaves with a <b>QR Victory Card</b>.',
      boothCard1Title: '1. 10s PICK / BAN',
      boothCard1Body: 'P1 bans for P2 <b>[1-5]</b>, P2 bans for P1 <b>[6-0]</b>. Auto-locks when time expires.',
      boothCard2Title: '2. DROP-IN 2P / AI',
      boothCard2Body: 'Play solo immediately. Press <b>Arrow keys</b> anytime to jump in as P2; idle returns to AI.',
      boothCard3Title: '3. QR VICTORY CARD',
      boothCard3Body: 'Shows your streak and score. The QR code opens the same duel on a phone.',
      boothStartBtn: 'START BOOTH DUEL!',
      boothMetaNote: 'Works offline. Play alone against the AI or with a friend.',
      draftTitle: 'BAN ONE MOVE',
      draftSub: 'Your rival cannot use the move you ban. Then best of 3 rounds, 35 seconds each.',
      draftLockBtn: 'LOCK & FIGHT!',
      attractBanner: 'DEMO · PRESS ANY BUTTON TO PLAY',
      boothLeaderboardTitle: "TODAY'S BOOTH LEADERBOARD",
      boothKingLabel: 'WINNER STAYS',
      boothSaveBtn: 'SAVE TO BOARD',
      roundLabel: 'ROUND',
      finalRoundLabel: 'FINAL ROUND',
      rageBreakBanner: 'RAGE BREAK!!',
      receiptsBanner: 'RECEIPTS!!',
      hazardOutOfOrder: 'HAZARD OUT OF ORDER!',
      expressBlast: 'EXPRESS BLAST!!',
      airDraft: 'CROWD WAVE!!',
      guardBreak: 'GUARD BREAK!!',
      heroPress: 'PRESS ANY BUTTON',
      heroOptions: 'OPTIONS',
      heroP1Hint: 'A / D TO CHANGE',
      heroP2Hint: '← / → TO CHANGE',
      boothMatchBanner: 'BEST OF 3',
      boothMatchSub: '35 SECONDS A ROUND',
      padDraftHint: 'D-PAD: CHOOSE · A: BAN · START: FIGHT',
      padEndHint: 'D-PAD: INITIALS · A: SAVE AND REMATCH · B: TITLE',
      rooftopTicker: 'SEAT A1 IS STILL EMPTY   ·   SNACKS AT THE BACK   ·   PLEASE STOP STANDING IN FRONT OF THE SCREEN   ·   ROOF CATS VS NIGHT SHIFT',
      rooftopRage: 'FURIOUS!',
      boothDrawTitle: 'TIME UP — DRAW!',
      boothDrawQuote: 'Dead heat at the buzzer. Next challenger up!',
      distractionLines: [
        'Ooh, 40% off sneakers...',
        'Wait, that latte smells good...',
        'Is that a fresh arcade cabinet inside?!'
      ]
    },
    tr: {
      subtitle: 'v3 YÖNETMEN SÜRÜMÜ — ARCADE SOKAK DÖVÜŞÜ',
      pitch: 'Dövüşçünü seç ve <b>Downtown &amp; Uptown</b> sokaklarında güne başla! Rakipleri bul, <b>Kusursuz Parry</b> yap, <b>sokak silahları fırlat</b>, <b>Segway\'li Güvenlik Şefi\'nden</b> kaç ve <b>ÖFKE BARIN %0</b> olup neden kızdığını unutmadan <b>ULTRA SÜPER</b> hareketini patlat!',
      card1Title: '1. GEZ & KAFEİN AL',
      card1Body: 'Metro Ekspresine bin, kahve büfesinde Espresso kap (+Öfke & Hız) ve <b>[E]</b> ile rakipleri bul.',
      card2Title: '2. PARRY & SİLAHLAR',
      card2Body: 'Tam darbe anında <b>Blok [L]</b> ile <b>PARRY</b> yap! Çöp kapağı, evrak çantası ve duba fırlat <b>[C]</b>.',
      card3Title: '3. SÜPER & ÖFKE BARI',
      card3Body: '<b>SÜPER %100</b> dolunca <b>[U]</b> ile Ultra Finisher patlat. Öfke <b>%0</b> olursa dövüş iptal!',
      pickFighter: 'DÖVÜŞÇÜNÜ SEÇ:',
      pickArena: 'ARENA:',
      arenaStreet: 'ANA CADDE',
      arenaSubway: 'METRO İSTASYONU',
      arenaRooftop: 'ÇATI İZLEME PARTİSİ',
      startBtn: 'GÜNE BAŞLA!',
      playAgainBtn: 'YENİ KİN BAŞLAT [R]',
      pauseBtn: 'DURAKLAT',
      resumeBtn: 'DEVAM',
      pauseTitle: 'DURAKLATILDI',
      pauseHint: 'Öfke barı bekliyor. Esc ile maça geri dön.',
      pauseRestart: 'YENİ GÜN [R]',
      pauseMenu: 'ANA MENÜ',
      backTitleBtn: 'ANA MENÜ / MOD & DÖVÜŞÇÜ SEÇ',
      modeSf1pBtn: '🥊 1V1 SOKAK DÜELLOSU (1P vs AI)',
      modeArcade: '🏆 ARCADE TURNUVA (5 RAKİP + BOSS)',
      modeSf2pBtn: '🥊 2P YEREL DÜELLO',
      modeTopBtn: '🗺️ AÇIK DÜNYA TOP-DOWN (6 AI)',
      arcadeStageLbl: 'TUR',
      arcadeFinalLbl: 'FİNAL',
      arcadeStageBanner: 'ARCADE TURNUVA',
      arcadeBossBanner: 'FİNAL BOSS: AMİR TARIK "MÜHÜR"!!',
      arcadeBossSub: 'FİNAL 6/6 — ŞAMPİYONLUK MAÇI!',
      nextStageBtn: 'SONRAKİ TUR',
      arcadeRetryBtn: 'TURNUVAYA YENİDEN BAŞLA [R]',
      arcadeNewRunBtn: 'YENİ TURNUVA BAŞLAT [R]',
      arcadeStageClearBadge: 'TURNUVA TURU GEÇİLDİ!',
      arcadeStageClearTitle: 'RAKİP NAKAVT — TUR TAMAM!',
      arcadeStageClearQuote: '"Bir kin hesabı daha kapandı! Sıradaki turnuva rakibin şehrin öbür ucundan yola çıktı bile!"',
      arcadeChampBadge: '🏆 YENİLMEZ ARCADE TURNUVA ŞAMPİYONU',
      arcadeChampTitle: '🏆 ARCADE TURNUVA ŞAMPİYONU!',
      arcadeChampQuote: '"5 sokak rakibi ve Başmüfettiş AMİR TARIK nakavt oldu! Üç katlı şehrin tartışmasız kin şampiyonusun!"',
      leftScreen: 'SOL EKRAN',
      rightScreen: 'SAĞ EKRAN',
      distanceLbl: 'MESAFE',
      p1Controls: 'P1 (SOL→):',
      p2Controls: 'P2 (←SAĞ):',
      controlsSf1p: [
        ['A/D', 'Yürü'],
        ['W', 'Zıpla'],
        ['S', 'Eğil'],
        ['J', 'Yumruk'],
        ['K', 'Tekme'],
        ['L', 'Blok / Parry'],
        ['U', 'Özel / Süper'],
        ['W+U', 'Aparkat'],
        ['E', 'Bağır']
      ],
      controlsP1: [
        ['WASD', ''], ['F', 'Yumruk'], ['G', 'Tekme'], ['H', 'Blok'],
        ['T', 'Özel'], ['Space', 'Dash'], ['E', 'Bağır']
      ],
      controlsP2: [
        ['Oklar', ''], ['J', 'Yumruk'], ['K', 'Tekme'], ['L', 'Blok'],
        ['U', 'Özel'], ['RShift', 'Dash'], ['O', 'Bağır']
      ],
      controlsTop: [
        ['WASD', 'Yürü'],
        ['J', 'Yumruk'],
        ['K', 'Tekme'],
        ['L', 'Blok / Parry'],
        ['U', 'Özel / Süper'],
        ['C', 'Silah fırlat'],
        ['Space', 'Dash'],
        ['E', 'Bağır']
      ],
      grudge: 'ÖFKE',
      noRival: 'YAKINDA RAKİP YOK',
      searchingCity: 'ŞEHİRDE ARANIYOR',
      roamHint: 'SOKAKLARI GEZ VEYA [E] BAS',
      fuming: 'KUDURMUŞ',
      annoyed: 'SİNİRLİ',
      cooling: 'SAKİNLEŞİYOR',
      calm: 'UNUTTU',
      grudgeHigh: 'SAF ÖFKE (+%35 HASAR, ÖZEL HAZIR)',
      grudgeMid: 'HALA KIZGIN (ÖZEL > %40)',
      grudgeLow: 'NEDEN KIZMIŞTIM?.. (-%25 HASAR)',
      grudgeZero: 'TAMAMEN UNUTTU',
      forgotBadge: 'DÖVÜŞ İPTAL EDİLDİ — BERABERE',
      forgotTitle: 'NEDEN SİNİRLENDİĞİNİ UNUTTUN!',
      forgotQuotes: [
        '"Bir dakika... ben bugün niye dövüş bandanasını taktım ki? Aslında canım tost çekti."',
        '"Biliyor musun? 12 sokak yürüyünce kafam dağıldı, güzel kardiyo oldu."',
        '"Ona mı kızmıştım yoksa sadece aç mıydım? Kesin açlıktan. İptal edelim."'
      ],
      defeatBadge: 'SOKAK ORTASINDA NAKAVT',
      defeatTitle: 'YERDE KALDIN!',
      defeatQuote: '"Patlak yangın musluğunun yanında üç yolcu video çekerken nakavt oldun."',
      victoryBadge: 'ŞEHRİN EN KİNCİ ŞAMPİYONU',
      victoryTitle: 'TÜM RAKİPLER NAKAVT!',
      victoryQuote: '"Downtown ve Uptown\'daki tüm hesaplar görüldü. Saçma kinin sonunda tatmin oldu."',
      p1WinTitle: '1. OYUNCU HESABI KESTİ!',
      p2WinTitle: '2. OYUNCU HESABI KESTİ!',
      vsWinQuote: '"Hesap herkesin önünde kapandı. Biri de videoya çekti."',
      rooftopWinQuote: '"Koltuk doldu. Kaybeden çerez almaya gidiyor."',
      challengerBanner: 'RAKİP BULUNDU!',
      fightSub: 'SOKAK DÖVÜŞÜ BAŞLADI!',
      mergedBanner: 'KARŞILAŞTILAR!',
      mergedSub: 'EKRAN BİRLEŞTİ — DÖVÜŞ!!',
      koBanner: 'K.O.!',
      koSub: 'HESAP GÖRÜLDÜ! +ÖFKE',
      subwayBanner: 'METRO EKSPRES',
      subwaySub: 'YOLCU ÖFKESİ! +%5 ÖFKE',
      copBanner: 'GÜVENLİK ŞEFİ GELDİ!',
      copSub: 'SEGWAY\'Lİ GÜVENLİK PEŞİNDE!',
      superBanner: 'ULTRA SÜPER!!',
      reasons: [
        'Son buzlu latte\'yi gözünün önünde aldı',
        '2019\'da yeni ayakkabına bastı',
        'Ofis asansörünün kapısını tutmadı',
        'Metroda dizinin finalini spoiler verdi',
        'Mesajına görüldü atıp cevap vermedi',
        'Kütüphane önünde İKİ park yerini kapladı',
        'Sinemada yüksek sesle mısır yedi',
        'Espor izleme etkinliğinde ön sıradaki yerimi kaptı',
        'Monitörün arkasından dereceli maçıma akıl verdi',
        'Stantta kombo ortasında gamepad kablosunu çekti',
        'Büyük final sonucunu lobide spoiler verdi',
        '3-0 yenilince kol bozuk bahanesi üretti'
      ],
      playerLowGrudgeLines: [
        'Dur ya... niye kızmıştım ben?',
        'Hava da bugün çok güzelmiş...',
        'Abarttım mı acaba?',
        'Ayaklarım ağrıdı, kahve mi içsem?',
        'O kadar da önemli değildi sanki...'
      ],
      playerShoutLines: [
        'HEY!! BURAYA GEL!!',
        'KAÇMA BENDEN!!',
        'YARIM KALAN HESABIMIZ VAR!!',
        'ÇIK KARŞIMA!!'
      ],
      calmedRivalLines: [
        'Kardeşim benim sinirim geçti ya.',
        'Derin nefes... iç huzur...',
        '10 dakika oldu, boş ver gitsin.',
        'Gel şurada ramen yiyelim?'
      ],
      languageToggle: 'EN | TR',
      radarLabel: 'RADAR',
      mapLabel: 'HARİTA',
      startMetaNote: 'Chiptune BGM • Parry • Ultra Süper • 3 Arena',
      modeBooth: 'STANT DÜELLOSU (BİR HAMLE YASAKLA, 2 TUR KAZAN)',
      moreModesCollapsed: '+ Diğer Modlar (1v1, Arcade, 2P)',
      moreModesExpanded: '− Diğer Modları Gizle',
      boothSubtitle: 'STANT DÜELLOSU: BİR HAMLE YASAKLA, İKİ TUR KAZAN',
      boothPitch: 'İki komşu, ön sırada tek koltuk. <b>10 saniyede</b> rakibinin bir hamlesini yasakla, sonra <b>35 saniyelik iki tur</b> kazan. Kazanan kalır, herkes <b>QR Zafer Kartı</b> ile ayrılır.',
      boothCard1Title: '1. 10sn PICK / BAN',
      boothCard1Body: 'P1 rakibi için <b>[1-5]</b>, P2 rakibi için <b>[6-0]</b> yasaklar. Süre bitince otomatik kilitlenir.',
      boothCard2Title: '2. ANINDA 2P / AI',
      boothCard2Body: 'Tek başına hemen başla. <b>Ok tuşlarıyla</b> istediğin an P2 katıl; boşta AI devralır.',
      boothCard3Title: '3. QR ZAFER KARTI',
      boothCard3Body: 'Serini ve skorunu gösterir. QR kod aynı düelloyu telefonda açar.',
      boothStartBtn: 'STANT DÜELLOSUNU BAŞLAT!',
      boothMetaNote: 'İnternetsiz çalışır. Tek başına yapay zekâya karşı ya da bir arkadaşınla oyna.',
      draftTitle: 'BİR HAMLE YASAKLA',
      draftSub: 'Rakibin yasakladığın hamleyi kullanamaz. Sonra 35 saniyelik turlar, iki tur alan kazanır.',
      draftLockBtn: 'KİLİTLE & DÖVÜŞ!',
      attractBanner: 'DEMO · OYNAMAK İÇİN BİR TUŞA BAS',
      boothLeaderboardTitle: 'GÜNÜN STANT LİDERLERİ',
      boothKingLabel: 'KAZANAN KALIR',
      boothSaveBtn: 'SKORU KAYDET',
      roundLabel: 'TUR',
      finalRoundLabel: 'FİNAL TURU',
      rageBreakBanner: 'ÖFKE PATLAMASI!!',
      receiptsBanner: 'FİŞİ KESTİ!!',
      hazardOutOfOrder: 'TEHLİKE DEVRE DIŞI!',
      expressBlast: 'EKSPRES RÜZGARI!!',
      airDraft: 'TRİBÜN DALGASI!!',
      guardBreak: 'BLOK KIRILDI!!',
      heroPress: 'BİR TUŞA BAS',
      heroOptions: 'SEÇENEKLER',
      heroP1Hint: 'A / D İLE DEĞİŞTİR',
      heroP2Hint: '← / → İLE DEĞİŞTİR',
      boothMatchBanner: '2 TUR ALAN KAZANIR',
      boothMatchSub: 'HER TUR 35 SANİYE',
      padDraftHint: 'YÖN TUŞU: SEÇ · A: YASAKLA · START: DÖVÜŞ',
      padEndHint: 'YÖN TUŞU: HARFLER · A: KAYDET VE TEKRAR · B: BAŞLANGIÇ',
      rooftopTicker: 'A1 KOLTUĞU HÂLÂ BOŞ   ·   ÇEREZLER ARKADA   ·   LÜTFEN EKRANIN ÖNÜNDE DURMAYIN   ·   ROOF CATS - NIGHT SHIFT',
      rooftopRage: 'ÇILDIRDI!',
      boothDrawTitle: 'SÜRE DOLDU — BERABERE!',
      boothDrawQuote: 'İki dövüşçü de eşit kaldı. Sıradaki meydan okuyan gelsin!',
      distractionLines: [
        'Ooo ayakkabıda %40 indirim...',
        'Şu latte çok güzel koktu ya...',
        'İçerideki atari salonu açık mı?!'
      ]
    }
  };

  SG.currentLang = 'tr';
  SG.t = (key) => SG.I18N[SG.currentLang][key];
  SG.getFighterDisplayName = function getFighterDisplayName(fighter, useShort) {
    if (!fighter) return '';
    if (SG.currentLang === 'en') {
      return useShort ? (fighter.shortEn || fighter.short || '') : (fighter.nameEn || fighter.name || '');
    }
    return useShort ? (fighter.short || fighter.shortEn || '') : (fighter.name || fighter.nameEn || '');
  };
})(window.StreetGrudge);
