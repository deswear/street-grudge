/**
 * Street Grudge v3 — SIDE-VIEW SPLIT-SCREEN "STREET FIGHTER SEARCH" ENGINE
 *
 * Classic 2D Side-View Street Fighter combat meets satirical open-city search!
 * - Left Screen: Player 1 starts on the WEST side and travels RIGHT (→)
 * - Right Screen: Rival (AI or P2) starts on the EAST side and travels LEFT (←)
 * - 3 Interconnected Vertical Floors: Underground Subway (0), City Street (1), Skybridge/Offices (2)
 * - Use [W] / [↑] at glowing Stairs & Elevators to switch floors and intercept your rival!
 * - The moment both fighters meet on the same floor, the split-screen SHATTERS into
 *   a classic single-screen 2D Street Fighter arena!
 * - If either fighter's Grudge Meter hits 0% before KO, they shrug & cancel the fight!
 */
window.StreetGrudge = window.StreetGrudge || {};

(function (SG) {
  'use strict';

  const STAGE_W = 5000;
  const GROUND_Y = 0; // Relative floor ground offset inside each floor band
  const GRAVITY = 1580;
  const BOOTH_DAMAGE_SCALE = 0.5;

  class SideFighterEngine {
    constructor(game) {
      this.game = game;
      this.active = false;
      this.is2P = false;
      this.p2HumanJoined = false;
      this.p2IdleTimer = 0;
      this.p2JoinTapCount = 0;
      this.p2JoinTapWindow = 0;
      this.roundIntroTimer = 0;
      this.merged = false;
      this.mergedEver = false;
      this.mergeFlash = 0;
      this.splitCrack = 0;

      this.p1 = null;
      this.p2 = null;
      this.cam1X = 400;
      this.cam2X = STAGE_W - 400;
      this.camMergedX = STAGE_W / 2;
      this.shake = 0;

      this.connectors = []; // Stairs & Elevators linking floors 0 <-> 1 <-> 2
      this.props = [];      // Destructible hydrants, trash cans, espresso carts
      this.projectiles = [];
      this.particles = [];
      this.popups = [];
      this.bgCars = [];
      this.peds = [];
      this.subwayTrainX = -600;
      this.roundTime = 0;
      this.activeDraft = null;
      this.matchTimeLimit = 0;
      this.attractMode = false;
      this.telemetry = null;
    }

    start(is2P, p1Template, p2Template, options = {}) {
      this.active = true;
      this.is2P = is2P;
      this.p2HumanJoined = false;
      this.p2IdleTimer = 0;
      this.p2JoinTapCount = 0;
      this.p2JoinTapWindow = 0;
      this.roundIntroTimer = options && options.attractMode ? 0 : 0.65;
      if (this.game && typeof this.game.releaseHeldKeys === 'function') this.game.releaseHeldKeys();
      const boothMode = options.mode === 'booth' || this.game.mode === 'booth';
      this.boothMode = boothMode;
      this.merged = boothMode;
      this.mergedEver = boothMode;
      this.mergeFlash = 0;
      this.shake = 0;
      this.roundTime = 0;
      this.activeDraft = options && options.draft ? options.draft : null;
      this.matchTimeLimit = options && typeof options.matchTimeLimit === 'number' && options.matchTimeLimit > 0
        ? options.matchTimeLimit
        : 0;
      this.attractMode = !!(options && options.attractMode);
      this.telemetry = options && options.telemetry ? options.telemetry : null;
      this.projectiles = [];
      this.particles = [];
      this.popups = [];

      // Floor 0 = Metro (Subway), Floor 1 = Sokak (Street), Floor 2 = Ofis/Üst Geçit (Skybridge)
      const boothSpawns = boothMode && SG.Booth && typeof SG.Booth.getBoothSpawnPositions === 'function'
        ? SG.Booth.getBoothSpawnPositions(options.seed, STAGE_W)
        : null;
      const p1StartFloor = 1;
      const p2StartFloor = 1;

      const p1StartX = boothSpawns ? boothSpawns.p1X : (STAGE_W / 2 - 150);
      const p2StartX = boothSpawns ? boothSpawns.p2X : (STAGE_W / 2 + 150);

      this.merged = true;
      this.mergedEver = true;

      this.p1 = this.createSideFighter(p1Template, 1, p1StartX, p1StartFloor, 1);
      this.p2 = this.createSideFighter(p2Template, is2P ? 2 : 0, p2StartX, p2StartFloor, -1);

      this.cam1X = this.p1.x;
      this.cam2X = this.p2.x;
      this.camMergedX = (this.p1.x + this.p2.x) / 2;

      this.buildStage();

      if (!boothMode && !this.merged) {
        const floorNames = this.getFloorNames();
        this.say(
          this.p1,
          SG.currentLang === 'tr'
            ? `SAĞA DOĞRU GİDİYORUM! (${floorNames[this.p1.floor]})`
            : `HEADING RIGHT! (${floorNames[this.p1.floor]})`,
          3.0
        );
        this.say(
          this.p2,
          SG.currentLang === 'tr'
            ? `SOLA DOĞRU GELİYORUM! (${floorNames[this.p2.floor]})`
            : `HEADING LEFT! (${floorNames[this.p2.floor]})`,
          3.0
        );
      }
    }

    getFloorNames() {
      return SG.currentLang === 'tr'
        ? ['KAT 0: METRO TÜNELİ', 'KAT 1: ANA CADDE', 'KAT 2: OFİS & ÜST GEÇİT']
        : ['FL 0: SUBWAY TUNNEL', 'FL 1: MAIN STREET', 'FL 2: OFFICE SKYBRIDGE'];
    }

    createSideFighter(tpl, playerNum, x, floor, facing) {
      const enFull = tpl.nameEn || tpl.name;
      const enShort = tpl.shortEn || tpl.short || enFull.slice(0, 4);
      return {
        id: tpl.id,
        name: playerNum === 1 ? tpl.name : (playerNum === 2 ? `P2 ${tpl.short || tpl.name}` : tpl.name),
        nameEn: playerNum === 1 ? enFull : (playerNum === 2 ? `P2 ${enShort}` : enFull),
        short: tpl.short || tpl.name.slice(0, 4),
        shortEn: enShort,
        playerNum, // 1 = P1, 2 = P2, 0 = AI
        isPlayer: playerNum > 0,
        isBoss: !!tpl.isBoss,
        arcadeStage: tpl.arcadeStage || 0,
        arcadeScale: tpl.arcadeScale || 1,
        x,
        y: 0, // Height above ground (0 = on floor, negative = jumping in air!)
        vx: 0,
        vy: 0,
        floor,
        facing, // 1 = right, -1 = left
        w: 44,
        h: 88,
        maxHp: tpl.maxHp || 130,
        hp: tpl.maxHp || 130,
        speed: (tpl.speed || 255) * 1.18,
        powerMult: tpl.powerMult || 1.0,
        giColor: tpl.giColor || '#f8fafc',
        trimColor: tpl.trimColor || '#111111',
        skinColor: tpl.skinColor || '#f5cfa0',
        hairColor: tpl.hairColor || '#1c1917',
        bandanaColor: tpl.bandanaColor || '#ef4444',
        specialKind: tpl.specialKind || 'fireball',
        specialName: tpl.specialNameTr && SG.currentLang === 'tr' ? tpl.specialNameTr : (tpl.specialNameEn || tpl.specialName || 'VOLT PULSE!'),
        specialColor: tpl.specialColor || '#f97316',
        taunts: tpl.taunts || ['NEREDESİN?!', 'BURAYA GEL!', 'VOLT PULSE!!'],

        grudge: 100,
        superMeter: 0,
        caffeineTimer: 0,
        geyserCd: 0,
        ko: false,
        crouching: false,
        blocking: false,
        wasBlocking: false,
        parryWindow: 0,

        attackType: null, // 'punch' | 'kick' | 'sweep' | 'uppercut' | 'cyclone' | 'shockwave' | 'lightning_blitz' | 'fireball' | 'super'
        attackTimer: 0,
        attackDuration: 0,
        attackHit: false,
        propHit: false,
        comboStep: 0,
        comboTimer: 0,
        cooldown: 0,
        specialCd: 0,
        dashTimer: 0,
        dashCd: 0,
        dashDir: 1,
        hitstun: 0,
        knockdown: 0,
        flashTimer: 0,
        invulnTimer: 0,
        floorSwitchCd: 0,
        walkCycle: 0,
        moveVelX: 0,
        landSquash: 0,
        lastStepBeat: 0,

        speech: '',
        speechTimer: 0,
        shoutCd: 0,
        mutterTimer: 4.0,

        // AI state
        aiState: SG.AI_STATES.WANDER,
        aiDecisionTimer: 0.2,
        aiDistractTimer: 0,
        footsiePhase: Math.random() * 6
      };
    }

    buildStage() {
      // Topographically spaced bays framing the Floor 1 duel (x=2500):
      // - Metro side-entrances (Floor 0 <-> 1) along the sidewalk
      // - Steel Fire-Escape / Rooftop Stairways (Floor 1 <-> 2, internal kind: 'elevator')
      this.connectors = [
        { x: 880,  from: 0, to: 1, kind: 'metro',    label: 'METRO YAN GİRİŞİ' },
        { x: 1600, from: 0, to: 1, kind: 'metro',    label: 'METRO YAN GİRİŞİ' },
        { x: 2290, from: 0, to: 1, kind: 'metro',    label: 'MERKEZ METRO' },
        { x: 3300, from: 0, to: 1, kind: 'metro',    label: 'UPTOWN METRO' },
        { x: 4240, from: 0, to: 1, kind: 'metro',    label: 'DOĞU METRO' },

        { x: 1360, from: 1, to: 2, kind: 'elevator', label: 'ÇATI MERDİVENİ (KAT 2)' },
        { x: 2050, from: 1, to: 2, kind: 'elevator', label: 'ÇATI MERDİVENİ (KAT 2)' },
        { x: 2760, from: 1, to: 2, kind: 'elevator', label: 'ÇATI MERDİVENİ (KAT 2)' },
        { x: 3760, from: 1, to: 2, kind: 'elevator', label: 'ÇATI MERDİVENİ (KAT 2)' },
        { x: 4480, from: 1, to: 2, kind: 'elevator', label: 'ÇATI MERDİVENİ (KAT 2)' }
      ];

      // Street props across floors with guaranteed >= 105px clearance from connectors & espresso carts
      const espressoF1 = [1840, 3180];
      const hasClearanceF1 = (px) => {
        for (const c of this.connectors) {
          if ((c.from === 1 || c.to === 1) && Math.abs(px - c.x) < 105) return false;
        }
        for (const ex of espressoF1) {
          if (Math.abs(px - ex) < 105) return false;
        }
        return true;
      };
      this.props = [];
      for (let x = 520; x < STAGE_W - 400; x += 480) {
        if (hasClearanceF1(x)) {
          this.props.push({ type: 'hydrant', x, floor: 1, broken: false, sprayTimer: 0 });
        }
        if (hasClearanceF1(x + 230)) {
          this.props.push({ type: 'trash', x: x + 230, floor: 1, broken: false });
        }
      }
      // Espresso refill kiosks on every floor!
      this.props.push({ type: 'espresso', x: 1840, floor: 1, cd: 0 });
      this.props.push({ type: 'espresso', x: 3180, floor: 1, cd: 0 });
      this.props.push({ type: 'espresso', x: 2500, floor: 2, cd: 0 });
      this.props.push({ type: 'espresso', x: 2240, floor: 0, cd: 0 });

      // Background street cars & pedestrians on Floor 1
      this.bgCars = [];
      const carCols = ['#ef4444', '#facc15', '#3b82f6', '#22c55e', '#f97316', '#a855f7'];
      for (let i = 0; i < 8; i++) {
        this.bgCars.push({
          x: Math.random() * STAGE_W,
          dir: i % 2 === 0 ? 1 : -1,
          speed: 170 + Math.random() * 110,
          color: carCols[i % carCols.length],
          isTaxi: i % 3 === 0
        });
      }

      this.peds = [];
      const shirtCols = ['#38bdf8', '#f472b6', '#fde047', '#34d399', '#e2e8f0'];
      for (let i = 0; i < 24; i++) {
        this.peds.push({
          x: 200 + Math.random() * (STAGE_W - 400),
          floor: i % 5 === 0 ? 0 : (i % 5 === 1 ? 2 : 1),
          dir: Math.random() < 0.5 ? 1 : -1,
          speed: 35 + Math.random() * 35,
          color: shirtCols[i % shirtCols.length],
          panic: 0,
          phase: Math.random() * 6
        });
      }
    }

    say(f, txt, dur = 2.4) {
      f.speech = txt;
      f.speechTimer = dur;
    }

    handleKeyDown(code) {
      if (!this.active || this.game.gameOver) return;
      if (this.roundIntroTimer > 0) return;
      const g = this.game;

      if (!this.is2P) {
        // 1P Controls (WASD / Arrows + J/K/L/U/Space/E)
        if (code === 'KeyW' || code === 'ArrowUp') this.tryUseConnectorOrJump(this.p1);
        else if (code === 'KeyJ' || code === 'KeyZ') this.startAttack(this.p1, 'punch');
        else if (code === 'KeyK' || code === 'KeyX') this.startAttack(this.p1, this.p1.crouching ? 'sweep' : 'kick');
        else if (code === 'KeyU' || code === 'KeyQ') this.startSpecial(this.p1);
        else if (code === 'Space') this.startDash(this.p1);
        else if (code === 'KeyE') this.shout(this.p1, this.p2);
      } else {
        // 2P Local Controls
        // P1: WASD + F(Punch) G(Kick) H(Block) T(Special) Space(Dash) E(Shout)
        if (code === 'KeyW') this.tryUseConnectorOrJump(this.p1);
        else if (code === 'KeyF') this.startAttack(this.p1, 'punch');
        else if (code === 'KeyG') this.startAttack(this.p1, this.p1.crouching ? 'sweep' : 'kick');
        else if (code === 'KeyT') this.startSpecial(this.p1);
        else if (code === 'Space') this.startDash(this.p1);
        else if (code === 'KeyE') this.shout(this.p1, this.p2);

        // P2: Arrows + J(Punch) K(Kick) L(Block) U(Special) RShift(Dash) O(Shout)
        // Enter excluded so modal lock never triggers P2; accidental single J/K/L/U tap won't freeze P2 AI!
        const p2ArrowKeys = ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'];
        const p2ActionKeys = ['KeyJ', 'KeyK', 'KeyL', 'KeyU', 'ShiftRight'];
        const isP2Key = p2ArrowKeys.includes(code) || p2ActionKeys.includes(code);
        if (isP2Key) {
          if (this.p2HumanJoined) {
            this.p2IdleTimer = 0;
          } else if (p2ArrowKeys.includes(code)) {
            this.activateP2Human();
          } else {
            this.p2JoinTapCount = this.p2JoinTapWindow > 0 ? this.p2JoinTapCount + 1 : 1;
            this.p2JoinTapWindow = 1.4;
            if (this.p2JoinTapCount >= 2) this.activateP2Human();
          }
        }
        if (this.p2HumanJoined) {
          if (code === 'ArrowUp') this.tryUseConnectorOrJump(this.p2);
          else if (code === 'KeyJ') this.startAttack(this.p2, 'punch');
          else if (code === 'KeyK') this.startAttack(this.p2, this.p2.crouching ? 'sweep' : 'kick');
          else if (code === 'KeyU') this.startSpecial(this.p2);
          else if (code === 'ShiftRight') this.startDash(this.p2);
        }
        if (code === 'KeyO') this.shout(this.p2, this.p1);
      }
    }

    activateP2Human() {
      if (!this.is2P || this.attractMode || this.p2HumanJoined) return;
      this.p2HumanJoined = true;
      this.p2IdleTimer = 0;
      this.p2JoinTapCount = 0;
      this.p2JoinTapWindow = 0;
      if (this.p2) {
        this.p2.blocking = false;
        this.spawnPopup(
          this.p2.x,
          -156,
          SG.currentLang === 'tr' ? '2P KATILDI!' : 'P2 JOINED!',
          '#38bdf8',
          0.88,
          this.p2.floor
        );
      }
    }

    tryUseConnectorOrJump(f) {
      if (f.ko || f.hitstun > 0 || f.knockdown > 0) return;
      // Check if standing in front of a Subway Stair or Office Elevator! (disabled in Booth single-floor mode)
      if (!this.boothMode && f.y === 0 && f.floorSwitchCd <= 0) {
        for (const c of this.connectors) {
          if (Math.abs(f.x - c.x) < 62 && (f.floor === c.from || f.floor === c.to)) {
            f.floor = (f.floor === c.from) ? c.to : c.from;
            f.floorSwitchCd = 0.55;
            this.game.sfx.subway();
            const names = this.getFloorNames();
            this.spawnPopup(f.x, -95, names[f.floor], '#38bdf8', 0.85, f.floor);
            return;
          }
        }
      }
      // Otherwise perform classic Street Fighter Jump!
      if (f.y === 0) {
        f.vy = -660;
        this.game.sfx.dash();
      }
    }

    recordTel(type, payload) {
      if (SG.Booth && this.telemetry) {
        SG.Booth.recordTelemetryEvent(this.telemetry, type, payload);
      }
    }

    isBannedFor(f, abilityId) {
      if (!SG.Booth || !this.activeDraft || !f) return false;
      return SG.Booth.isAbilityBanned(this.activeDraft, f.playerNum, abilityId);
    }

    startDash(f) {
      if (f.ko || f.hitstun > 0 || f.knockdown > 0 || f.dashTimer > 0 || f.dashCd > 0) return;
      if (this.isBannedFor(f, 'dash')) {
        this.recordTel('banned_attempt');
        this.spawnPopup(f.x, f.y - 128, 'DASH BANNED!', '#ef4444', 1.0, f.floor);
        return;
      }
      f.dashDir = f.facing;
      f.dashTimer = 0.16;
      f.dashCd = 0.58;
      f.invulnTimer = 0.16;
      this.game.sfx.dash();
      this.game.speedlineTimer = Math.max(this.game.speedlineTimer, 0.16);
    }

    startAttack(f, type) {
      if (f.ko || f.hitstun > 0 || f.knockdown > 0 || f.attackTimer > 0 || f.cooldown > 0) return;
      if (type === 'punch') {
        f.comboStep = f.comboTimer > 0 ? ((f.comboStep + 1) % 3) : 0;
        f.comboTimer = 0.65;
        f.attackType = 'punch';
        f.attackDuration = 0.19;
        f.attackTimer = 0.19;
        f.cooldown = 0.06;
      } else if (type === 'sweep') {
        f.attackType = 'sweep';
        f.attackDuration = 0.30;
        f.attackTimer = 0.30;
        f.cooldown = 0.16;
      } else {
        f.attackType = 'kick';
        f.attackDuration = 0.27;
        f.attackTimer = 0.27;
        f.cooldown = 0.13;
      }
      f.attackHit = false;
      f.propHit = false;
      this.game.sfx.punchSwing();
    }

    startSpecial(f) {
      if (f.ko || f.hitstun > 0 || f.knockdown > 0 || f.attackTimer > 0) return;

      // ULTRA PETTY SUPER ART when Super Meter == 100%!
      if (f.superMeter >= 100) {
        if (this.isBannedFor(f, 'super')) {
          this.recordTel('banned_attempt');
          this.spawnPopup(f.x, f.y - 128, 'SUPER BANNED!', '#ef4444', 1.05, f.floor);
          return;
        }
        this.recordTel('special');
        f.superMeter = 0;
        f.attackType = 'super';
        f.attackDuration = 0.52;
        f.attackTimer = 0.52;
        f.invulnTimer = 0.45;
        f.attackHit = true;
        f.propHit = false;
        this.game.sfx.ultraSuper();
        this.game.speedlineTimer = 0.7;
        this.game.screenFlash = 0.4;
        this.game.flashColor = 'rgba(255, 225, 53, ';
        this.shake = 16;
        this.say(f, SG.t('superBanner'), 1.8);
        this.game.showBanner(SG.t('superBanner'), f.name, 1.5);
        // Launch giant 3-hit Mega Hadouken Barrage!
        for (let i = 0; i < 3; i++) {
          this.projectiles.push({
            owner: f,
            x: f.x + f.facing * (35 + i * 34),
            y: -46,
            vx: f.facing * (660 + i * 40),
            floor: f.floor,
            r: 26,
            color: '#ffe135',
            dmg: Math.round(18 * f.powerMult),
            life: 1.1,
            heavy: true
          });
        }
        return;
      }

      if (f.specialCd > 0) return;
      if (this.isBannedFor(f, 'special')) {
        this.recordTel('banned_attempt');
        this.spawnPopup(f.x, f.y - 128, 'SPECIAL BANNED!', '#ef4444', 1.0, f.floor);
        return;
      }
      if (f.isPlayer && f.grudge < 40) {
        this.say(f, SG.currentLang === 'tr' ? 'Öfkem yetmiyor! (>%40)' : 'Not mad enough! (>40%)', 1.5);
        return;
      }
      this.recordTel('special');

      f.specialCd = 2.1;
      // Holding UP or jumping -> SHORYUKEN RISING UPPERCUT!
      const holdingUp = f.playerNum === 1
        ? (this.game.keys['KeyW'] || (!this.is2P && this.game.keys['ArrowUp']))
        : (f.playerNum === 2 && this.game.keys['ArrowUp']);

      const rageMult = f.grudge >= 70 ? 1.35 : 1;

      if (holdingUp || f.y < -10) {
        f.attackType = 'uppercut';
        f.attackDuration = 0.40;
        f.attackTimer = 0.40;
        f.attackHit = false;
        f.propHit = false;
        f.vy = -560;
        f.vx = f.facing * 260;
        f.invulnTimer = 0.25;
        this.game.sfx.special();
        this.say(f, 'SHORYU-KİN!!', 1.2);
        this.shake = 9;
      } else if (f.specialKind === 'cyclone' || f.specialKind === 'lariat') {
        f.attackType = 'cyclone';
        f.attackDuration = 0.38;
        f.attackTimer = 0.38;
        f.attackHit = false;
        f.propHit = false;
        f.vx = f.facing * 500;
        f.vy = -120;
        f.invulnTimer = 0.22;
        this.game.sfx.special();
        this.say(f, f.specialName, 1.2);
        this.shake = 9;
      } else if (f.specialKind === 'shockwave') {
        f.attackType = 'shockwave';
        f.attackDuration = 0.36;
        f.attackTimer = 0.36;
        f.attackHit = false;
        f.propHit = false;
        this.game.sfx.shockwave();
        this.say(f, f.specialName, 1.2);
        this.shake = 14;
        this.spawnParticles(f.x + f.facing * 42, -8, f.specialColor, 18, f.floor);
      } else if (f.specialKind === 'triple_flame') {
        f.attackType = 'fireball';
        f.attackDuration = 0.34;
        f.attackTimer = 0.34;
        f.attackHit = true;
        f.propHit = false;
        this.game.sfx.special();
        this.say(f, f.specialName, 1.2);
        const heights = [-26, -48, -70];
        const speeds = [540, 590, 640];
        for (let i = 0; i < 3; i++) {
          this.projectiles.push({
            owner: f,
            x: f.x + f.facing * (38 + i * 10),
            y: heights[i],
            vx: f.facing * speeds[i],
            floor: f.floor,
            r: 17,
            color: f.specialColor,
            dmg: Math.round(14 * f.powerMult * rageMult),
            life: 0.9,
            heavy: false
          });
        }
      } else if (f.specialKind === 'lightning_blitz') {
        f.attackType = 'lightning_blitz';
        f.attackDuration = 0.36;
        f.attackTimer = 0.36;
        f.attackHit = false;
        f.propHit = false;
        f.vx = f.facing * 640;
        f.vy = -85;
        f.invulnTimer = 0.25;
        f.grudge = Math.min(100, f.grudge + 8);
        this.game.sfx.special();
        this.say(f, f.specialName, 1.2);
        this.shake = 11;
        this.spawnParticles(f.x + f.facing * 32, -42, '#fde047', 16, f.floor);
        this.projectiles.push({
          owner: f,
          x: f.x + f.facing * 44,
          y: -46,
          vx: f.facing * 750,
          floor: f.floor,
          r: 20,
          color: '#38bdf8',
          dmg: Math.round(16 * f.powerMult * rageMult),
          life: 0.85,
          heavy: false
        });
      } else {
        // Classic Street Fighter HADOUKEN / PSYCHO Energy Wave!
        const speed = f.specialKind === 'psycho_beam' ? 680 : 590;
        f.attackType = 'fireball';
        f.attackDuration = 0.34;
        f.attackTimer = 0.34;
        f.attackHit = true;
        f.propHit = false;
        this.game.sfx.special();
        this.say(f, f.specialName, 1.2);
        this.projectiles.push({
          owner: f,
          x: f.x + f.facing * 42,
          y: -48,
          vx: f.facing * speed,
          floor: f.floor,
          r: f.specialKind === 'psycho_beam' ? 24 : 22,
          color: f.specialColor,
          dmg: Math.round(22 * f.powerMult * rageMult),
          life: 1.05,
          heavy: false
        });
      }
    }

    shout(shouter, target) {
      if (this.boothMode || this.game.mode === 'booth') return;
      if (shouter.ko || shouter.shoutCd > 0) return;
      shouter.shoutCd = 2.6;
      const lines = SG.t('playerShoutLines');
      this.say(shouter, lines[Math.floor(Math.random() * lines.length)], 2.0);
      this.game.sfx.shout();
      shouter.grudge = Math.min(100, shouter.grudge + 3);
      if (target && !target.ko) {
        const dirLbl = target.x > shouter.x
          ? (SG.currentLang === 'tr' ? 'SAĞDA →' : 'RIGHT →')
          : (SG.currentLang === 'tr' ? '← SOLDA' : '← LEFT');
        const flNames = this.getFloorNames();
        const distM = Math.round(Math.abs(target.x - shouter.x) / 10);
        this.game.showSoundCue(`♪ ${target.short}: ${distM}m ${dirLbl} • ${flNames[target.floor]}`);
        if (!target.isPlayer) {
          target.aiState = SG.AI_STATES.SEARCH;
          this.say(target, target.taunts[Math.floor(Math.random() * target.taunts.length)], 2.0);
        }
      }
    }

    spawnPopup(x, y, text, color, scale, floor) {
      this.popups.push({ x, y, vy: -58, text, color, scale, floor, life: 0.9, maxLife: 0.9 });
    }

    spawnParticles(x, y, color, count, floor) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 220;
        this.particles.push({
          x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 60,
          color, size: 4 + Math.random() * 4, floor, life: 0.35 + Math.random() * 0.25, maxLife: 0.6
        });
      }
    }

    applyHit(attacker, defender, type, customDmg = null) {
      if (defender.ko || defender.invulnTimer > 0 || attacker.floor !== defender.floor) return;

      const mult = attacker.powerMult * (attacker.grudge >= 70 ? 1.35 : (attacker.grudge < 35 ? 0.75 : 1.0));
      const baseTable = { punch: 10, uppercut: 22, shockwave: 24, cyclone: 20 };
      const rawBase = baseTable[type] || 16;
      const baseDamage = customDmg !== null ? customDmg : Math.round(rawBase * mult);
      let dmg = Math.max(1, Math.round(baseDamage * (this.boothMode ? BOOTH_DAMAGE_SCALE : 1)));

      const canGuard = defender.blocking && defender.hitstun <= 0 && defender.knockdown <= 0;

      // PERFECT PARRY CHECK!
      if (canGuard && defender.parryWindow > 0) {
        if (this.isBannedFor(defender, 'parry')) {
          this.recordTel('banned_attempt');
          this.spawnPopup(defender.x, defender.y - 128, 'PARRY BANNED!', '#ef4444', 0.95, defender.floor);
        } else {
          this.recordTel('parry');
          this.game.sfx.parry();
          this.game.hitstop = 0.09;
          this.game.screenFlash = 0.28;
          this.game.flashColor = 'rgba(255, 225, 53, ';
          defender.grudge = Math.min(100, defender.grudge + 12);
          defender.superMeter = Math.min(100, defender.superMeter + 24);
          attacker.hitstun = 0.55;
          attacker.vx = -attacker.facing * 240;
          this.spawnPopup(defender.x, defender.y - 152, 'PARRY!!', '#ffe135', 1.3, defender.floor);
          this.spawnParticles(defender.x, defender.y - 50, '#ffe135', 16, defender.floor);
          return;
        }
      }

      // Guard / Block check (Sweeps & ground shockwaves hit low unless crouching block!)
      const lowAttack = type === 'sweep' || type === 'shockwave';
      const blocked = canGuard && !(lowAttack && !defender.crouching);
      if (blocked) {
        dmg = Math.max(2, Math.round(dmg * 0.22));
        this.game.sfx.block();
        defender.vx = attacker.facing * 140;
        this.spawnPopup(defender.x, defender.y - 148, 'BLOCK!', '#38bdf8', 0.95, defender.floor);
        this.spawnParticles(defender.x, defender.y - 50, '#93c5fd', 8, defender.floor);
      } else {
        const heavy = (
          type === 'kick' || type === 'sweep' || type === 'uppercut' ||
          type === 'shockwave' || type === 'cyclone' || type === 'super' ||
          attacker.comboStep === 2
        );
        if (heavy) {
          this.game.sfx.hitHeavy();
          this.shake = 12;
          this.game.hitstop = 0.065;
          const words = ['WHAM!!', 'KRAK!!', 'SMASH!!', 'POW!!'];
          this.spawnPopup(defender.x, defender.y - 158, words[Math.floor(Math.random() * words.length)], '#ffe135', 1.25, defender.floor);
        } else {
          this.game.sfx.hitLight();
          this.shake = 6;
          this.game.hitstop = 0.032;
          this.spawnPopup(defender.x, defender.y - 148, 'POW!', '#fb923c', 1.0, defender.floor);
        }
        this.spawnParticles(defender.x, defender.y - 50, '#fde047', 12, defender.floor);
        defender.hitstun = heavy ? 0.34 : 0.20;
        defender.vx = attacker.facing * (heavy ? 360 : 170);
        if (type === 'uppercut' || type === 'sweep' || type === 'shockwave') {
          defender.vy = type === 'uppercut' ? -460 : -240;
          defender.knockdown = 0.55;
        }
      }

      defender.hp = Math.max(0, defender.hp - dmg);
      defender.flashTimer = 0.14;
      this.recordTel('hit');
      attacker.grudge = Math.min(100, attacker.grudge + 3.5);
      attacker.superMeter = Math.min(100, attacker.superMeter + (blocked ? 6 : 16));
      defender.superMeter = Math.min(100, defender.superMeter + 10);

      if (attacker.playerNum === 1) {
        this.game.comboCount++;
        this.game.comboTimer = 2.0;
        this.game.score += dmg * 15 * Math.min(5, this.game.comboCount);
      }

      if (defender.hp <= 0) {
        defender.ko = true;
        if (this.attractMode) {
          if (typeof this.game.restartAttractDemo === 'function') {
            this.game.restartAttractDemo();
          }
          return;
        }
        this.game.hitstop = 0.14;
        this.game.koSlowMoTimer = 0.40;
        this.shake = 18;
        this.game.screenFlash = 0.45;
        this.game.flashColor = null;
        this.game.sfx.koFanfare();
        this.game.showBanner('K.O.!!', `${attacker.name} WINS!`, 2.2);
        const outcome = this.is2P
          ? (attacker === this.p1 ? 'p1_win' : 'p2_win')
          : (attacker === this.p1 ? 'victory' : 'defeat');
        this.game.scheduleEndDay(outcome, 1.25);
      }
    }

    update(dt) {
      if (!this.active) return;
      this.shake = Math.max(0, this.shake - dt * 36);
      this.mergeFlash = Math.max(0, this.mergeFlash - dt);

      // Update subway train
      this.subwayTrainX += 760 * dt;
      if (this.subwayTrainX > STAGE_W + 900) this.subwayTrainX = -900;

      // Round-start READY... FIGHT! combat lock (prevents cheap-shot hits on frame 1)
      if (this.roundIntroTimer > 0) {
        this.roundIntroTimer = Math.max(0, this.roundIntroTimer - dt);
        this.p1.moveVelX = 0;
        this.p2.moveVelX = 0;
        for (let i = this.popups.length - 1; i >= 0; i--) {
          const pp = this.popups[i];
          pp.y += pp.vy * dt;
          pp.life -= dt;
          if (pp.life <= 0) this.popups.splice(i, 1);
        }
        return;
      }

      this.roundTime += dt;
      if (this.p2JoinTapWindow > 0) {
        this.p2JoinTapWindow = Math.max(0, this.p2JoinTapWindow - dt);
        if (this.p2JoinTapWindow === 0) this.p2JoinTapCount = 0;
      }

      const p1PrevX = this.p1.x;
      const p2PrevX = this.p2.x;

      if (this.is2P && !this.attractMode) {
        const k = this.game.keys || {};
        const p2ArrowHeld = !!(k.ArrowLeft || k.ArrowRight || k.ArrowUp || k.ArrowDown);
        const p2AnyHeld = !!(p2ArrowHeld || k.KeyJ || k.KeyK || k.KeyL || k.KeyU || k.ShiftRight);
        if (!this.p2HumanJoined && p2ArrowHeld) {
          this.activateP2Human();
        } else if (this.p2HumanJoined) {
          if (p2AnyHeld) {
            this.p2IdleTimer = 0;
          } else {
            this.p2IdleTimer += dt;
            if (this.p2IdleTimer >= 3.5) {
              this.p2HumanJoined = false;
              this.p2IdleTimer = 0;
              if (this.p2) {
                this.p2.blocking = false;
                this.spawnPopup(
                  this.p2.x,
                  -156,
                  SG.currentLang === 'tr' ? 'AI DEVRALDI!' : 'CPU TOOK OVER!',
                  '#38bdf8',
                  0.88,
                  this.p2.floor
                );
              }
            }
          }
        }
      }

      if (this.attractMode) {
        this.updateAiRival(this.p1, this.p2, dt);
        this.updateAiRival(this.p2, this.p1, dt);
      } else {
        this.updateFighter(this.p1, this.p2, dt);
        if (this.is2P && this.p2HumanJoined) this.updateFighter(this.p2, this.p1, dt);
        else this.updateAiRival(this.p2, this.p1, dt);
      }

      const safeDt = Math.max(dt, 0.001);
      this.p1.moveVelX = (this.p1.x - p1PrevX) / safeDt;
      this.p2.moveVelX = (this.p2.x - p2PrevX) / safeDt;

      if (this.matchTimeLimit > 0 && this.roundTime >= this.matchTimeLimit) {
        if (this.attractMode) {
          if (typeof this.game.restartAttractDemo === 'function') {
            this.game.restartAttractDemo();
          }
          return;
        }
        if (!this.game.pendingOutcome && !this.game.gameOver) {
          const p1Pct = this.p1.maxHp > 0 ? this.p1.hp / this.p1.maxHp : 0;
          const p2Pct = this.p2.maxHp > 0 ? this.p2.hp / this.p2.maxHp : 0;
          let outcome = 'draw';
          let sub = SG.currentLang === 'tr' ? 'BERABERE!' : 'DRAW!';
          if (p1Pct > p2Pct + 0.001) {
            outcome = this.is2P ? 'p1_win' : 'victory';
            sub = `${this.p1.name} WINS!`;
          } else if (p2Pct > p1Pct + 0.001) {
            outcome = this.is2P ? 'p2_win' : 'defeat';
            sub = `${this.p2.name} WINS!`;
          }
          this.game.sfx.koFanfare();
          this.game.showBanner('TIME UP!', sub, 2.0);
          this.game.scheduleEndDay(outcome, 1.0);
          return;
        }
      }

      // Check Split-Screen <-> Merged Street Fighter Arena transition (with hysteresis!)
      const sameFloor = this.p1.floor === this.p2.floor;
      const distX = Math.abs(this.p1.x - this.p2.x);
      const enterRange = Math.min(540, this.game.viewW * 0.62);
      const keepRange = Math.max(enterRange + 180, Math.min(760, this.game.viewW * 0.88));
      const shouldMerge = sameFloor && (this.merged ? distX <= keepRange : distX <= enterRange);

      if (shouldMerge) {
        if (!this.merged) {
          this.merged = true;
          this.mergeFlash = 0.55;
          this.shake = 12;
          this.game.sfx.challenger();
          if (!this.mergedEver) {
            this.mergedEver = true;
            this.game.showBanner(SG.t('mergedBanner'), SG.t('mergedSub'), 2.1);
          }
        }
        // Auto-face each other in true Street Fighter combat!
        if (this.p1.attackTimer <= 0 && this.p1.dashTimer <= 0) {
          this.p1.facing = this.p2.x >= this.p1.x ? 1 : -1;
        }
        if (this.p2.attackTimer <= 0 && this.p2.dashTimer <= 0) {
          this.p2.facing = this.p1.x >= this.p2.x ? 1 : -1;
        }
        const midX = (this.p1.x + this.p2.x) / 2;
        this.camMergedX += (midX - this.camMergedX) * Math.min(1, dt * 10);
      } else {
        this.merged = false;
        this.cam1X += (this.p1.x - this.cam1X) * Math.min(1, dt * 9);
        this.cam2X += (this.p2.x - this.cam2X) * Math.min(1, dt * 9);
      }

      // Adaptive BGM intensity!
      const musicMode = this.merged ? 'combat' : (this.p1.grudge < 30 ? 'chill' : 'explore');
      this.game.sfx.updateMusic(dt, musicMode);

      // Update props (hydrant water & espresso kiosks)
      for (const pr of this.props) {
        if (pr.cd > 0) pr.cd = Math.max(0, pr.cd - dt);
        if (pr.type === 'hydrant' && pr.broken && pr.sprayTimer > 0) {
          const hydrantGloballyBanned = this.isBannedFor(this.p1, 'hydrant') || this.isBannedFor(this.p2, 'hydrant');
          pr.sprayTimer -= dt;
          if (!hydrantGloballyBanned && Math.random() < dt * 24) {
            this.particles.push({
              x: pr.x, y: -24, vx: (Math.random() - 0.5) * 90, vy: -260 - Math.random() * 140,
              color: '#38bdf8', size: 5, floor: pr.floor, life: 0.45, maxLife: 0.45
            });
          }
          // Active Hydrant Geyser launches nearby grounded fighters into an Air Juggle!
          for (const f of [this.p1, this.p2]) {
            if (!f.ko && f.floor === pr.floor && f.y > -24 && (f.geyserCd || 0) <= 0 && Math.abs(f.x - pr.x) < 34) {
              if (this.isBannedFor(f, 'hydrant')) {
                f.geyserCd = 1.9;
                this.recordTel('banned_attempt');
                this.spawnPopup(f.x, -92, 'HYDRANT BANNED!', '#ef4444', 0.95, f.floor);
                continue;
              }
              f.geyserCd = 1.9;
              f.vy = -650;
              f.grudge = Math.min(100, f.grudge + 10);
              this.game.sfx.hydrant();
              this.spawnParticles(pr.x, -26, '#38bdf8', 12, pr.floor);
              this.spawnPopup(f.x, -92, 'GEYSER LAUNCH! 💦', '#38bdf8', 1.1, f.floor);
              this.say(f, SG.currentLang === 'tr' ? 'ÇORABIM ISLANDI!!' : 'MY SOCKS ARE SOAKED!!', 1.6);
            }
          }
        }
        if (pr.type === 'espresso' && pr.cd <= 0) {
          for (const f of [this.p1, this.p2]) {
            if (!f.ko && f.floor === pr.floor && Math.abs(f.x - pr.x) < 55) {
              pr.cd = 16;
              f.grudge = Math.min(100, f.grudge + 24);
              f.caffeineTimer = 5.5;
              this.game.sfx.pickup();
              this.spawnPopup(f.x, -100, '+24% GRUDGE! ☕', '#f97316', 1.15, f.floor);
            }
          }
        }
      }

      // Projectiles (Hadoukens & Ultra Beams!)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.x += pr.vx * dt;
        pr.life -= dt;
        if (Math.random() < dt * 35) {
          this.particles.push({
            x: pr.x, y: pr.y, vx: -pr.vx * 0.15, vy: (Math.random() - 0.5) * 40,
            color: pr.color, size: 5, floor: pr.floor, life: 0.2, maxLife: 0.2
          });
        }
        const target = pr.owner === this.p1 ? this.p2 : this.p1;
        if (!target.ko && target.floor === pr.floor && Math.abs(target.x - pr.x) < pr.r + 24) {
          const targetTop = target.y - (target.crouching ? 48 : 88);
          const targetBot = target.y;
          if (pr.y >= targetTop && pr.y <= targetBot) {
            this.applyHit(pr.owner, target, pr.heavy ? 'super' : 'fireball', pr.dmg);
            this.spawnParticles(pr.x, pr.y, pr.color, 14, pr.floor);
            this.projectiles.splice(i, 1);
            continue;
          }
        }
        if (pr.life <= 0 || pr.x < 0 || pr.x > STAGE_W) this.projectiles.splice(i, 1);
      }

      // Particles & Popups
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 420 * dt; pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.y += pp.vy * dt; pp.life -= dt;
        if (pp.life <= 0) this.popups.splice(i, 1);
      }
    }

    updateFighter(f, opponent, dt) {
      f.cooldown = Math.max(0, f.cooldown - dt);
      f.specialCd = Math.max(0, f.specialCd - dt);
      f.dashCd = Math.max(0, f.dashCd - dt);
      f.comboTimer = Math.max(0, f.comboTimer - dt);
      f.hitstun = Math.max(0, f.hitstun - dt);
      f.knockdown = Math.max(0, f.knockdown - dt);
      f.flashTimer = Math.max(0, f.flashTimer - dt);
      f.invulnTimer = Math.max(0, f.invulnTimer - dt);
      f.speechTimer = Math.max(0, f.speechTimer - dt);
      f.shoutCd = Math.max(0, f.shoutCd - dt);
      f.floorSwitchCd = Math.max(0, f.floorSwitchCd - dt);
      f.caffeineTimer = Math.max(0, f.caffeineTimer - dt);
      f.geyserCd = Math.max(0, (f.geyserCd || 0) - dt);
      f.parryWindow = Math.max(0, f.parryWindow - dt);
      f.landSquash = Math.max(0, (f.landSquash || 0) - dt * 0.9);

      if (f.playerNum === 1 && this.game.comboTimer > 0) {
        this.game.comboTimer -= dt;
        if (this.game.comboTimer <= 0) this.game.comboCount = 0;
      }

      if (f.ko) {
        this.applyPhysics(f, dt);
        return;
      }

      // Player input (only for human-controlled fighters; P2 starts on drop-in AI autopilot until a P2 key is pressed)
      const humanControlled = f.isPlayer && !this.attractMode && !(this.is2P && f.playerNum === 2 && !this.p2HumanJoined);
      if (humanControlled) {
        const keys = this.game.keys;
        let moveX = 0;
        let crouch = false;
        let block = false;

        if (!this.is2P) {
          if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
          if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;
          crouch = !!(keys['KeyS'] || keys['ArrowDown']);
          block = !!(keys['KeyL'] || keys['ShiftLeft'] || keys['ShiftRight']);
        } else if (f.playerNum === 1) {
          if (keys['KeyA']) moveX -= 1;
          if (keys['KeyD']) moveX += 1;
          crouch = !!keys['KeyS'];
          block = !!keys['KeyH'];
        } else {
          if (keys['ArrowLeft']) moveX -= 1;
          if (keys['ArrowRight']) moveX += 1;
          crouch = !!keys['ArrowDown'];
          block = !!keys['KeyL'];
        }

        const freeToAct = f.hitstun <= 0 && f.knockdown <= 0;
        f.crouching = crouch && freeToAct && f.y === 0 && f.attackTimer <= 0;
        if (block && !f.wasBlocking && freeToAct && f.attackTimer <= 0 && f.dashTimer <= 0) {
          f.parryWindow = 0.22; // Fresh block tap triggers Perfect Parry window!
        }
        f.wasBlocking = block;
        f.blocking = block && freeToAct && f.attackTimer <= 0 && f.dashTimer <= 0;

        if (freeToAct && f.dashTimer <= 0) {
          const spd = (f.caffeineTimer > 0 ? f.speed * 1.25 : f.speed) * (f.blocking ? 0.3 : (f.crouching ? 0.2 : (f.attackTimer > 0 ? 0.25 : 1)));
          if (moveX !== 0) {
            f.x += moveX * spd * dt;
            if (!this.merged) f.facing = moveX > 0 ? 1 : -1;
            f.walkCycle += dt * 13;
            this.game.walkedDist += Math.abs(moveX * spd * dt);
          }
        }
      }

      if (f.dashTimer > 0) {
        f.dashTimer -= dt;
        f.x += f.dashDir * 680 * dt;
      }

      this.applyPhysics(f, dt);

      // Melee Attack Hitbox Check across active frames!
      if (f.attackTimer > 0) {
        f.attackTimer -= dt;
        const activeStart = (f.attackType === 'uppercut' || f.attackType === 'cyclone' || f.attackType === 'lightning_blitz') ? 0.88 : 0.65;
        const activeEnd = 0.16;
        const inActiveFrames = f.attackTimer <= f.attackDuration * activeStart && f.attackTimer >= f.attackDuration * activeEnd;

        if (inActiveFrames && !f.attackHit && f.attackType !== 'fireball' && f.attackType !== 'super') {
          const reach = f.attackType === 'shockwave' ? 145
            : (f.attackType === 'lightning_blitz' ? 104 : (f.attackType === 'cyclone' ? 96 : (f.attackType === 'kick' || f.attackType === 'sweep' ? 88 : (f.attackType === 'uppercut' ? 82 : 74))));
          const maxDy = f.attackType === 'uppercut' ? 118 : ((f.attackType === 'cyclone' || f.attackType === 'lightning_blitz') ? 96 : 76);
          const minDx = f.attackType === 'shockwave' ? -65 : -18;
          if (opponent && !opponent.ko && opponent.floor === f.floor) {
            const dx = (opponent.x - f.x) * f.facing;
            const dy = Math.abs(opponent.y - f.y);
            if (dx >= minDx && dx <= reach && dy < maxDy) {
              f.attackHit = true;
              this.applyHit(f, opponent, f.attackType);
            }
          }
        }

        if (inActiveFrames && !f.propHit) {
          f.propHit = true;
          const propRange = f.attackType === 'shockwave' ? 115 : 48;
          // Hit street props (hydrants & trash cans)
          for (const pr of this.props) {
            if (pr.broken || pr.floor !== f.floor) continue;
            if ((pr.type === 'hydrant' || pr.type === 'trash') && Math.abs(pr.x - (f.x + f.facing * 45)) < propRange) {
              pr.broken = true;
              this.game.propsSmashed++;
              this.game.score += 150;
              if (pr.type === 'hydrant') {
                pr.sprayTimer = 12;
                this.game.sfx.hydrant();
                this.spawnPopup(pr.x, -120, 'SPLASH!!', '#38bdf8', 1.05, pr.floor);
              } else {
                this.game.sfx.hitLight();
                f.grudge = Math.min(100, f.grudge + 12);
                f.hp = Math.min(f.maxHp, f.hp + 14);
                this.spawnPopup(pr.x, -148, '+12% GRUDGE!', '#f97316', 0.95, pr.floor);
              }
            }
          }
        }
      }

      // GRUDGE / CALMING DOWN DRAIN!
      const drainRate = this.merged ? 0.25 : 1.50;
      f.grudge = Math.max(0, f.grudge - drainRate * dt);

      if (f.grudge < 35 && f.grudge > 0) {
        f.mutterTimer -= dt;
        if (f.mutterTimer <= 0 && f.speechTimer <= 0) {
          f.mutterTimer = 4.0;
          const lines = SG.t('playerLowGrudgeLines');
          this.say(f, lines[Math.floor(Math.random() * lines.length)], 2.3);
        }
      }

      // GRUDGE HITS 0% -> FIGHT CANCELED ("FORGOT WHY YOU WERE MAD!")
      if (f.grudge <= 0 && !this.game.gameOver && !this.game.pendingOutcome) {
        this.say(f, SG.currentLang === 'tr' ? 'Niye sinirlenmiştim ki? 🤷' : 'Wait... why was I mad? 🤷', 4.0);
        this.game.endDay('forgot');
      }
    }

    updateAiRival(r, p1, dt) {
      this.updateFighter(r, p1, dt);
      if (r.ko || r.hitstun > 0 || r.knockdown > 0) {
        r.blocking = false;
        r.crouching = false;
        return;
      }

      r.aiDecisionTimer -= dt;
      const dx = p1.x - r.x;
      const absDx = Math.abs(dx);

      if (!this.merged) {
        // AI aggressively chases player's floor & position
        r.blocking = false;
        r.crouching = false;

        if (r.floor !== p1.floor) {
          r.aiState = SG.AI_STATES.SEARCH;
          let bestC = null, bestD = Infinity;
          for (const c of this.connectors) {
            const leadsCloser = (r.floor === c.from && Math.abs(c.to - p1.floor) < Math.abs(r.floor - p1.floor))
                             || (r.floor === c.to && Math.abs(c.from - p1.floor) < Math.abs(r.floor - p1.floor));
            if (leadsCloser) {
              const d = Math.abs(c.x - r.x);
              if (d < bestD) { bestD = d; bestC = c; }
            }
          }
          if (bestC) {
            if (bestD < 56 && r.floorSwitchCd <= 0) {
              this.tryUseConnectorOrJump(r);
            } else {
              const dir = bestC.x > r.x ? 1 : -1;
              r.facing = dir;
              r.x += dir * (r.speed * 0.98) * dt;
              r.walkCycle += dt * 13;
            }
          }
        } else {
          r.aiState = SG.AI_STATES.SEARCH;
          const dir = dx >= 0 ? 1 : -1;
          r.facing = dir;
          r.x += dir * (r.speed * 0.98) * dt;
          r.walkCycle += dt * 13;
        }
      } else {
        // MERGED ACTIVE FOOTSIES AI (never stands frozen inside melee range)
        r.aiState = SG.AI_STATES.COMBAT;
        r.facing = dx >= 0 ? 1 : -1;
        r.footsiePhase = (r.footsiePhase || 0) + dt * 5.4;

        if (r.aiDecisionTimer <= 0) {
          const pace = r.arcadeScale || 1;
          r.aiDecisionTimer = (0.28 + Math.random() * 0.24) / pace;
          r.blocking = p1.attackTimer > 0 && absDx < 115 && Math.random() < Math.min(0.45, 0.25 * pace);
          if (!r.blocking) {
            if (p1.y < -30 && absDx < 110 && r.y === 0) {
              if (Math.random() < 0.55) this.startSpecial(r);
              else r.vy = -640;
            } else if (absDx < 92) {
              const roll = Math.random();
              if (roll < 0.42) this.startAttack(r, 'punch');
              else if (roll < 0.72) this.startAttack(r, 'kick');
              else if (roll < 0.88) this.startAttack(r, 'sweep');
              else this.startSpecial(r);
            } else if (absDx > 145 && absDx < 360 && r.specialCd <= 0 && Math.random() < 0.35) {
              this.startSpecial(r);
            } else if (absDx > 145 && r.dashCd <= 0 && Math.random() < 0.30) {
              this.startDash(r);
            } else if (absDx > 130 && Math.random() < 0.18 && r.y === 0) {
              r.vy = -640;
            }
          }
        }

        if (!r.blocking && r.attackTimer <= 0 && r.dashTimer <= 0) {
          if (absDx > 86) {
            r.x += r.facing * (r.speed * 0.92) * dt;
            r.walkCycle += dt * 13;
          } else {
            const dir = absDx < 52 ? -r.facing : (Math.sin(r.footsiePhase) >= 0 ? r.facing : -r.facing);
            r.x += dir * (r.speed * 0.42) * dt;
            r.walkCycle += dt * 9;
          }
        }
      }
    }

    applyPhysics(f, dt) {
      f.x += f.vx * dt;
      f.vx *= Math.pow(0.002, dt);
      f.x = Math.max(60, Math.min(STAGE_W - 60, f.x));

      if (f.y < 0 || f.vy !== 0) {
        const wasAirborne = f.y < -4;
        f.y += f.vy * dt;
        f.vy += GRAVITY * dt;
        if (f.y >= 0) {
          f.y = 0;
          f.vy = 0;
          if (wasAirborne) {
            f.landSquash = 0.14;
            this.spawnParticles(f.x - 12, -2, '#cbd5e1', 4, f.floor);
            this.spawnParticles(f.x + 12, -2, '#cbd5e1', 4, f.floor);
          }
        }
      }
    }

    /* =======================================================================
       SIDE-VIEW COMIC-BOOK STREET FIGHTER RENDERER (SPLIT-SCREEN + MERGED)
       ======================================================================= */
    render(ctx, vw, vh) {
      ctx.clearRect(0, 0, vw, vh);

      if (!this.merged) {
        const halfW = Math.floor(vw / 2);

        // LEFT SCREEN: P1
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, halfW, vh);
        ctx.clip();
        this.renderSideViewport(ctx, 0, 0, halfW, vh, this.cam1X, this.p1.floor, '[W]');
        ctx.restore();

        // RIGHT SCREEN: Rival / P2
        ctx.save();
        ctx.beginPath();
        ctx.rect(halfW, 0, vw - halfW, vh);
        ctx.clip();
        this.renderSideViewport(ctx, halfW, 0, vw - halfW, vh, this.cam2X, this.p2.floor, this.is2P ? '[↑]' : '[W]');
        ctx.restore();

        // Clean hairline split divider + single dark compact distance pill
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(halfW - 1, 0, 2, vh);

        const distM = Math.round(Math.abs(this.p2.x - this.p1.x) / 10);
        const pillW = 170, pillH = 26, pillY = 98;
        ctx.save();
        ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(halfW - pillW / 2, pillY, pillW, pillH, 13);
        else ctx.rect(halfW - pillW / 2, pillY, pillW, pillH);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px "Trebuchet MS", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${distM}m · FL${this.p1.floor} ↔ FL${this.p2.floor}`, halfW, pillY + 17);
        ctx.textAlign = 'left';
        ctx.restore();
      } else {
        // MERGED CLASSIC SINGLE-SCREEN STREET FIGHTER ARENA!
        this.renderSideViewport(ctx, 0, 0, vw, vh, this.camMergedX, this.p1.floor, this.is2P ? '[W]/[↑]' : '[W]');
      }

      // Dynamic Time-of-Day atmosphere & Speedlines
      this.game.renderer.drawTimeOfDayOverlay(ctx, vw, vh, this.game.dayMinutes);
      if (this.game.speedlineTimer > 0) {
        this.game.renderer.drawComicSpeedlines(ctx, vw, vh, this.game.speedlineTimer);
      }

      if (this.mergeFlash > 0) {
        ctx.fillStyle = `rgba(255, 225, 53, ${this.mergeFlash * 0.7})`;
        ctx.fillRect(0, 0, vw, vh);
      }

      if (this.game.screenFlash > 0) {
        const prefix = this.game.flashColor || 'rgba(255, 255, 255, ';
        ctx.fillStyle = `${prefix}${Math.min(0.65, this.game.screenFlash * 1.4)})`;
        ctx.fillRect(0, 0, vw, vh);
      }

      // Keep minimap hidden during Booth and merged combat so it never overlaps controls
      const mmCol = (typeof document !== 'undefined' && document.querySelector) ? document.querySelector('.minimap-col') : null;
      if (mmCol) mmCol.classList.toggle('hidden', this.boothMode || this.merged);
      if (!(this.boothMode || this.merged)) this.drawLinearMinimap();
    }

    renderMenuBackdrop(ctx, vw, vh) {
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, vw, vh);
      const stageImg = (typeof SG.getStageBg === 'function') ? SG.getStageBg(1) : null;
      if (stageImg && stageImg.naturalWidth > 0 && stageImg.naturalHeight > 0) {
        const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        const panX = (nowMs * 0.025) % 4000;
        this.drawParallaxStage(ctx, stageImg, 0, 0, vw, vh, panX, 0, 0);
      }
    }

    drawScreenTag(ctx, x, y, text, bg, fg) {
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.fillRect(x, y, 210, 28);
      ctx.strokeRect(x, y, 210, 28);
      ctx.fillStyle = fg;
      ctx.font = '900 14px Impact, sans-serif';
      ctx.fillText(text, x + 10, y + 19);
    }

    drawParallaxStage(ctx, img, vx, vy, vw, vh, camX, sx, sy) {
      const ir = img.naturalWidth / img.naturalHeight;
      const drawH = Math.ceil(vh * 1.03);
      const drawW = Math.ceil(drawH * ir);
      const scroll = -(camX * 0.35) + sx;
      const baseIdx = Math.floor(-scroll / drawW);
      const startX = vx + scroll + baseIdx * drawW;
      ctx.save();
      ctx.beginPath();
      ctx.rect(vx, vy, vw, vh);
      ctx.clip();
      for (let t = -1; startX + t * drawW < vx + vw + drawW; t++) {
        const idx = baseIdx + t;
        const tx = startX + t * drawW;
        if (tx + drawW < vx - 2) continue;
        if (Math.abs(idx) % 2 === 1) {
          ctx.save();
          ctx.translate(tx + drawW, vy + sy);
          ctx.scale(-1, 1);
          ctx.drawImage(img, 0, 0, drawW + 1, drawH);
          ctx.restore();
        } else {
          ctx.drawImage(img, tx, vy + sy, drawW + 1, drawH);
        }
      }
      // Subtle floor contact vignette so fighters and shadows read crisply
      const gTop = vy + Math.floor(vh * 0.72) + sy;
      const gGrad = ctx.createLinearGradient(0, gTop, 0, vy + vh);
      gGrad.addColorStop(0, 'rgba(10, 14, 24, 0)');
      gGrad.addColorStop(0.35, 'rgba(10, 14, 24, 0.22)');
      gGrad.addColorStop(1, 'rgba(10, 14, 24, 0.42)');
      ctx.fillStyle = gGrad;
      ctx.fillRect(vx, gTop, vw, vh - (gTop - vy));
      ctx.restore();
    }

    renderSideViewport(ctx, vx, vy, vw, vh, camX, floor, keyHint = '[W]') {
      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;
      const groundScreenY = vy + Math.floor(vh * 0.85) + sy;

      ctx.save();
      const stageImg = (typeof SG.getStageBg === 'function') ? SG.getStageBg(floor) : null;
      // Painted seamless mirrored parallax stage backdrop (with procedural fallback while loading!)
      if (stageImg) {
        this.drawParallaxStage(ctx, stageImg, vx, vy, vw, vh, camX, sx, sy);
        if (floor === 0) {
          // Passing Express Subway Train on background tracks!
          const trainScreenX = vx + vw / 2 + (this.subwayTrainX - camX);
          ctx.save();
          ctx.globalAlpha = 0.88;
          ctx.fillStyle = '#cbd5e1';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(trainScreenX, groundScreenY - 145, 620, 112, 16);
          else ctx.rect(trainScreenX, groundScreenY - 145, 620, 112);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(trainScreenX + 6, groundScreenY - 78, 608, 14);
          for (let w = 0; w < 6; w++) {
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(trainScreenX + 28 + w * 95, groundScreenY - 130, 64, 38, 6);
            else ctx.rect(trainScreenX + 28 + w * 95, groundScreenY - 130, 64, 38);
            ctx.fill(); ctx.stroke();
          }
          ctx.restore();
        }
      } else if (floor === 0) {
        // FLOOR 0: UNDERGROUND METRO SUBWAY TUNNEL
        const g = ctx.createLinearGradient(0, vy, 0, groundScreenY);
        g.addColorStop(0, '#0f172a');
        g.addColorStop(1, '#1e293b');
        ctx.fillStyle = g;
        ctx.fillRect(vx, vy, vw, vh);

        // Subway wall tiles + flickering fluorescent lights (parallax)
        const tileOff = -(camX * 0.7) % 160;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 2;
        for (let tx = vx + tileOff - 160; tx < vx + vw + 160; tx += 160) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(tx, vy + 95, 148, groundScreenY - vy - 115);
          ctx.strokeRect(tx, vy + 95, 148, groundScreenY - vy - 115);
          // Fluorescent ceiling bar
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(tx + 35, vy + 105, 80, 8);
          // Metro stripe
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(tx, groundScreenY - 120, 160, 18);
        }

        // Passing Express Subway Train in Background!
        const trainScreenX = vx + vw / 2 + (this.subwayTrainX - camX);
        ctx.fillStyle = '#cbd5e1';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.fillRect(trainScreenX, groundScreenY - 155, 620, 120);
        ctx.strokeRect(trainScreenX, groundScreenY - 155, 620, 120);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(trainScreenX, groundScreenY - 82, 620, 16);
        for (let w = 0; w < 6; w++) {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(trainScreenX + 26 + w * 96, groundScreenY - 138, 66, 42);
          ctx.strokeRect(trainScreenX + 26 + w * 96, groundScreenY - 138, 66, 42);
        }

        // Subway concrete platform floor + yellow safety line
        ctx.fillStyle = '#475569';
        ctx.fillRect(vx, groundScreenY, vw, vh - groundScreenY);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(vx, groundScreenY, vw, 10);
      } else if (floor === 2) {
        // FLOOR 2: UPTOWN OFFICE SKYBRIDGE / GLASS ATRIUM
        const g = ctx.createLinearGradient(0, vy, 0, groundScreenY);
        g.addColorStop(0, '#38bdf8');
        g.addColorStop(1, '#e0f2fe');
        ctx.fillStyle = g;
        ctx.fillRect(vx, vy, vw, vh);

        // Glass window mullions & skyline silhouettes
        const winOff = -(camX * 0.45) % 180;
        for (let wx = vx + winOff - 180; wx < vx + vw + 180; wx += 180) {
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(wx + 20, groundScreenY - 220, 75, 220);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(wx + 100, groundScreenY - 165, 65, 165);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(wx, vy); ctx.lineTo(wx, groundScreenY); ctx.stroke();
        }
        // Polished office marble floor
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(vx, groundScreenY, vw, vh - groundScreenY);
        ctx.fillStyle = '#111';
        ctx.fillRect(vx, groundScreenY, vw, 5);
      } else {
        // FLOOR 1: VIBRANT ARCADE STREET FIGHTER SUNSET CITY STREET!
        const g = ctx.createLinearGradient(0, vy, 0, groundScreenY);
        g.addColorStop(0, '#0f172a');
        g.addColorStop(0.28, '#0284c7');
        g.addColorStop(0.68, '#fb923c');
        g.addColorStop(1, '#fef08a');
        ctx.fillStyle = g;
        ctx.fillRect(vx, vy, vw, vh);

        // Glowing Arcade Sun Disc + Parallax Fluffy Comic Clouds!
        const sunX = vx + vw * 0.5;
        const sunG = ctx.createRadialGradient(sunX, groundScreenY - 220, 14, sunX, groundScreenY - 220, 160);
        sunG.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
        sunG.addColorStop(0.5, 'rgba(251, 146, 60, 0.35)');
        sunG.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = sunG;
        ctx.beginPath(); ctx.arc(sunX, groundScreenY - 220, 160, 0, Math.PI * 2); ctx.fill();

        const cloudOff = -(camX * 0.12) % 360;
        ctx.fillStyle = 'rgba(255, 247, 237, 0.72)';
        for (let clx = vx + cloudOff - 360; clx < vx + vw + 360; clx += 360) {
          ctx.beginPath();
          ctx.arc(clx + 70, vy + 120, 28, 0, Math.PI * 2);
          ctx.arc(clx + 102, vy + 112, 34, 0, Math.PI * 2);
          ctx.arc(clx + 138, vy + 122, 26, 0, Math.PI * 2);
          ctx.fill();
        }

        // Distant City Skyline Parallax with Lit Windows!
        const skyOff = -(camX * 0.25) % 260;
        for (let bx = vx + skyOff - 260; bx < vx + vw + 260; bx += 260) {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bx, groundScreenY - 295, 102, 295);
          ctx.fillStyle = '#334155';
          ctx.fillRect(bx + 110, groundScreenY - 230, 122, 230);
          // Warm lit skyscraper windows
          ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
          for (let wy = groundScreenY - 272; wy < groundScreenY - 195; wy += 20) {
            ctx.fillRect(bx + 14, wy, 14, 10);
            ctx.fillRect(bx + 42, wy, 14, 10);
            ctx.fillRect(bx + 70, wy, 14, 10);
          }
        }

        // Foreground Iconic Illustrated Storefronts with Striped Awnings & Neon Glow!
        const shops = [
          { col: '#b45309', accent: '#f59e0b', neon: '#fde047', name: 'CENTRAL LIBRARY' },
          { col: '#9f1239', accent: '#f43f5e', neon: '#fb7185', name: 'DRAGON RAMEN' },
          { col: '#3730a3', accent: '#6366f1', neon: '#38bdf8', name: 'ARCADE 1991' },
          { col: '#0369a1', accent: '#38bdf8', neon: '#fef08a', name: 'LATTE LAB' },
          { col: '#9d174d', accent: '#ec4899', neon: '#f472b6', name: 'SNEAKER SHOP' },
          { col: '#115e59', accent: '#14b8a6', neon: '#4ade80', name: '24H BODEGA' }
        ];
        const shopW = 340;
        const startIdx = Math.max(0, Math.floor((camX - vw) / shopW));
        const endIdx = Math.min(Math.ceil(STAGE_W / shopW), Math.ceil((camX + vw) / shopW) + 1);
        for (let i = startIdx; i <= endIdx; i++) {
          const shop = shops[i % shops.length];
          const bx = vx + vw / 2 + (i * shopW - camX) + sx;
          // Building facade gradient
          const fg = ctx.createLinearGradient(bx, groundScreenY - 205, bx, groundScreenY);
          fg.addColorStop(0, shop.accent); fg.addColorStop(1, shop.col);
          ctx.fillStyle = fg; ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
          ctx.fillRect(bx, groundScreenY - 205, shopW - 22, 205);
          ctx.strokeRect(bx, groundScreenY - 205, shopW - 22, 205);

          // Glowing Neon Signboard
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(bx + 22, groundScreenY - 182, shopW - 66, 36);
          ctx.strokeStyle = shop.neon; ctx.lineWidth = 2.5;
          ctx.strokeRect(bx + 22, groundScreenY - 182, shopW - 66, 36);
          ctx.fillStyle = shop.neon;
          ctx.font = '900 17px Impact, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(shop.name, bx + (shopW - 22) / 2, groundScreenY - 158);
          ctx.textAlign = 'left';

          // Striped Comic Shop Awning
          ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
          for (let ax = 16; ax < shopW - 44; ax += 24) {
            ctx.fillStyle = ((ax - 16) / 24) % 2 === 0 ? '#ffffff' : shop.accent;
            ctx.fillRect(bx + ax, groundScreenY - 134, 24, 18);
            ctx.strokeRect(bx + ax, groundScreenY - 134, 24, 18);
          }

          // Illuminated Shop Windows with diagonal glass reflection!
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(bx + 26, groundScreenY - 110, 92, 74); ctx.strokeRect(bx + 26, groundScreenY - 110, 92, 74);
          ctx.fillRect(bx + 195, groundScreenY - 110, 92, 74); ctx.strokeRect(bx + 195, groundScreenY - 110, 92, 74);
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.beginPath(); ctx.moveTo(bx + 36, groundScreenY - 110); ctx.lineTo(bx + 54, groundScreenY - 110); ctx.lineTo(bx + 32, groundScreenY - 36); ctx.lineTo(bx + 26, groundScreenY - 36); ctx.closePath(); ctx.fill();

          // Vintage Streetlamp Post between shops!
          const lx = bx + shopW - 11;
          ctx.fillStyle = '#1e293b'; ctx.fillRect(lx - 3, groundScreenY - 175, 6, 175);
          ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(lx, groundScreenY - 178, 8, 0, Math.PI * 2); ctx.fill();
          const lg = ctx.createRadialGradient(lx, groundScreenY - 178, 4, lx, groundScreenY - 178, 52);
          lg.addColorStop(0, 'rgba(254,240,138,0.45)'); lg.addColorStop(1, 'rgba(254,240,138,0)');
          ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, groundScreenY - 178, 52, 0, Math.PI * 2); ctx.fill();
        }

        // Perspective Sidewalk Tiles + Asphalt Road with Dashed Lane! (no flat block cars)
        ctx.fillStyle = '#d6d3d1'; ctx.fillRect(vx, groundScreenY, vw, 34);
        ctx.fillStyle = '#1e293b'; ctx.fillRect(vx, groundScreenY + 34, vw, vh - groundScreenY - 34);
        ctx.fillStyle = '#111';
        ctx.fillRect(vx, groundScreenY, vw, 4);
        ctx.fillRect(vx, groundScreenY + 34, vw, 4);
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 4; ctx.setLineDash([28, 22]);
        ctx.beginPath(); ctx.moveTo(vx, groundScreenY + 72); ctx.lineTo(vx + vw, groundScreenY + 72); ctx.stroke();
        ctx.setLineDash([]);
      }

      // Always-visible diegetic side-entry Metro & steel Fire-Escape stairs in multi-floor modes (hidden in Booth mode)
      if (!this.boothMode) {
        const showPrompt = !this.merged || Math.abs(this.p1.x - this.p2.x) > 420;
        for (const c of this.connectors) {
          if (c.from !== floor && c.to !== floor) continue;
          const cx = vx + vw / 2 + (c.x - camX) + sx;
          if (cx < vx - 110 || cx > vx + vw + 110) continue;
          const goUp = floor === c.from;
          const isMetro = c.kind === 'metro';
          const p1Near = this.p1 && this.p1.floor === floor && Math.abs(this.p1.x - c.x) < 96;
          const p2Near = this.p2 && this.p2.floor === floor && Math.abs(this.p2.x - c.x) < 96;
          const near = p1Near || p2Near;
          ctx.save();

          if (isMetro) {
            // Side-entry Metro stairwell seated along the sidewalk strip (never cuts into asphalt road)
            const w = 82;
            const leftX = cx - w / 2;
            const rightX = cx + w / 2;
            const baseY = groundScreenY - 4;
            const postX = leftX;
            const signY = baseY - 78;

            if (floor === 1) {
              // Dark stairwell enclosure behind balustrade descending left-to-right into cyan underground glow
              ctx.fillStyle = '#0f172a';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(leftX + 4, baseY);
              ctx.lineTo(rightX, baseY);
              ctx.lineTo(rightX, baseY - 30);
              ctx.lineTo(leftX + 4, baseY - 6);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();

              // Soft cyan glow from underground tunnel
              const subGlow = ctx.createLinearGradient(leftX, baseY - 4, rightX, baseY - 22);
              subGlow.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
              subGlow.addColorStop(1, 'rgba(56, 189, 248, 0.28)');
              ctx.fillStyle = subGlow;
              ctx.fillRect(leftX + 10, baseY - 26, w - 12, 24);

              // Diagonal descending concrete steps
              ctx.strokeStyle = '#64748b';
              ctx.lineWidth = 2;
              for (let s = 0; s < 5; s++) {
                const stX = leftX + 12 + s * 13;
                const stY = baseY - 4 - s * 4.2;
                ctx.beginPath();
                ctx.moveTo(stX, stY);
                ctx.lineTo(stX + 11, stY);
                ctx.stroke();
              }

              // Sloped glass & iron canopy hood protecting side stairs
              ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(leftX + 2, baseY - 58);
              ctx.lineTo(rightX + 4, baseY - 46);
              ctx.lineTo(rightX + 4, baseY - 38);
              ctx.lineTo(leftX + 2, baseY - 50);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              // Canopy trim & right support post
              ctx.strokeStyle = near ? '#7dd3fc' : '#38bdf8';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(leftX + 3, baseY - 54);
              ctx.lineTo(rightX + 3, baseY - 42);
              ctx.stroke();
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(rightX, baseY);
              ctx.lineTo(rightX, baseY - 40);
              ctx.stroke();

              // Matte wrought-iron balustrade railing along sidewalk edge
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(leftX + 8, baseY - 22);
              ctx.lineTo(rightX, baseY - 34);
              ctx.stroke();
              ctx.strokeStyle = near ? '#38bdf8' : '#64748b';
              ctx.lineWidth = 1.6;
              for (let bx = leftX + 14; bx < rightX; bx += 12) {
                const topY = baseY - 22 - ((bx - (leftX + 8)) / (w - 8)) * 12;
                ctx.beginPath();
                ctx.moveTo(bx, baseY);
                ctx.lineTo(bx, topY);
                ctx.stroke();
              }
            } else {
              // Floor 0 platform exit staircase climbing left-to-right up toward street light
              ctx.fillStyle = '#1e293b';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(leftX, baseY);
              ctx.lineTo(rightX, baseY);
              ctx.lineTo(rightX, baseY - 78);
              ctx.lineTo(leftX + 8, baseY - 12);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();

              // Warm daylight spill from street exit above
              const exitGlow = ctx.createLinearGradient(rightX, baseY - 78, leftX, baseY);
              exitGlow.addColorStop(0, 'rgba(254, 243, 199, 0.34)');
              exitGlow.addColorStop(1, 'rgba(254, 243, 199, 0.02)');
              ctx.fillStyle = exitGlow;
              ctx.fillRect(rightX - 36, baseY - 76, 34, 62);

              // Ascending concrete steps
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 2;
              for (let s = 0; s < 6; s++) {
                const stX = leftX + 10 + s * 11;
                const stY = baseY - 8 - s * 10;
                ctx.beginPath();
                ctx.moveTo(stX, stY);
                ctx.lineTo(stX + 12, stY);
                ctx.stroke();
              }
              // Handrail
              ctx.strokeStyle = near ? '#38bdf8' : '#64748b';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(leftX + 6, baseY - 24);
              ctx.lineTo(rightX, baseY - 86);
              ctx.stroke();
            }

            // Entrance post & dark-slate cyan-rimmed M roundel
            ctx.strokeStyle = '#1e1c20';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(postX, baseY);
            ctx.lineTo(postX, signY + 11);
            ctx.stroke();
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(postX, baseY);
            ctx.lineTo(postX, signY + 11);
            ctx.stroke();

            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = '#1e1c20';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(postX, signY, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = near ? '#7dd3fc' : '#38bdf8';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(postX, signY, 9.8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#f8fafc';
            ctx.font = '900 11.5px "Trebuchet MS", "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('M', postX, signY + 0.5);

            // Compact exit plate on Floor 0
            if (floor === 0) {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(rightX - 30, baseY - 94, 30, 13);
              ctx.fillStyle = '#fde047';
              ctx.font = 'bold 9.5px "Trebuchet MS", "Segoe UI", sans-serif';
              ctx.fillText('▲ 1', rightX - 15, baseY - 87);
            }
          } else {
            // Steel Fire-Escape / Rooftop Stairway (replaces unrealistic storefront elevator box)
            const baseY = floor === 1 ? groundScreenY - 8 : groundScreenY - 4;
            if (floor === 1) {
              const span = 40;
              const rxL = cx - span / 2;
              const rxR = cx + span / 2;
              const topY = baseY - 210;
              const midY = baseY - 104;
              const ladderBotY = near ? baseY : baseY - 34;

              // Concrete sidewalk footing pads
              ctx.fillStyle = '#475569';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2;
              ctx.fillRect(rxL - 6, baseY - 4, 12, 6);
              ctx.strokeRect(rxL - 6, baseY - 4, 12, 6);
              ctx.fillRect(rxR - 6, baseY - 4, 12, 6);
              ctx.strokeRect(rxR - 6, baseY - 4, 12, 6);

              // Twin vertical dark-iron support stanchions
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(rxL, baseY);
              ctx.lineTo(rxL, topY);
              ctx.moveTo(rxR, baseY);
              ctx.lineTo(rxR, topY);
              ctx.stroke();
              ctx.strokeStyle = near ? '#94a3b8' : '#334155';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.moveTo(rxL, baseY);
              ctx.lineTo(rxL, topY);
              ctx.moveTo(rxR, baseY);
              ctx.lineTo(rxR, topY);
              ctx.stroke();

              // Diagonal zig-zag steel stairs from mid landing up to Floor 2 roofline
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.moveTo(rxL - 6, midY);
              ctx.lineTo(rxR + 6, topY + 26);
              ctx.stroke();
              ctx.strokeStyle = '#475569';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(rxL - 6, midY);
              ctx.lineTo(rxR + 6, topY + 26);
              ctx.stroke();
              // Treads along zig-zag flight
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 1.6;
              for (let s = 1; s <= 6; s++) {
                const frac = s / 7;
                const tx = (rxL - 4) + (span + 8) * frac;
                const ty = midY - (midY - (topY + 26)) * frac;
                ctx.beginPath();
                ctx.moveTo(tx - 5, ty);
                ctx.lineTo(tx + 5, ty);
                ctx.stroke();
              }

              // Mid-level iron balcony landing & railing
              ctx.fillStyle = '#1e293b';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2.5;
              ctx.fillRect(rxL - 10, midY - 4, span + 20, 8);
              ctx.strokeRect(rxL - 10, midY - 4, span + 20, 8);
              ctx.strokeStyle = near ? '#38bdf8' : '#64748b';
              ctx.lineWidth = 1.8;
              ctx.strokeRect(rxL - 10, midY - 26, span + 20, 22);
              for (let bx = rxL - 2; bx <= rxR + 2; bx += 9) {
                ctx.beginPath();
                ctx.moveTo(bx, midY - 26);
                ctx.lineTo(bx, midY - 4);
                ctx.stroke();
              }

              // Retractable lower drop-ladder (lowers to sidewalk when a fighter approaches)
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 4;
              ctx.beginPath();
              ctx.moveTo(rxL + 8, midY + 4);
              ctx.lineTo(rxL + 8, ladderBotY);
              ctx.moveTo(rxR - 8, midY + 4);
              ctx.lineTo(rxR - 8, ladderBotY);
              ctx.stroke();
              ctx.strokeStyle = near ? '#fde047' : '#64748b';
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.moveTo(rxL + 8, midY + 4);
              ctx.lineTo(rxL + 8, ladderBotY);
              ctx.moveTo(rxR - 8, midY + 4);
              ctx.lineTo(rxR - 8, ladderBotY);
              ctx.stroke();
              for (let ry = midY + 14; ry < ladderBotY - 2; ry += 12) {
                ctx.beginPath();
                ctx.moveTo(rxL + 8, ry);
                ctx.lineTo(rxR - 8, ry);
                ctx.stroke();
              }

              // Compact amber ▲ 2 sign plate on balcony rail
              ctx.fillStyle = '#0f172a';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2;
              ctx.fillRect(cx - 17, midY - 23, 34, 15);
              ctx.strokeRect(cx - 17, midY - 23, 34, 15);
              ctx.fillStyle = '#fde047';
              ctx.font = 'bold 9.5px "Trebuchet MS", "Segoe UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('▲ 2', cx, midY - 15.5);
            } else {
              // Floor 2 rooftop stairwell guardrail + descending steel steps
              const fw = 64;
              const fx = cx - fw / 2;
              ctx.fillStyle = '#0f172a';
              ctx.strokeStyle = '#1e1c20';
              ctx.lineWidth = 2.5;
              ctx.fillRect(fx, baseY - 24, fw, 26);
              ctx.strokeRect(fx, baseY - 24, fw, 26);
              ctx.strokeStyle = '#64748b';
              ctx.lineWidth = 1.8;
              for (let s = 0; s < 4; s++) {
                ctx.beginPath();
                ctx.moveTo(fx + 6 + s * 12, baseY - 20 + s * 5);
                ctx.lineTo(fx + 22 + s * 12, baseY - 20 + s * 5);
                ctx.stroke();
              }
              ctx.strokeStyle = near ? '#38bdf8' : '#94a3b8';
              ctx.lineWidth = 2;
              ctx.strokeRect(fx, baseY - 40, fw, 16);
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(cx - 17, baseY - 58, 34, 15);
              ctx.strokeRect(cx - 17, baseY - 58, 34, 15);
              ctx.fillStyle = '#fde047';
              ctx.font = 'bold 9.5px "Trebuchet MS", "Segoe UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('▼ 1', cx, baseY - 50.5);
            }
          }

          if (near && showPrompt) {
            const arrow = goUp ? '▲' : '▼';
            const stairLabel = SG.currentLang === 'tr'
              ? (goUp ? 'ÇATI MERDİVENİ' : 'CADDE MERDİVENİ')
              : (goUp ? 'ROOF STAIRS' : 'STREET STAIRS');
            const label = isMetro
              ? `${keyHint} METRO ${arrow}`
              : `${keyHint} ${stairLabel} ${arrow}`;
            const pw = isMetro ? 104 : 138;
            const ph = 20;
            const py = isMetro ? groundScreenY - 102 : (floor === 1 ? groundScreenY - 148 : groundScreenY - 82);
            ctx.fillStyle = 'rgba(11, 18, 32, 0.92)';
            ctx.strokeStyle = isMetro ? 'rgba(56, 189, 248, 0.78)' : 'rgba(253, 224, 71, 0.78)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(cx - pw / 2, py, pw, ph, 4);
            else ctx.rect(cx - pw / 2, py, pw, ph);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 10px "Trebuchet MS", "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(label, cx, py + 13.5);
          }
          ctx.restore();
        }
      }

      // Draw Props on this floor (Painted RGBA Sprites with Procedural Fallback!)
      for (const pr of this.props) {
        if (pr.floor !== floor) continue;
        const px = vx + vw / 2 + (pr.x - camX) + sx;
        if (px < vx - 80 || px > vx + vw + 80) continue;
        const pImg = (typeof SG.getPropSprite === 'function') ? SG.getPropSprite(pr.type) : null;
        if (pr.type === 'hydrant') {
          const hydrantBanned = this.isBannedFor(this.p1, 'hydrant') || this.isBannedFor(this.p2, 'hydrant');
          if (pImg) {
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.32)';
            ctx.beginPath(); ctx.ellipse(px, groundScreenY + 3, 18, 5, 0, 0, Math.PI * 2); ctx.fill();
            if (pr.broken) {
              ctx.translate(px, groundScreenY);
              ctx.rotate(0.45);
              ctx.globalAlpha = 0.85;
              ctx.drawImage(pImg, -20, -28, 40, 32);
            } else {
              if (hydrantBanned) ctx.globalAlpha = 0.55;
              ctx.drawImage(pImg, px - 24, groundScreenY - 48, 48, 50);
            }
            ctx.restore();
          } else {
            ctx.fillStyle = pr.broken ? '#991b1b' : '#ef4444';
            ctx.strokeStyle = '#111';
            ctx.lineWidth = 2.5;
            ctx.fillRect(px - 10, groundScreenY - (pr.broken ? 14 : 34), 20, pr.broken ? 14 : 34);
            ctx.strokeRect(px - 10, groundScreenY - (pr.broken ? 14 : 34), 20, pr.broken ? 14 : 34);
          }
          if (hydrantBanned) {
            ctx.save();
            ctx.strokeStyle = '#ef4444';
            ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(px, groundScreenY - 26, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(px - 8, groundScreenY - 34);
            ctx.lineTo(px + 8, groundScreenY - 18);
            ctx.stroke();
            ctx.restore();
          }
        } else if (pr.type === 'trash' && !pr.broken) {
          if (pImg) {
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.32)';
            ctx.beginPath(); ctx.ellipse(px, groundScreenY + 3, 20, 5.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.drawImage(pImg, px - 25, groundScreenY - 52, 50, 54);
            ctx.restore();
          } else {
            ctx.fillStyle = '#64748b';
            ctx.strokeStyle = '#111';
            ctx.lineWidth = 2.5;
            ctx.fillRect(px - 15, groundScreenY - 38, 30, 38);
            ctx.strokeRect(px - 15, groundScreenY - 38, 30, 38);
          }
        } else if (pr.type === 'espresso') {
          if (pImg) {
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.34)';
            ctx.beginPath(); ctx.ellipse(px, groundScreenY + 4, 42, 7, 0, 0, Math.PI * 2); ctx.fill();
            if (pr.cd > 0) ctx.globalAlpha = 0.55;
            ctx.drawImage(pImg, px - 48, groundScreenY - 94, 96, 98);
            ctx.restore();
          } else {
            ctx.fillStyle = pr.cd <= 0 ? '#f97316' : '#64748b';
            ctx.strokeStyle = '#111';
            ctx.lineWidth = 3;
            ctx.fillRect(px - 28, groundScreenY - 62, 56, 62);
            ctx.strokeRect(px - 28, groundScreenY - 62, 56, 62);
          }
          ctx.fillStyle = pr.cd <= 0 ? '#ffe135' : '#cbd5e1';
          ctx.font = 'bold 11px "Courier New", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(pr.cd <= 0 ? '☕ ESPRESSO' : `${Math.ceil(pr.cd)}s`, px, groundScreenY - 98);
          ctx.textAlign = 'left';
        }
      }

      // Draw Fighters on this floor!
      if (this.p2.floor === floor) this.drawSideFighterSprite(ctx, this.p2, vx + vw / 2 + (this.p2.x - camX) + sx, groundScreenY);
      if (this.p1.floor === floor) this.drawSideFighterSprite(ctx, this.p1, vx + vw / 2 + (this.p1.x - camX) + sx, groundScreenY);

      // Draw Hadouken Projectiles
      for (const pr of this.projectiles) {
        if (pr.floor !== floor) continue;
        const px = vx + vw / 2 + (pr.x - camX) + sx;
        const py = groundScreenY + pr.y;
        ctx.fillStyle = pr.color;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py, pr.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(px + (pr.vx > 0 ? 5 : -5), py, pr.r * 0.48, 0, Math.PI * 2); ctx.fill();
      }

      // Particles (inkless directional impact sparks & soft footstep dust)
      for (const pt of this.particles) {
        if (pt.floor !== floor) continue;
        const px = vx + vw / 2 + (pt.x - camX) + sx;
        const py = groundScreenY + pt.y;
        const lifeRatio = Math.max(0, pt.life / pt.maxLife);
        const speed = Math.hypot(pt.vx || 0, pt.vy || 0);
        ctx.save();
        if (speed > 65) {
          const ang = Math.atan2(pt.vy || 0, pt.vx || 0);
          const len = Math.min(18, Math.max(6, speed * 0.045)) * (0.55 + lifeRatio * 0.45);
          ctx.globalAlpha = lifeRatio;
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = Math.max(1.5, pt.size * 0.52);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px - Math.cos(ang) * len, py - Math.sin(ang) * len);
          ctx.lineTo(px + Math.cos(ang) * (len * 0.3), py + Math.sin(ang) * (len * 0.3));
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.1, pt.size * 0.25), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = lifeRatio * 0.55;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.5, pt.size * 0.8), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Popups ("POW!", "PARRY!!", "KRAK!!")
      for (const pp of this.popups) {
        if (pp.floor !== floor) continue;
        const px = vx + vw / 2 + (pp.x - camX) + sx;
        const py = groundScreenY + pp.y;
        ctx.save();
        ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife);
        ctx.font = `900 ${Math.round(26 * pp.scale)}px Impact, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#111';
        ctx.strokeText(pp.text, px, py);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, px, py);
        ctx.restore();
      }

      ctx.restore();
    }

    drawSideFighterSprite(ctx, f, sx, groundY) {
      const fy = groundY + f.y;
      ctx.save();

      // Grounded dual-contact shadow directly under boots
      const shadowScale = Math.max(0.42, 1 + f.y / 300);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(sx, groundY + 3, 44 * shadowScale, 11 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.beginPath();
      ctx.ellipse(sx, groundY + 1, 34 * shadowScale, 7.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(sx, fy);

      // Painted cel-shaded arcade sprite (3-part articulated rig: back leg, front leg, upper body)
      const sfSprite = (typeof SG.getFighterSprite === 'function') ? SG.getFighterSprite(f.id) : null;
      if (sfSprite) {
        const hitWhite = f.flashTimer > 0;
        const crouchScaleY = f.crouching ? 0.74 : 1.0;
        const tSec = performance.now() * 0.001;
        const pose = SideFighterEngine.computeRigPose(f, tSec);

        // Spawn subtle footstep dust on grounded walk beats
        if (pose.isMoving) {
          const beat = Math.floor(f.walkCycle / Math.PI);
          if (beat !== f.lastStepBeat) {
            f.lastStepBeat = beat;
            this.particles.push({
              x: f.x - f.facing * 14,
              y: -2,
              vx: -f.facing * (28 + Math.random() * 24),
              vy: -18 - Math.random() * 22,
              color: '#e2e8f0',
              size: 3.5 + Math.random() * 2,
              floor: f.floor,
              life: 0.24,
              maxLife: 0.24
            });
          }
        }

        // KO flat on floor
        if (f.ko) {
          ctx.save();
          ctx.translate(-34, -18);
          ctx.rotate(-Math.PI / 2);
          ctx.globalAlpha = 0.88;
          ctx.drawImage(sfSprite, -48, -96, 96, 102);
          ctx.restore();
          ctx.restore();
          return;
        }

        ctx.scale(f.facing, 1);

        // Rage Flame Aura when Grudge >= 70% (grounded under-feet floor ring; hidden in Booth mode for cleaner art)
        if (!this.boothMode && f.grudge >= 70) {
          const pulse = 1 + Math.sin(performance.now() * 0.016) * 0.08;
          ctx.save();
          ctx.strokeStyle = f.playerNum === 2 ? 'rgba(56,189,248,0.78)' : 'rgba(239,68,68,0.78)';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(0, 2, 42 * pulse, 9 * pulse, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        const sw = f.isBoss ? 142 : 128;
        const sh = f.isBoss ? 150 : 136;
        const iw = sfSprite.naturalWidth || 256;
        const ih = sfSprite.naturalHeight || 256;
        const splitX = Math.round(iw * (122 / 256));
        const legSrcY = Math.round(ih * (152 / 256));
        const legSrcH = ih - legSrcY;
        const upperSrcH = Math.round(ih * (160 / 256));
        const kx = sw / iw;
        const ky = sh / ih;
        const dx0 = -sw / 2;
        const dy0 = -sh + 2;
        const hipY = dy0 + 156 * ky;
        const backHipX = dx0 + 104 * kx;
        const frontHipX = dx0 + 140 * kx;

        const punchSprite = (pose.punchPhase === 'active'
          && f.attackType === 'punch'
          && typeof SG.getFighterPunchSprite === 'function')
          ? SG.getFighterPunchSprite(f.id)
          : null;

        const renderRigPass = () => {
          if (punchSprite) {
            ctx.save();
            ctx.translate(pose.torsoShiftX * 0.35, pose.bodyDropY);
            ctx.drawImage(punchSprite, dx0, dy0, sw, sh);
            ctx.restore();
            return;
          }
          // 1. Back Leg
          ctx.save();
          ctx.translate(backHipX + pose.backShiftX, hipY + pose.bodyDropY + pose.backLiftY);
          ctx.rotate(pose.backAngle);
          ctx.scale(1, pose.legScaleY);
          ctx.drawImage(
            sfSprite,
            0, legSrcY, splitX, legSrcH,
            dx0 - backHipX, dy0 + legSrcY * ky - hipY, splitX * kx, legSrcH * ky
          );
          ctx.restore();

          // 2. Front Leg
          ctx.save();
          ctx.translate(frontHipX + pose.frontShiftX, hipY + pose.bodyDropY + pose.frontLiftY);
          ctx.rotate(pose.frontAngle);
          ctx.scale(1, pose.legScaleY);
          ctx.drawImage(
            sfSprite,
            splitX, legSrcY, iw - splitX, legSrcH,
            dx0 + splitX * kx - frontHipX, dy0 + legSrcY * ky - hipY, (iw - splitX) * kx, legSrcH * ky
          );
          ctx.restore();

          // 3. Upper Body (drawn on top of hips to seal joints cleanly)
          ctx.save();
          ctx.translate(pose.torsoShiftX, hipY + pose.bodyDropY + pose.torsoBobY);
          ctx.rotate(pose.torsoLean);
          ctx.scale(pose.torsoScaleX, pose.torsoScaleY);
          ctx.drawImage(
            sfSprite,
            0, 0, iw, upperSrcH,
            dx0, dy0 - hipY, sw, upperSrcH * ky
          );
          ctx.restore();
        };

        ctx.save();
        if (hitWhite) ctx.globalAlpha = 0.72;
        renderRigPass();
        if (hitWhite) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.45;
          renderRigPass();
        }
        ctx.restore();

        // Extending cel-shaded punch forearm + gloved fist + comic smear & starburst
        if (pose.punchPhase !== 'none' && pose.punchReach > 6) {
          const shX = 10 + pose.torsoShiftX * 0.85;
          const shY = -82 * crouchScaleY + pose.bodyDropY + pose.torsoBobY;
          ctx.save();
          ctx.translate(shX, shY);
          ctx.rotate(pose.punchAngle);

          // Tapered comic smear wedge during active punch frames
          if (pose.punchPhase === 'active') {
            ctx.fillStyle = f.attackType === 'super' ? 'rgba(254, 240, 138, 0.65)' : 'rgba(254, 240, 138, 0.48)';
            ctx.beginPath();
            ctx.moveTo(4, -10);
            ctx.lineTo(pose.punchReach + 12, -3);
            ctx.lineTo(pose.punchReach + 12, 3);
            ctx.lineTo(4, 10);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(8, 0);
            ctx.lineTo(pose.punchReach + 16, 0);
            ctx.stroke();
          }

          if (!punchSprite) {
            // Forearm sleeve
            ctx.fillStyle = f.giColor || '#38bdf8';
            ctx.strokeStyle = '#1e1c20';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(0, -6.5, pose.punchReach - 4, 13, 4);
            else ctx.rect(0, -6.5, pose.punchReach - 4, 13);
            ctx.fill();
            ctx.stroke();

            // Skin wrist cuff
            ctx.fillStyle = f.skinColor || '#f5cfa0';
            ctx.fillRect(Math.max(4, pose.punchReach - 10), -5, 6, 10);

            // Clenched gloved/taped fist
            ctx.fillStyle = f.bandanaColor || f.trimColor || '#fde047';
            ctx.strokeStyle = '#1e1c20';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(pose.punchReach - 5, -8.5, 16, 17, 5);
            else ctx.rect(pose.punchReach - 5, -8.5, 16, 17);
            ctx.fill();
            ctx.stroke();
            // Knuckle highlight
            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.fillRect(pose.punchReach + 6, -5.5, 3, 7);
          }

          // Sharp 4-point comic starburst right at the fist tip on active snap
          if (pose.punchPhase === 'active') {
            const fx = pose.punchReach + 12;
            ctx.fillStyle = f.attackType === 'super' ? '#fde047' : '#ffffff';
            ctx.strokeStyle = '#fb923c';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
              const r = i % 2 === 0 ? 15 : 5;
              const a = (i / 8) * Math.PI * 2;
              const px = fx + Math.cos(a) * r;
              const py = Math.sin(a) * r;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }

        // Dynamic combat FX arcs over sprite
        if (f.attackTimer > 0 && (f.attackType === 'kick' || f.attackType === 'sweep' || f.attackType === 'cyclone')) {
          ctx.save();
          ctx.strokeStyle = f.attackType === 'cyclone' ? f.specialColor : '#fb923c';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(22, f.attackType === 'sweep' ? -18 : -44, 42, -0.95, 0.85);
          ctx.stroke();
          ctx.restore();
        } else if (f.attackTimer > 0 && f.attackType === 'uppercut') {
          ctx.save();
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(16, -78, 34, -Math.PI * 0.85, -Math.PI * 0.05);
          ctx.stroke();
          ctx.restore();
        } else if (f.attackTimer > 0 && f.attackType === 'shockwave') {
          ctx.save();
          ctx.strokeStyle = f.specialColor || '#84cc16';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(24, -4, 72, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (f.blocking) {
          ctx.save();
          ctx.strokeStyle = f.parryWindow > 0 ? '#ffe135' : '#38bdf8';
          ctx.lineWidth = f.parryWindow > 0 ? 6 : 4;
          ctx.beginPath();
          ctx.arc(24, -54 * crouchScaleY, 30, -1.1, 1.1);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // Crisp overhead fighter identity badge (unflipped)
        if (!f.ko) {
          const badgeText = f.playerNum === 1
            ? 'P1'
            : (this.is2P && this.p2HumanJoined ? 'P2' : ((this.boothMode || this.is2P) ? 'P2 · AI' : 'CPU'));
          const badgeColor = f.playerNum === 1 ? '#38bdf8' : '#facc15';
          const tagY = fy - (f.isBoss ? 156 : 142);
          ctx.save();
          ctx.font = 'bold 10px "Trebuchet MS", "Segoe UI", sans-serif';
          const tw = ctx.measureText(badgeText).width;
          const pw = Math.max(24, tw + 10);
          const ph = 16;
          const px = sx - pw / 2;
          ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
          ctx.strokeStyle = badgeColor;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(px, tagY - ph, pw, ph, 4);
          else ctx.rect(px, tagY - ph, pw, ph);
          ctx.fill();
          ctx.stroke();
          // Tiny downward pointer triangle
          ctx.fillStyle = badgeColor;
          ctx.beginPath();
          ctx.moveTo(sx - 3.5, tagY);
          ctx.lineTo(sx + 3.5, tagY);
          ctx.lineTo(sx, tagY + 4);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, sx, tagY - ph / 2 + 0.5);
          ctx.restore();
        }

        // Speech bubble (unflipped, hidden in Booth mode!)
        if (!this.boothMode && f.speechTimer > 0 && f.speech) {
          ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
          const tw = ctx.measureText(f.speech).width;
          const bw = tw + 18, bh = 24;
          const bx = sx - bw / 2, by = fy - 134;
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = '#111';
          ctx.lineWidth = 2.5;
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeRect(bx, by, bw, bh);
          ctx.fillStyle = '#111';
          ctx.textAlign = 'center';
          ctx.fillText(f.speech, sx, by + 16);
          ctx.textAlign = 'left';
        }
        return;
      }

      // KO flat on floor
      if (f.ko) {
        ctx.fillStyle = f.giColor;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.fillRect(-44, -22, 88, 22);
        ctx.strokeRect(-44, -22, 88, 22);
        ctx.fillStyle = f.skinColor;
        ctx.beginPath(); ctx.arc(-44, -12, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        return;
      }

      ctx.scale(f.facing, 1);

      const crouchOffset = f.crouching ? 24 : 0;
      const hitWhite = f.flashTimer > 0;
      const stride = Math.sin(f.walkCycle) * 14;

      // Fuming Rage Flame Aura when Grudge >= 70% (hidden in Booth mode for cleaner art)
      if (!this.boothMode && f.grudge >= 70) {
        ctx.strokeStyle = f.playerNum === 2 ? 'rgba(56,189,248,0.65)' : 'rgba(239,68,68,0.65)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, -45 + crouchOffset * 0.5, 32, 48 - crouchOffset * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Legs
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.fillStyle = hitWhite ? '#fff' : f.giColor;
      // Back leg
      ctx.fillRect(-14 - stride * 0.6, -34 + crouchOffset * 0.4, 14, 34 - crouchOffset * 0.4);
      ctx.strokeRect(-14 - stride * 0.6, -34 + crouchOffset * 0.4, 14, 34 - crouchOffset * 0.4);

      // Front leg (extends during Kick / Sweep / Cyclone!)
      if (f.attackTimer > 0 && (f.attackType === 'kick' || f.attackType === 'sweep' || f.attackType === 'cyclone')) {
        const ky = f.attackType === 'sweep' ? -14 : -46;
        ctx.fillStyle = hitWhite ? '#fff' : (f.attackType === 'cyclone' ? f.specialColor : f.trimColor);
        ctx.fillRect(6, ky, f.attackType === 'cyclone' ? 60 : 52, 15);
        ctx.strokeRect(6, ky, f.attackType === 'cyclone' ? 60 : 52, 15);
      } else {
        ctx.fillRect(2 + stride * 0.6, -34 + crouchOffset * 0.4, 14, 34 - crouchOffset * 0.4);
        ctx.strokeRect(2 + stride * 0.6, -34 + crouchOffset * 0.4, 14, 34 - crouchOffset * 0.4);
      }

      // Martial Arts Gi Torso
      ctx.fillStyle = hitWhite ? '#fff' : f.giColor;
      ctx.fillRect(-18, -72 + crouchOffset, 36, 42 - crouchOffset * 0.3);
      ctx.strokeRect(-18, -72 + crouchOffset, 36, 42 - crouchOffset * 0.3);

      // Belt
      ctx.fillStyle = f.trimColor;
      ctx.fillRect(-19, -40 + crouchOffset * 0.7, 38, 8);
      ctx.strokeRect(-19, -40 + crouchOffset * 0.7, 38, 8);

      // Head + Hair + Fluttering Headband
      const headY = -86 + crouchOffset;
      ctx.fillStyle = hitWhite ? '#fff' : f.skinColor;
      ctx.beginPath(); ctx.arc(2, headY, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.fillStyle = hitWhite ? '#fff' : f.hairColor;
      ctx.beginPath(); ctx.arc(0, headY - 4, 15, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Headband + trailing tails
      const flutter = Math.sin(performance.now() * 0.016) * 5;
      ctx.fillStyle = f.bandanaColor;
      ctx.fillRect(-13, headY - 7, 30, 6);
      ctx.strokeRect(-13, headY - 7, 30, 6);
      ctx.strokeStyle = f.bandanaColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-13, headY - 4);
      ctx.quadraticCurveTo(-26, headY - 2 + flutter, -38, headY + 4 + flutter);
      ctx.stroke();

      // Expressive Angry vs Sleepy Eyes!
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2.5;
      if (f.grudge >= 35) {
        // Furrowed Street Fighter angry brow!
        ctx.beginPath(); ctx.moveTo(6, headY - 2); ctx.lineTo(14, headY + 1); ctx.stroke();
      } else {
        // Sleepy/bored line when calming down!
        ctx.beginPath(); ctx.moveTo(6, headY + 1); ctx.lineTo(14, headY + 1); ctx.stroke();
      }

      // Punching / Uppercutting / Shockwave / Blocking Arms!
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      const gloveColor = hitWhite ? '#fff' : (f.playerNum === 1 ? '#ef4444' : (f.playerNum === 2 ? '#38bdf8' : '#f59e0b'));
      if (f.attackTimer > 0 && (f.attackType === 'punch' || f.attackType === 'fireball' || f.attackType === 'super')) {
        ctx.fillStyle = f.skinColor;
        ctx.fillRect(10, -64 + crouchOffset, 42, 12);
        ctx.strokeRect(10, -64 + crouchOffset, 42, 12);
        ctx.fillStyle = gloveColor;
        ctx.beginPath(); ctx.arc(54, -58 + crouchOffset, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (f.attackTimer > 0 && f.attackType === 'uppercut') {
        // Flaming Shoryuken Fist!
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(6, -118 + crouchOffset, 16, 54);
        ctx.strokeRect(6, -118 + crouchOffset, 16, 54);
        ctx.fillStyle = '#ffe135';
        ctx.beginPath(); ctx.arc(14, -122 + crouchOffset, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (f.attackTimer > 0 && f.attackType === 'shockwave') {
        // Ground Slam Shockwave Ring!
        ctx.fillStyle = f.specialColor;
        ctx.fillRect(10, -34, 24, 30);
        ctx.strokeRect(10, -34, 24, 30);
        ctx.strokeStyle = f.specialColor;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(26, -4, 72, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.blocking) {
        ctx.fillStyle = gloveColor;
        ctx.beginPath(); ctx.arc(18, -62 + crouchOffset, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = f.parryWindow > 0 ? '#ffe135' : '#38bdf8';
        ctx.lineWidth = f.parryWindow > 0 ? 6 : 4;
        ctx.beginPath();
        ctx.arc(22, -55 + crouchOffset, 28, -1.1, 1.1);
        ctx.stroke();
      } else {
        ctx.fillStyle = gloveColor;
        ctx.beginPath(); ctx.arc(18, -56 + crouchOffset, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      ctx.restore();

      // Speech bubble (unflipped!)
      if (!this.boothMode && f.speechTimer > 0 && f.speech) {
        ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
        const tw = ctx.measureText(f.speech).width;
        const bw = tw + 18, bh = 24;
        const bx = sx - bw / 2, by = fy - 134;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2.5;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = '#111';
        ctx.textAlign = 'center';
        ctx.fillText(f.speech, sx, by + 16);
        ctx.textAlign = 'left';
      }
    }

    drawLinearMinimap() {
      const mctx = this.game.renderer.miniCtx;
      const mw = this.game.renderer.miniCanvas.width;
      const mh = this.game.renderer.miniCanvas.height;
      mctx.clearRect(0, 0, mw, mh);

      // 3 Horizontal Floor Bands (Top = Fl 2 Office, Mid = Fl 1 Street, Bot = Fl 0 Metro)
      const bandH = mh / 3;
      const colors = ['#1e3a5f', '#334155', '#0f172a']; // Fl 2, Fl 1, Fl 0
      const labels = ['FL2', 'FL1', 'FL0'];
      for (let i = 0; i < 3; i++) {
        mctx.fillStyle = colors[i];
        mctx.fillRect(0, i * bandH, mw, bandH);
        mctx.strokeStyle = 'rgba(148,163,184,0.28)';
        mctx.strokeRect(0, i * bandH, mw, bandH);
        mctx.fillStyle = 'rgba(248,250,252,0.58)';
        mctx.font = 'bold 9px "Courier New", monospace';
        mctx.fillText(labels[i], 6, i * bandH + 18);
      }

      const floorToY = (fl) => (2 - fl) * bandH + bandH * 0.58;
      // Connectors as vertical cyan/purple ticks
      for (const c of this.connectors) {
        const cx = (c.x / STAGE_W) * mw;
        mctx.strokeStyle = c.kind === 'metro' ? '#38bdf8' : '#c084fc';
        mctx.lineWidth = 2;
        mctx.beginPath();
        mctx.moveTo(cx, floorToY(c.from));
        mctx.lineTo(cx, floorToY(c.to));
        mctx.stroke();
      }

      // P1 Yellow Dot & P2/Rival Red Dot
      const drawDot = (f, col) => {
        const dx = (f.x / STAGE_W) * mw;
        const dy = floorToY(f.floor);
        mctx.fillStyle = col;
        mctx.strokeStyle = '#111';
        mctx.lineWidth = 1.5;
        mctx.beginPath(); mctx.arc(dx, dy, 5, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
      };
      drawDot(this.p2, '#ef4444');
      drawDot(this.p1, '#ffe135');
    }

    static computeRigPose(f, tSec = 0) {
      const grounded = (f.y || 0) >= -1;
      const velX = Number.isFinite(f.moveVelX) ? f.moveVelX : (f.vx || 0);
      const isMoving = Math.abs(velX) > 15 && grounded && !f.crouching && (f.hitstun || 0) <= 0;

      let backAngle = 0;
      let frontAngle = 0;
      let backLiftY = 0;
      let frontLiftY = 0;
      let backShiftX = 0;
      let frontShiftX = 0;
      let legScaleY = 1;
      let bodyDropY = 0;
      let torsoBobY = 0;
      let torsoLean = 0;
      let torsoShiftX = 0;
      let torsoScaleX = 1;
      let torsoScaleY = 1;
      let punchReach = 0;
      let punchAngle = 0;
      let punchPhase = 'none';

      if ((f.hitstun || 0) > 0) {
        torsoLean = -0.18;
        frontAngle = -0.15;
        frontLiftY = -3;
      } else if ((f.attackTimer || 0) > 0) {
        const dur = Math.max(0.15, f.attackDuration || 0.28);
        const u = Math.max(0, Math.min(1, 1 - f.attackTimer / dur));
        const p = Math.sin(u * Math.PI);
        const type = f.attackType || 'punch';
        if (type === 'kick' || type === 'cyclone') {
          frontAngle = -0.95 * p;
          frontLiftY = -8 * p;
          frontShiftX = 6 * p;
          backAngle = 0.14 * p;
          torsoLean = -0.14 * p;
          torsoShiftX = 4 * p;
        } else if (type === 'sweep') {
          bodyDropY = 14 * p;
          legScaleY = 1 - 0.18 * p;
          frontAngle = -0.62 * p;
          frontShiftX = 11 * p;
          backAngle = 0.22 * p;
          torsoLean = -0.16 * p;
        } else {
          // 3-phase snappy punch / uppercut / special kinematics
          const peakReach = type === 'uppercut' ? 36 : 46;
          punchAngle = type === 'uppercut' ? -0.92 : -0.08;
          if (u < 0.22) {
            const t = u / 0.22;
            punchPhase = 'windup';
            punchReach = -6 * t;
            torsoShiftX = -6 * t;
            torsoLean = -0.10 * t;
            frontAngle = 0.08 * t;
            backAngle = -0.06 * t;
          } else if (u <= 0.62) {
            const t = Math.min(1, (u - 0.22) / 0.14);
            punchPhase = 'active';
            punchReach = peakReach * t;
            torsoShiftX = 18 * t;
            torsoLean = (type === 'uppercut' ? -0.08 : 0.26) * t;
            torsoScaleX = 1 + 0.11 * t;
            torsoBobY = type === 'uppercut' ? -11 * t : 2 * t;
            frontAngle = -0.28 * t;
            frontShiftX = 10 * t;
            backAngle = 0.26 * t;
          } else {
            const t = Math.max(0, 1 - (u - 0.62) / 0.38);
            punchPhase = 'recover';
            punchReach = peakReach * t;
            torsoShiftX = 18 * t;
            torsoLean = (type === 'uppercut' ? -0.08 : 0.26) * t;
            torsoScaleX = 1 + 0.11 * t;
            torsoBobY = type === 'uppercut' ? -11 * t : 2 * t;
            frontAngle = -0.28 * t;
            frontShiftX = 10 * t;
            backAngle = 0.26 * t;
          }
        }
      } else if (!grounded) {
        frontAngle = -0.35;
        frontLiftY = -8;
        backAngle = 0.22;
        backLiftY = -4;
        torsoLean = 0.08;
      } else if (f.crouching) {
        bodyDropY = 16;
        legScaleY = 0.65;
        backAngle = 0.16;
        frontAngle = -0.16;
        torsoScaleY = 0.94;
        torsoLean = 0.12;
      } else if (isMoving) {
        const w = f.walkCycle || 0;
        const stride = Math.sin(w);
        const lift = Math.cos(w);
        const forwardDir = (velX * (f.facing || 1)) >= 0 ? 1 : -1;
        backAngle = -stride * 0.36 - 0.14;
        frontAngle = stride * 0.36 + 0.12;
        backLiftY = -Math.max(0, lift * forwardDir) * 7.5;
        frontLiftY = -Math.max(0, -lift * forwardDir) * 7.5;
        backShiftX = stride * 6.5;
        frontShiftX = -stride * 6.5;
        torsoBobY = -Math.abs(stride) * 3.8;
        torsoLean = (forwardDir > 0 ? 0.09 : -0.05) + stride * 0.04;
      } else {
        const b = Math.sin(tSec * 5.2 + (f.playerNum || 1) * 1.4);
        backAngle = b * 0.035;
        frontAngle = -b * 0.035;
        backLiftY = 0;
        frontLiftY = 0;
        torsoBobY = b * 1.8;
        torsoScaleY = 1 + b * 0.018;
        torsoScaleX = 1 - b * 0.012;
      }

      const landSq = f.landSquash || 0;
      if (landSq > 0) {
        bodyDropY += landSq * 14;
        legScaleY *= (1 - landSq * 0.35);
        torsoScaleX *= (1 + landSq * 0.4);
      }

      return {
        isMoving,
        backAngle,
        frontAngle,
        backLiftY,
        frontLiftY,
        backShiftX,
        frontShiftX,
        legScaleY,
        bodyDropY,
        torsoBobY,
        torsoLean,
        torsoShiftX,
        torsoScaleX,
        torsoScaleY,
        punchReach,
        punchAngle,
        punchPhase
      };
    }
  }

  SG.SideFighterEngine = SideFighterEngine;
})(window.StreetGrudge);
