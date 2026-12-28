/**
 * Street Grudge v3 — Unified Game Engine
 * Modes:
 *  - 'sf1p':    Side-View Split-Screen Street Fighter Search (1P → Right vs AI ← Left)
 *  - 'arcade':  6-Stage Side-View Arcade Tournament Ladder (5 Escalating Rivals + Final Boss AMİR TARIK)
 *  - 'sf2p':    Side-View Split-Screen Street Fighter Search (P1 → Right vs P2 ← Left)
 *  - 'topdown': Top-Down Open-World Downtown & Uptown City (vs 6 AI FSM Rivals + Segway Mall Cop)
 */
window.StreetGrudge = window.StreetGrudge || {};

(function (SG) {
  'use strict';

  const t = (key) => SG.t(key);
  const AI_STATES = SG.AI_STATES;
  const SEC = SG.Security;
  const HI_SCORE_KEY = 'street_grudge_hi';
  const MAX_HIGH_SCORE = 999999999;

  function readStoredHighScore() {
    try {
      return SEC.readBoundedInt(SEC.getSafeStorage(), HI_SCORE_KEY, 0, 0, MAX_HIGH_SCORE);
    } catch (_) {
      return 0;
    }
  }

  function writeStoredHighScore(score) {
    try {
      return SEC.writeBoundedInt(SEC.getSafeStorage(), HI_SCORE_KEY, score, 0, MAX_HIGH_SCORE);
    } catch (_) {
      return false;
    }
  }

  class StreetGrudgeGame {
    constructor() {
      this.canvas = document.getElementById('gameCanvas');
      this.miniCanvas = document.getElementById('minimapCanvas');
      this.renderer = new SG.ComicRenderer(this.canvas, this.miniCanvas);
      this.sfx = new SG.SoundEngine();
      this.world = new SG.CityWorld();
      this.sideEngine = new SG.SideFighterEngine(this);

      this.keys = Object.create(null);
      this.mode = 'booth'; // Default to the focused Category 3 Event Booth Duel!
      this.extraModesExpanded = false;
      const zeynepIndex = SG.PLAYABLE_ROSTER.findIndex((fighter) => fighter.id === 'zeynep');
      this.selectedFighterIdx = zeynepIndex >= 0 ? zeynepIndex : 0;
      this.titleFighter2Id = 'selin';
      this.selectedArenaFloor = 2; // Rooftop watch party
      this.boothMatchCount = 0;
      this.running = false;
      this.gameOver = false;
      this.paused = false;
      this.touchPointers = new Map();
      this.showAiDebug = false;
      this.boothDebug = false;
      this.boothSeed = null;
      this.boothMatchSeed = null;

      this.player = null;
      this.mallCop = null;
      this.rivals = [];
      this.activeRival = null;
      this.pedestrians = [];
      this.cars = [];
      this.particles = [];
      this.popups = [];
      this.projectiles = [];
      this.pickups = [];
      this.soundRings = [];
      this.afterimages = [];
      this.koDecals = [];

      this.cam = { x: 1500, y: 1100, shake: 0, zoom: 1 };

      this.hitstop = 0;
      this.koSlowMoTimer = 0;
      this.score = 0;
      this.highScore = readStoredHighScore();
      this.winStreak = 0;
      this.arcadeStage = 1;
      this.arcadeLadder = [];
      this.arcadeClearedStages = 0;
      this.arcadeCanAdvance = false;
      this.lastOutcome = null;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.walkedDist = 0;
      this.propsSmashed = 0;
      this.dayMinutes = 9 * 60;
      this.grudgeReasonIdx = 0;
      this.grudgeReason = '';
      this.ambientSirenTimer = 8;
      this.bannerTimer = 0;
      this.screenFlash = 0;
      this.flashColor = null;
      this.subwayOverlayTimer = 0;
      this.speedlineTimer = 0;
      this.pendingOutcome = null;
      this.pendingOutcomeTimer = 0;

      // Booth kiosk state (Pick/Ban, Attract Demo, Daily Leaderboard, Telemetry)
      this.boothState = SG.Booth ? SG.Booth.createBoothState() : null;
      this.boothSettings = SG.Booth ? SG.Booth.readBoothSettings(SEC.getSafeStorage()) : { eventName: '', prizeLine: '' };
      this.boothResetDeadline = 0;
      this.draftSession = null;
      this.activeDraft = null;
      this.matchTelemetry = null;
      this.lastTelemetrySummary = null;
      this.lastBanMetaSummary = null;
      this.idleSec = 0;
      this.inAttractMode = false;
      this.boothScoreSaved = false;
      this.prevGamepadButtons = new Map();
      this.prevGamepadStick = new Map();
      this.gamepadHeld = new Set();
      this.heroMode = false;
      this.draftCursor = { 1: 0, 2: 0 };
      this.draftPadSeen = { 1: false, 2: false };
      this.endInputLock = 0;
      this.loadDailyBoothLeaderboard();

      this.applyTrustedPreferences();
      this.resize();
      this.renderFighterPicker();
      this.renderArenaPicker();
      this.bindEvents();
      this.selectMode(this.mode);
      this.syncAudioButtons();
      this.syncLanguageUI();
      this.renderBoothLeaderboard();
      this.initPreviewScene();
      if (typeof SG.getStageBg === 'function') {
        SG.getStageBg(0);
        SG.getStageBg(1);
      }
      if (typeof SG.getFighterActionSprite === 'function') {
        ['kerem', 'demir', 'zeynep', 'kadir', 'selin', 'boss_tarik'].forEach((id) => {
          ['punch', 'kick', 'block', 'hit', 'ko'].forEach((act) => SG.getFighterActionSprite(id, act));
        });
      } else if (typeof SG.getFighterPunchSprite === 'function') {
        SG.getFighterPunchSprite('zeynep');
        SG.getFighterPunchSprite('selin');
      }

      this.lastTime = performance.now();
      requestAnimationFrame((ts) => this.loop(ts));
      this.dismissBootSplash();
    }

    dismissBootSplash() {
      const boot = document.getElementById('bootSplash');
      if (!boot) return;
      const label = document.getElementById('bootLabel');
      if (label) label.textContent = SG.currentLang === 'en' ? 'LOADING' : 'YÜKLENİYOR';
      const hide = () => {
        if (!boot.isConnected) return;
        boot.classList.add('boot-hide');
        const remove = () => { if (boot.isConnected) boot.remove(); };
        boot.addEventListener('transitionend', remove, { once: true });
        setTimeout(remove, 420);
      };
      setTimeout(hide, 320);
    }

    applyTrustedPreferences() {
      try {
        const storage = SEC.getSafeStorage();
        const hasSavedSettings = SEC.safeGetItem(storage, SEC.SETTINGS_KEY, null) !== null;
        const settings = SEC.readSettings(storage);
        if (hasSavedSettings) {
          if (settings.lang === 'tr' || settings.lang === 'en') SG.currentLang = settings.lang;
          if (settings.mode === 'sf1p' || settings.mode === 'sf2p' || settings.mode === 'topdown' || settings.mode === 'arcade' || settings.mode === 'booth') {
            this.mode = settings.mode;
          }
          if (settings.fighter >= 0 && settings.fighter < SG.PLAYABLE_ROSTER.length) this.selectedFighterIdx = settings.fighter;
        } else {
          this.mode = 'booth';
          if (typeof navigator !== 'undefined' && navigator && typeof navigator.language === 'string' && navigator.language.trim()) {
            SG.currentLang = /^tr\b/i.test(navigator.language) ? 'tr' : 'en';
          }
        }
        this.sfx.muted = settings.muted === true;
        this.sfx.musicEnabled = settings.music !== false;
        const search = (typeof location !== 'undefined' && location && typeof location.search === 'string')
          ? location.search
          : '';
        const launch = SEC.readLaunchQuery(search);
        if (launch.mode === 'booth') {
          this.mode = 'booth';
          this.boothDebug = launch.debug;
          this.boothSeed = launch.seed;
          SG.currentLang = launch.lang || 'en';
        } else if (launch.lang) {
          SG.currentLang = launch.lang;
        }
      } catch (_) {
        /* Corrupt storage or a hostile query string must not stop the game from booting. */
      }
      this.ensureDistinctTitlePair();
    }

    syncAudioButtons() {
      const mute = document.getElementById('btnMute');
      const music = document.getElementById('btnMusic');
      const sync = (button, icon, on) => {
        if (!button) return;
        button.textContent = icon;
        button.classList.toggle('is-off', !on);
        if (typeof button.setAttribute === 'function') button.setAttribute('aria-pressed', String(on));
      };
      sync(mute, this.sfx.muted ? '🔇' : '🔊', !this.sfx.muted);
      sync(music, '♫', this.sfx.musicEnabled);
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.viewW = window.innerWidth;
      this.viewH = window.innerHeight;
      this.canvas.width = Math.floor(this.viewW * dpr);
      this.canvas.height = Math.floor(this.viewH * dpr);
      this.renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.syncHero();
    }

    renderFighterPicker() {
      const wrap = document.getElementById('fighterPicker');
      if (!wrap) return;
      const frag = document.createDocumentFragment();
      SG.PLAYABLE_ROSTER.forEach((f, idx) => {
        const btn = document.createElement('button');
        btn.className = `fighter-card comic-border-sm ${idx === this.selectedFighterIdx ? 'fighter-active' : ''}`;

        const displayShort = typeof SG.getFighterDisplayName === 'function'
          ? SG.getFighterDisplayName(f, true)
          : f.short;
        const portrait = document.createElement('img');
        portrait.className = 'fighter-portrait';
        portrait.src = SG.FIGHTER_SPRITE_MAP[f.id] || 'assets/fighter_kerem.png?v=21';
        portrait.alt = displayShort;

        const nameEl = document.createElement('div');
        nameEl.className = 'font-arcade fighter-name-lbl';
        nameEl.textContent = displayShort;

        const roleEl = document.createElement('div');
        roleEl.className = 'font-pixel fighter-role-lbl';
        roleEl.textContent = SG.currentLang === 'tr' ? f.roleTr : f.roleEn;

        btn.append(portrait, nameEl, roleEl);
        btn.addEventListener('click', () => {
          this.selectedFighterIdx = idx;
          this.ensureDistinctTitlePair();
          this.renderFighterPicker();
          this.updateHeroFighterLabels();
          this.persistSettings();
        });
        frag.appendChild(btn);
      });
      wrap.replaceChildren(frag);
    }

    renderArenaPicker() {
      const wrap = document.getElementById('arenaPicker');
      const label = document.getElementById('pickArenaLabel');
      if (label) label.textContent = t('pickArena');
      if (!wrap || !Array.isArray(SG.ARENAS)) return;
      const frag = document.createDocumentFragment();
      SG.ARENAS.forEach((arena) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `arena-pill font-pixel${arena.floor === this.selectedArenaFloor ? ' arena-active' : ''}`;
        btn.textContent = SG.currentLang === 'tr' ? arena.labelTr : arena.labelEn;
        btn.addEventListener('click', () => {
          this.selectedArenaFloor = arena.floor;
          this.renderArenaPicker();
          this.syncHero();
        });
        frag.appendChild(btn);
      });
      wrap.replaceChildren(frag);
    }

    getArenaLabel(floor) {
      const found = Array.isArray(SG.ARENAS) ? SG.ARENAS.find((a) => a.floor === floor) : null;
      if (!found) return SG.currentLang === 'tr' ? 'ANA CADDE' : 'MAIN STREET';
      return SG.currentLang === 'tr' ? found.labelTr : found.labelEn;
    }

    bindEvents() {
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('blur', () => this.releaseHeldKeys());
      document.addEventListener('visibilitychange', () => {
        this.releaseHeldKeys();
        if (document.hidden && this.running && !this.gameOver && !this.paused) this.togglePause();
      });

      window.addEventListener('keydown', (e) => {
        this.sfx.unlock();
        if (this.inAttractMode) {
          e.preventDefault();
          this.leaveAttractForPlay();
          return;
        }
        this.idleSec = 0;
        if (this.handleTitleFighterKey(e)) return;
        if (this.isHeroStartKey(e)) {
          e.preventDefault();
          this.startNewDay();
          return;
        }
        if (this.draftSession && !this.draftSession.locked) {
          if (e.repeat || this.handleDraftKey(e.code)) {
            e.preventDefault();
            return;
          }
        }
        const scrollKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code);
        if (this.running && !this.paused && !this.gameOver && (scrollKey || e.code === 'Enter')) {
          e.preventDefault();
        }
        if (e.code === 'Escape' && this.running && !this.gameOver) {
          e.preventDefault();
          this.togglePause();
          return;
        }
        // Held keys already updated the key map. Repeats must not re-fire punches or restart the day.
        if (e.repeat) {
          if (!this.paused) this.keys[e.code] = true;
          return;
        }
        if (e.code === 'KeyR' && (this.running || this.gameOver)) {
          e.preventDefault();
          this.startNewDay();
          return;
        }
        if (e.code === 'KeyM') { this.toggleMute(); return; }
        if (e.code === 'KeyN') { this.toggleMusic(); return; }
        if (this.paused) return;

        this.keys[e.code] = true;
        if (e.code === 'Tab') { e.preventDefault(); this.toggleAiDebug(); return; }

        this.dispatchGameAction(e.code);
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      this.canvas.addEventListener('mousedown', (e) => {
        this.sfx.unlock();
        if (this.inAttractMode) {
          this.leaveAttractForPlay();
          return;
        }
        this.idleSec = 0;
        if (!this.running || this.gameOver || this.paused) return;
        if (this.mode === 'sf1p' || this.mode === 'arcade') {
          if (e.button === 0) this.sideEngine.handleKeyDown('KeyJ');
          if (e.button === 2) this.sideEngine.handleKeyDown('KeyK');
        } else if (this.mode === 'topdown' && this.player) {
          if (e.button === 0) this.player.startAttack('punch', this);
          if (e.button === 2) this.player.startAttack('kick', this);
        }
      });
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      // Mode selectors
      document.getElementById('btnModeSF1P').addEventListener('click', () => this.selectMode('sf1p', true));
      const btnModeArcade = document.getElementById('btnModeArcade');
      if (btnModeArcade) btnModeArcade.addEventListener('click', () => this.selectMode('arcade', true));
      document.getElementById('btnModeSF2P').addEventListener('click', () => this.selectMode('sf2p', true));
      const btnModeTopDown = document.getElementById('btnModeTopDown');
      if (btnModeTopDown) btnModeTopDown.addEventListener('click', () => this.selectMode('topdown', true));
      const btnModeBooth = document.getElementById('btnModeBooth');
      if (btnModeBooth) btnModeBooth.addEventListener('click', () => this.selectMode('booth', true));
      const btnMoreModes = document.getElementById('btnMoreModes');
      if (btnMoreModes) btnMoreModes.addEventListener('click', () => this.toggleExtraModes());
      const btnDraftLock = document.getElementById('btnDraftLock');
      if (btnDraftLock) btnDraftLock.addEventListener('click', () => this.lockBoothDraft());
      const btnSaveBoothScore = document.getElementById('btnSaveBoothScore');
      if (btnSaveBoothScore) btnSaveBoothScore.addEventListener('click', () => this.saveBoothScore());
      const btnDownloadBoothCard = document.getElementById('btnDownloadBoothCard');
      if (btnDownloadBoothCard) btnDownloadBoothCard.addEventListener('click', () => this.downloadBoothVictoryCard());
      const eventInput = document.getElementById('boothEventName');
      const prizeInput = document.getElementById('boothPrizeLine');
      if (eventInput && prizeInput && SG.Booth) {
        eventInput.value = this.boothSettings.eventName;
        prizeInput.value = this.boothSettings.prizeLine;
        [eventInput, prizeInput].forEach((input) => {
          input.addEventListener('keydown', (e) => { this.idleSec = 0; e.stopPropagation(); });
          input.addEventListener('keyup', (e) => e.stopPropagation());
          input.addEventListener('input', () => {
            this.boothSettings = SG.Booth.sanitizeBoothSettings({ eventName: eventInput.value, prizeLine: prizeInput.value });
            SG.Booth.writeBoothSettings(SEC.getSafeStorage(), this.boothSettings);
          });
          input.addEventListener('blur', () => {
            input.value = input === eventInput ? this.boothSettings.eventName : this.boothSettings.prizeLine;
          });
        });
      }
      const resetScores = document.getElementById('btnResetBoothScores');
      if (resetScores) resetScores.addEventListener('click', () => this.resetTodayBoothScores());
      const initialsInput = document.getElementById('boothInitialsInput');
      if (initialsInput) {
        initialsInput.addEventListener('input', () => this.renderBoothVictoryPreview(this.lastOutcome));
        initialsInput.addEventListener('keydown', (e) => {
          this.idleSec = 0;
          e.stopPropagation();
          if (e.code === 'Enter') {
            e.preventDefault();
            this.saveBoothScore();
          }
        });
      }

      const heroScreen = document.getElementById('heroScreen');
      if (heroScreen) {
        heroScreen.addEventListener('click', (e) => {
          this.sfx.unlock();
          const id = e.target && e.target.id;
          if (id === 'btnHeroOptions') this.toggleExtraModes(true);
          else if (id === 'btnHeroLang') this.toggleLang();
          else this.startNewDay();
        });
      }
      window.addEventListener('pointerdown', () => { this.idleSec = 0; });

      document.getElementById('btnStartGame').addEventListener('click', () => {
        this.sfx.unlock();
        this.startNewDay();
      });
      document.getElementById('btnPlayAgain').addEventListener('click', () => {
        this.sfx.unlock();
        if (this.mode === 'arcade' && this.arcadeCanAdvance) {
          this.advanceArcadeStage();
        } else {
          this.startNewDay();
        }
      });
      document.getElementById('btnBackTitle').addEventListener('click', () => {
        document.getElementById('endModal').classList.add('hidden');
        document.getElementById('hud').classList.add('hidden');
        const draftModal = document.getElementById('draftModal');
        if (draftModal) draftModal.classList.add('hidden');
        const attractBanner = document.getElementById('attractBanner');
        if (attractBanner) attractBanner.classList.add('hidden');
        document.getElementById('startModal').classList.remove('hidden');
        this.running = false;
        this.gameOver = false;
        this.paused = false;
        this.inAttractMode = false;
        this.draftSession = null;
        this.idleSec = 0;
        this.arcadeCanAdvance = false;
        this.lastOutcome = null;
        this.pendingOutcome = null;
        this.pendingOutcomeTimer = 0;
        clearTimeout(this._cueTimeout);
        const cuePill = document.getElementById('soundCuePill');
        if (cuePill) cuePill.classList.add('hidden');
        this.sideEngine.active = false;
        this.releaseHeldKeys();
        this.syncTouchControls();
        this.updateHeroFighterLabels();
        this.renderBoothLeaderboard();
        document.getElementById('hiScoreStart').textContent = `HIGH SCORE: ${this.highScore.toLocaleString()}`;
        const pauseModal = document.getElementById('pauseModal');
        if (pauseModal) pauseModal.classList.add('hidden');
      });
      document.getElementById('btnRestartHud').addEventListener('click', () => {
        this.sfx.unlock();
        this.startNewDay();
      });
      document.getElementById('btnPause').addEventListener('click', () => this.togglePause());
      document.getElementById('btnResume').addEventListener('click', () => {
        if (this.paused) this.togglePause();
      });
      document.getElementById('btnPauseRestart').addEventListener('click', () => {
        this.sfx.unlock();
        this.startNewDay();
      });
      document.getElementById('btnPauseTitle').addEventListener('click', () => {
        document.getElementById('btnBackTitle').click();
      });
      document.getElementById('btnMute').addEventListener('click', () => this.toggleMute());
      document.getElementById('btnMusic').addEventListener('click', () => this.toggleMusic());
      document.getElementById('btnDebugAi').addEventListener('click', () => this.toggleAiDebug());
      document.getElementById('btnLang').addEventListener('click', () => this.toggleLang());
      document.getElementById('startLangBtn').addEventListener('click', () => this.toggleLang());

      this.bindPointerControls();
    }

    releaseHeldKeys() {
      for (const k in this.keys) this.keys[k] = false;
      if (this.touchPointers) this.touchPointers.clear();
    }

    dispatchGameAction(code) {
      if (!this.running || this.gameOver || this.paused) return;
      if (this.mode === 'sf1p' || this.mode === 'sf2p' || this.mode === 'arcade' || this.mode === 'booth') {
        this.sideEngine.handleKeyDown(code);
        return;
      }
      if (!this.player) return;
      if (code === 'KeyJ' || code === 'KeyZ') this.player.startAttack('punch', this);
      else if (code === 'KeyK' || code === 'KeyX') this.player.startAttack('kick', this);
      else if (code === 'KeyU' || code === 'KeyQ') this.player.startAttack('special', this);
      else if (code === 'KeyC' || code === 'KeyI') this.player.throwWeapon(this);
      else if (code === 'Space') {
        const { dx, dy } = this.getMoveInput();
        this.player.startDash(dx, dy, this);
        this.speedlineTimer = Math.max(this.speedlineTimer, 0.16);
      } else if (code === 'KeyE') {
        this.triggerPlayerShout(this.player);
      }
    }

    bindPointerControls() {
      const root = document.getElementById('touchControls');
      if (!root) return;
      // P1 uses F/G/T/H in the booth because J/K/U/L belong to P2
      const boothKeys = { KeyJ: 'KeyF', KeyK: 'KeyG', KeyU: 'KeyT', KeyL: 'KeyH' };
      const codeAt = (x, y) => {
        const el = document.elementFromPoint(x, y);
        const btn = el && el.closest ? el.closest('.touch-btn') : null;
        if (!btn || !root.contains(btn)) return null;
        const key = btn.dataset.key || null;
        return this.mode === 'booth' && boothKeys[key] ? boothKeys[key] : key;
      };
      const releasePointer = (id) => {
        const code = this.touchPointers.get(id);
        if (!code) return;
        this.touchPointers.delete(id);
        const stillHeld = [...this.touchPointers.values()].includes(code);
        if (!stillHeld) this.keys[code] = false;
      };
      const pressPointer = (id, code) => {
        if (!code) return;
        const prev = this.touchPointers.get(id);
        if (prev === code) return;
        if (prev) releasePointer(id);
        this.touchPointers.set(id, code);
        const wasDown = !!this.keys[code];
        this.keys[code] = true;
        this.sfx.unlock();
        if (!wasDown) this.dispatchGameAction(code);
      };
      root.addEventListener('pointerdown', (ev) => {
        const code = codeAt(ev.clientX, ev.clientY);
        if (!code) return;
        ev.preventDefault();
        pressPointer(ev.pointerId, code);
      });
      window.addEventListener('pointermove', (ev) => {
        if (!this.touchPointers.has(ev.pointerId)) return;
        const code = codeAt(ev.clientX, ev.clientY);
        if (!code) releasePointer(ev.pointerId);
        else pressPointer(ev.pointerId, code);
      });
      window.addEventListener('pointerup', (ev) => releasePointer(ev.pointerId));
      window.addEventListener('pointercancel', (ev) => releasePointer(ev.pointerId));
    }

    isTouchDevice() {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    }

    syncTouchControls() {
      // A phone that scanned the QR code needs buttons in the booth too
      const boothTouch = this.mode === 'booth' && this.isTouchDevice();
      const on = !!(this.running && !this.gameOver && !this.inAttractMode && this.mode !== 'sf2p' && (this.mode !== 'booth' || boothTouch));
      const touch = document.getElementById('touchControls');
      const hud = document.getElementById('hud');
      if (touch) touch.classList.toggle('active', on);
      if (hud) hud.classList.toggle('hud-touch', on);
    }

    togglePause() {
      if (!this.running || this.gameOver) return;
      this.paused = !this.paused;
      this.releaseHeldKeys();
      const modal = document.getElementById('pauseModal');
      if (modal) modal.classList.toggle('hidden', !this.paused);
      const btn = document.getElementById('btnPause');
      if (btn) btn.textContent = this.paused ? t('resumeBtn') : t('pauseBtn');
      const title = document.getElementById('pauseTitle');
      const hint = document.getElementById('pauseHint');
      if (title) title.textContent = t('pauseTitle');
      if (hint) hint.textContent = t('pauseHint');
    }

    toggleExtraModes(forceState) {
      this.extraModesExpanded = typeof forceState === 'boolean' ? forceState : !this.extraModesExpanded;
      const drawer = document.getElementById('extraModesDrawer');
      const toggle = document.getElementById('btnMoreModes');
      if (drawer) drawer.classList.toggle('hidden', !this.extraModesExpanded);
      if (toggle) {
        if (typeof toggle.setAttribute === 'function') toggle.setAttribute('aria-expanded', String(this.extraModesExpanded));
        toggle.textContent = this.extraModesExpanded ? t('moreModesExpanded') : t('moreModesCollapsed');
      }
      this.syncHero();
    }

    // The booth opens on a bare title screen. Modes, arenas and copy live behind OPTIONS.
    syncHero() {
      this.heroMode = this.mode === 'booth' && !this.extraModesExpanded;
      const onScreen = this.selectedArenaFloor === 2 && SG.Rooftop && SG.Rooftop.isScreenVisible(this.viewW, this.viewH);
      this.heroTitleOnScreen = !!onScreen;
      if (document.body && document.body.classList) {
        document.body.classList.toggle('hero-mode', this.heroMode);
        document.body.classList.toggle('hero-dom-title', !onScreen);
        document.body.classList.toggle('booth-options-expanded', this.mode === 'booth' && this.extraModesExpanded);
      }
    }

    isHeroShowing() {
      if (!this.heroMode || this.running || this.gameOver || this.draftSession || this.inAttractMode) return false;
      const modal = document.getElementById('startModal');
      return !!(modal && !modal.classList.contains('hidden'));
    }

    handleTitleFighterKey(e) {
      if (this.mode !== 'booth' || !this.isHeroShowing()) return false;
      const selection = {
        KeyA: [1, -1],
        KeyD: [1, 1],
        ArrowLeft: [2, -1],
        ArrowRight: [2, 1]
      }[e.code];
      if (!selection) return false;
      e.preventDefault();
      if (!e.repeat) this.selectTitleFighter(selection[0], selection[1]);
      return true;
    }

    isHeroStartKey(e) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !this.isHeroShowing()) return false;
      if (/^(Tab|Escape|KeyM|KeyN|Shift|Control|Alt|Meta|CapsLock|F\d+|Print|Audio|Volume)/.test(e.code || 'Tab')) return false;
      const focused = document.activeElement;
      const onLink = focused && (focused.id === 'btnHeroOptions' || focused.id === 'btnHeroLang');
      return !(onLink && (e.code === 'Enter' || e.code === 'Space'));
    }

    // What the rooftop screen shows while nobody is playing
    getMenuScreen(timeSec) {
      if (!this.heroMode || this.draftSession) return { view: 'bracket' };
      if (!this.heroTitleOnScreen) return { view: 'blank' };
      const day = SG.Booth.normalizeDateKey();
      const leaders = (this.boothState && this.boothState.dailyLeaderboards[day]) || [];
      const views = leaders.length ? ['title', 'leaders', 'bracket'] : ['title', 'bracket'];
      if (!this.heroShownAt) this.heroShownAt = timeSec;
      const step = Math.floor((timeSec - this.heroShownAt) / 5) % views.length;
      return { view: views[step], leaders, ...this.boothSettings };
    }

    syncStartModeCopy() {
      const start = document.getElementById('btnStartGame');
      if (start) start.textContent = t(this.mode === 'booth' ? 'boothStartBtn' : 'startBtn');
    }

    selectMode(m, persist) {
      this.mode = m;
      this.idleSec = 0;
      if (document.body && document.body.classList) {
        document.body.classList.toggle('booth-active', m === 'booth');
        document.body.classList.toggle('booth-clean', m === 'booth' && !this.boothDebug);
        document.body.classList.toggle('debug-mode', !!this.boothDebug);
      }
      document.getElementById('btnModeSF1P').classList.toggle('mode-active', m === 'sf1p');
      const btnArcade = document.getElementById('btnModeArcade');
      if (btnArcade) btnArcade.classList.toggle('mode-active', m === 'arcade');
      document.getElementById('btnModeSF2P').classList.toggle('mode-active', m === 'sf2p');
      const btnTopDown = document.getElementById('btnModeTopDown');
      if (btnTopDown) btnTopDown.classList.toggle('mode-active', m === 'topdown');
      const btnBooth = document.getElementById('btnModeBooth');
      if (btnBooth) btnBooth.classList.toggle('mode-active', m === 'booth');
      if (m !== 'booth') this.toggleExtraModes(true);
      else this.syncHero();
      this.syncStartModeCopy();
      this.updateControlsLegend();
      if (persist) this.persistSettings();
    }

    renderControlsLegend(container) {
      if (!container) return;
      const frag = document.createDocumentFragment();
      const addItem = (keyLabel, desc) => {
        const span = document.createElement('span');
        const cap = document.createElement('span');
        cap.className = 'keycap';
        cap.textContent = keyLabel;
        span.append(cap, document.createTextNode(` ${desc}`));
        frag.appendChild(span);
      };
      const addPlayerRow = (color, heading, pairs) => {
        const row = document.createElement('span');
        row.style.color = color;
        const b = document.createElement('b');
        b.textContent = heading;
        row.append(b, document.createTextNode(' '));
        pairs.forEach(([k, label], idx) => {
          if (idx > 0) row.appendChild(document.createTextNode(' '));
          const cap = document.createElement('span');
          cap.className = 'keycap';
          cap.textContent = k;
          row.appendChild(cap);
          if (label) row.appendChild(document.createTextNode(` ${label}`));
        });
        frag.appendChild(row);
      };

      if (this.mode === 'sf1p' || this.mode === 'arcade') {
        t('controlsSf1p').forEach(([k, d]) => addItem(k, d));
      } else if (this.mode === 'sf2p' || this.mode === 'booth') {
        if (this.mode === 'booth') {
          const p1 = SG.currentLang === 'tr'
            ? [['WASD / SPACE', 'Hareket / Dash'], ['F/G', 'Saldırı'], ['T', 'Özel'], ['H', 'Blok / Parry']]
            : [['WASD / SPACE', 'Move / Dash'], ['F/G', 'Attack'], ['T', 'Special'], ['H', 'Block / Parry']];
          const p2 = SG.currentLang === 'tr'
            ? [['OKLAR / RSHIFT', 'Hareket / Dash'], ['J/K', 'Saldırı'], ['U', 'Özel'], ['L', 'Blok / Parry']]
            : [['ARROWS / RSHIFT', 'Move / Dash'], ['J/K', 'Attack'], ['U', 'Special'], ['L', 'Block / Parry']];
          addPlayerRow('#38bdf8', 'P1', p1);
          addPlayerRow('#ffffff', 'P2', p2);
        } else {
          addPlayerRow('#ffe135', t('p1Controls'), t('controlsP1'));
          addPlayerRow('#38bdf8', t('p2Controls'), t('controlsP2'));
        }
      } else {
        t('controlsTop').forEach(([k, d]) => addItem(k, d));
      }
      container.replaceChildren(frag);
    }

    updateControlsLegend() {
      this.renderControlsLegend(document.getElementById('startControlsBox'));
      this.renderControlsLegend(document.getElementById('controlsStrip'));
    }

    toggleMute() {
      this.sfx.muted = !this.sfx.muted;
      this.syncAudioButtons();
      this.persistSettings();
    }

    toggleMusic() {
      this.sfx.musicEnabled = !this.sfx.musicEnabled;
      this.syncAudioButtons();
      this.persistSettings();
    }

    persistSettings() {
      try {
        SEC.writeSettings(SEC.getSafeStorage(), {
          lang: SG.currentLang,
          muted: this.sfx.muted,
          music: this.sfx.musicEnabled,
          mode: this.mode,
          fighter: this.selectedFighterIdx
        });
      } catch (_) {
        /* Storage may be unavailable in a sandboxed or file:// window. */
      }
    }

    toggleAiDebug() {
      this.showAiDebug = !this.showAiDebug;
      document.getElementById('btnDebugAi').textContent = this.showAiDebug ? 'AI FSM: ON' : 'AI FSM: OFF';
    }

    toggleLang() {
      SG.currentLang = SG.currentLang === 'en' ? 'tr' : 'en';
      this.syncLanguageUI();
      this.renderFighterPicker();
      this.renderArenaPicker();
      this.persistSettings();
    }

    syncLanguageUI() {
      if (typeof document.documentElement !== 'undefined') document.documentElement.lang = SG.currentLang;
      const languageLabel = t('languageToggle');
      ['btnLang', 'startLangBtn'].forEach((id) => {
        const button = document.getElementById(id);
        if (button) {
          button.textContent = languageLabel;
          if (typeof button.setAttribute === 'function') {
            button.setAttribute('aria-label', SG.currentLang === 'en' ? 'Language: English or Turkish' : 'Dil: İngilizce veya Türkçe');
          }
        }
      });
      const radar = document.getElementById('radarLabel');
      const map = document.getElementById('mapLabel');
      if (radar) radar.textContent = t('radarLabel');
      if (map) map.textContent = t('mapLabel');
      document.getElementById('pickFighterLabel').textContent = t('pickFighter');
      document.getElementById('btnStartGame').textContent = t('startBtn');
      document.getElementById('grudgeLabel').textContent = t('grudge');
      const mode1p = document.getElementById('btnModeSF1P');
      const modeArcade = document.getElementById('btnModeArcade');
      const mode2p = document.getElementById('btnModeSF2P');
      const modeTop = document.getElementById('btnModeTopDown');
      if (mode1p) mode1p.textContent = t('modeSf1pBtn');
      if (modeArcade) modeArcade.textContent = t('modeArcade');
      if (mode2p) mode2p.textContent = t('modeSf2pBtn');
      if (modeTop) modeTop.textContent = t('modeTopBtn');
      const modeBooth = document.getElementById('btnModeBooth');
      if (modeBooth) modeBooth.textContent = t('modeBooth');
      const draftTitle = document.getElementById('draftTitle');
      if (draftTitle) draftTitle.textContent = t('draftTitle');
      const draftSub = document.getElementById('draftSub');
      if (draftSub) draftSub.textContent = t('draftSub');
      const draftLock = document.getElementById('btnDraftLock');
      if (draftLock) draftLock.textContent = t('draftLockBtn');
      const attractBanner = document.getElementById('attractBanner');
      if (attractBanner) attractBanner.textContent = t('attractBanner');
      const lbTitle = document.getElementById('boothLeaderboardTitle');
      if (lbTitle) lbTitle.textContent = t('boothLeaderboardTitle');
      [['boothSettingsTitle', 'boothSettingsTitle'], ['boothEventLabel', 'boothEventLabel'], ['boothPrizeLabel', 'boothPrizeLabel']].forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = t(key);
      });
      const prizeInput = document.getElementById('boothPrizeLine');
      if (prizeInput) prizeInput.placeholder = t('boothPrizePlaceholder');
      this.syncBoothResetButton();
      const saveBtn = document.getElementById('btnSaveBoothScore');
      if (saveBtn) saveBtn.textContent = t('boothSaveBtn');
      [['heroPress', 'heroPress'], ['btnHeroOptions', 'heroOptions'], ['btnHeroLang', 'languageToggle']].forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = t(key);
      });
      this.updateHeroFighterLabels();
      const restartHud = document.getElementById('btnRestartHud');
      if (restartHud) restartHud.textContent = t('pauseRestart');
      const backTitle = document.getElementById('btnBackTitle');
      if (backTitle) backTitle.textContent = t('backTitleBtn');
      const pauseBtn = document.getElementById('btnPause');
      if (pauseBtn && !this.paused) pauseBtn.textContent = t('pauseBtn');
      const pauseRestart = document.getElementById('btnPauseRestart');
      const pauseTitleBtn = document.getElementById('btnPauseTitle');
      const resumeBtn = document.getElementById('btnResume');
      if (pauseRestart) pauseRestart.textContent = t('pauseRestart');
      if (pauseTitleBtn) pauseTitleBtn.textContent = t('pauseMenu');
      if (resumeBtn) resumeBtn.textContent = t('resumeBtn');
      const reasons = t('reasons');
      this.grudgeReason = reasons[this.grudgeReasonIdx % reasons.length];
      document.getElementById('hiScoreStart').textContent = `HIGH SCORE: ${this.highScore.toLocaleString()}`;
      if (this.gameOver && this.lastOutcome) {
        this.syncEndModalTexts(this.lastOutcome);
      } else {
        document.getElementById('btnPlayAgain').textContent = t('playAgainBtn');
      }
      if (this.running && (this.mode === 'sf1p' || this.mode === 'sf2p' || this.mode === 'arcade' || this.mode === 'booth')) {
        this.updateSideHUD();
      }
      this.renderBoothLeaderboard();
      this.renderArenaPicker();
      this.toggleExtraModes(this.extraModesExpanded);
      this.syncStartModeCopy();
      this.updateControlsLegend();
    }

    updateHeroFighterLabels() {
      if (this.mode !== 'booth' || !SG.Booth || !Array.isArray(SG.PLAYABLE_ROSTER)) return;
      const pair = this.getBoothPair();
      if (!pair || pair.length < 2) return;
      pair.forEach((fighter, index) => {
        const name = document.getElementById(`heroFighter${index + 1}Name`);
        const hint = document.getElementById(`heroFighter${index + 1}Hint`);
        if (name) {
          name.textContent = typeof SG.getFighterDisplayName === 'function'
            ? SG.getFighterDisplayName(fighter, true)
            : fighter.name;
        }
        if (hint) hint.textContent = t(index === 0 ? 'heroP1Hint' : 'heroP2Hint');
      });
    }

    initPreviewScene() {
      this.spawnTrafficAndPedestrians();
      this.cam.x = 1350;
      this.cam.y = 1020;
    }

    getArcadeZoneLabel() {
      const total = SG.ARCADE_TOTAL_STAGES || 6;
      return this.arcadeStage >= total
        ? `${t('arcadeFinalLbl')} ${total}/${total}`
        : `${t('arcadeStageLbl')} ${this.arcadeStage}/${total}`;
    }

    renderArcadeChecklist() {
      const listEl = document.getElementById('rivalChecklist');
      if (!listEl || !Array.isArray(this.arcadeLadder) || this.arcadeLadder.length === 0) return;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < this.arcadeLadder.length; i++) {
        const stageNum = i + 1;
        const rv = this.arcadeLadder[i];
        const currentKo = stageNum === this.arcadeStage && this.sideEngine && this.sideEngine.p2 && this.sideEngine.p2.ko;
        const cleared = stageNum <= this.arcadeClearedStages || currentKo;
        const isCurrent = !cleared && stageNum === this.arcadeStage;
        const chip = document.createElement('span');
        if (rv.isBoss) {
          if (cleared) {
            chip.className = 'rival-chip arcade-done';
            chip.textContent = `✓👑${rv.short}`;
          } else if (isCurrent) {
            chip.className = 'rival-chip arcade-active';
            chip.textContent = `▶👑${rv.short}`;
          } else {
            chip.className = 'rival-chip arcade-boss';
            chip.textContent = `👑${rv.short}`;
          }
        } else if (cleared) {
          chip.className = 'rival-chip arcade-done';
          chip.textContent = `✓${rv.short}`;
        } else if (isCurrent) {
          chip.className = 'rival-chip arcade-active';
          chip.textContent = `▶${rv.short}`;
        } else {
          chip.className = 'rival-chip arcade-upcoming';
          chip.textContent = `${stageNum}·${rv.short}`;
        }
        frag.appendChild(chip);
      }
      listEl.replaceChildren(frag);
    }

    prepareRoundOverlay() {
      this.comboCount = 0;
      this.comboTimer = 0;
      this.activeRival = null;
      this.subwayOverlayTimer = 0;
      this.speedlineTimer = 0;
      this.flashColor = null;
      this.pendingOutcome = null;
      this.pendingOutcomeTimer = 0;
      this.lastOutcome = null;
      clearTimeout(this._cueTimeout);
      const cuePill = document.getElementById('soundCuePill');
      if (cuePill) cuePill.classList.add('hidden');
      this.gameOver = false;
      this.paused = false;
      this.running = true;
      const pauseModal = document.getElementById('pauseModal');
      if (pauseModal) pauseModal.classList.add('hidden');
      const pauseBtn = document.getElementById('btnPause');
      if (pauseBtn) pauseBtn.textContent = t('pauseBtn');
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      const reasons = t('reasons');
      this.grudgeReasonIdx = Math.floor(Math.random() * reasons.length);
      this.grudgeReason = reasons[this.grudgeReasonIdx];
      document.getElementById('startModal').classList.add('hidden');
      document.getElementById('endModal').classList.add('hidden');
      document.getElementById('hud').classList.remove('hidden');
    }

    launchArcadeStage() {
      const total = SG.ARCADE_TOTAL_STAGES || 6;
      if (!Array.isArray(this.arcadeLadder) || this.arcadeLadder.length !== total) {
        this.arcadeLadder = SG.buildArcadeLadder();
      }
      const p1Tpl = SG.PLAYABLE_ROSTER[this.selectedFighterIdx];
      const p2Tpl = this.arcadeLadder[this.arcadeStage - 1];
      const arcadeFloor = this.arcadeStage <= 2 ? 1 : (this.arcadeStage <= 4 ? 0 : 2);
      this.sideEngine.start(false, p1Tpl, p2Tpl, { stageFloor: arcadeFloor });
      this.syncTouchControls();
      const listEl = document.getElementById('rivalChecklist');
      if (listEl) listEl.classList.remove('hidden');
      this.renderArcadeChecklist();
      this.updateSideHUD();
      if (this.arcadeStage >= total || p2Tpl.isBoss) {
        this.screenFlash = 0.35;
        this.flashColor = 'rgba(255, 225, 53, ';
        this.showBanner(`🚨 ${t('arcadeBossBanner')}`, t('arcadeBossSub'), 3.2);
      } else {
        const scalePct = Math.round((p2Tpl.arcadeScale || 1) * 100);
        this.showBanner(
          `🏆 ${t('arcadeStageBanner')} — ${this.getArcadeZoneLabel()}`,
          `VS ${p2Tpl.name} (${scalePct}%)`,
          2.6
        );
      }
      this.sfx.challenger();
    }

    advanceArcadeStage() {
      const total = SG.ARCADE_TOTAL_STAGES || 6;
      this.arcadeStage = Math.min(total, this.arcadeStage + 1);
      this.arcadeCanAdvance = false;
      this.dayMinutes = (9 + (this.arcadeStage - 1) * 1.5) * 60;
      this.prepareRoundOverlay();
      this.launchArcadeStage();
    }

    startNewDay() {
      this.world.resetProps();
      this.particles = [];
      this.popups = [];
      this.projectiles = [];
      this.pickups = [];
      this.soundRings = [];
      this.afterimages = [];
      this.koDecals = [];
      this.mallCop = null;

      this.score = 0;
      this.walkedDist = 0;
      this.propsSmashed = 0;
      this.dayMinutes = 9 * 60;
      this.arcadeStage = 1;
      this.arcadeClearedStages = 0;
      this.arcadeCanAdvance = false;
      this.inAttractMode = false;
      this.idleSec = 0;
      this.boothScoreSaved = false;
      this.lastTelemetrySummary = null;
      const attractBanner = document.getElementById('attractBanner');
      if (attractBanner) attractBanner.classList.add('hidden');
      this.prepareRoundOverlay();

      const p1Tpl = SG.PLAYABLE_ROSTER[this.selectedFighterIdx];

      if (this.mode === 'booth' && SG.Booth) {
        this.openBoothDraft();
        return;
      }

      if (this.mode === 'arcade') {
        this.arcadeLadder = SG.buildArcadeLadder();
        this.launchArcadeStage();
        return;
      }

      if (this.mode === 'sf1p' || this.mode === 'sf2p') {
        // Launch SIDE-VIEW SPLIT-SCREEN STREET FIGHTER SEARCH!
        const isBossMatch = this.mode === 'sf1p' && this.winStreak > 0 && this.winStreak % 2 === 0 && SG.BOSS_RIVAL;
        const p2Tpl = this.mode === 'sf2p'
          ? SG.PLAYABLE_ROSTER[(this.selectedFighterIdx + 1) % SG.PLAYABLE_ROSTER.length]
          : (isBossMatch ? SG.BOSS_RIVAL : SG.RIVAL_ROSTER[Math.floor(Math.random() * SG.RIVAL_ROSTER.length)]);

        this.sideEngine.start(this.mode === 'sf2p', p1Tpl, p2Tpl, { stageFloor: this.selectedArenaFloor, roundsToWin: 2 });
        this.syncTouchControls();
        document.getElementById('rivalChecklist').classList.add('hidden');
        if (isBossMatch) {
          this.showBanner(
            `🚨 BOSS: ${SG.BOSS_RIVAL.name}!!`,
            SG.currentLang === 'tr'
              ? `SERİ x${this.winStreak} MEYDAN OKUMASI!`
              : `STREAK x${this.winStreak} BOSS INVASION!`,
            1.5
          );
        } else {
          this.showBanner(
            SG.currentLang === 'tr' ? 'RAKİBİNLE YÜZLEŞ!' : 'FACE YOUR RIVAL!',
            `${SG.currentLang === 'tr' ? 'SEBEP' : 'GRUDGE'}: "${this.grudgeReason}"`,
            1.1
          );
        }
        this.sfx.challenger();
        return;
      }

      // Launch TOP-DOWN OPEN-WORLD CITY MODE!
      this.sideEngine.active = false;
      const spots = [...this.world.spawnPoints].sort(() => Math.random() - 0.5);
      const p1Spot = spots[0];

      this.player = new SG.Fighter({
        ...p1Tpl,
        id: 'player1',
        isPlayer: true,
        playerNum: 1,
        x: p1Spot.x,
        y: p1Spot.y,
        specialName: SG.currentLang === 'tr' ? p1Tpl.specialNameTr : p1Tpl.specialNameEn
      });

      this.rivals = [];
      const usedSpots = spots.filter((s) => s !== p1Spot);
      for (let i = 0; i < SG.RIVAL_ROSTER.length; i++) {
        const tpl = SG.RIVAL_ROSTER[i];
        const sp = usedSpots[i % usedSpots.length];
        const rival = new SG.Fighter({ ...tpl, isPlayer: false, x: sp.x, y: sp.y });
        rival.homeX = sp.x; rival.homeY = sp.y;
        rival.targetX = sp.x; rival.targetY = sp.y;
        rival.spawnLabel = sp.label;
        this.rivals.push(rival);
      }

      this.spawnTrafficAndPedestrians();
      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
      this.cam.zoom = 1;

      this.syncTouchControls();
      document.getElementById('rivalChecklist').classList.remove('hidden');

      this.player.say(
        SG.currentLang === 'tr'
          ? `NEREDESİNİZ?! (${p1Spot.label})`
          : `WHERE ARE THEY?! (${p1Spot.label})`,
        3.2
      );
      this.showBanner(
        SG.currentLang === 'tr' ? 'GÜN BAŞLADI!' : 'DAY STARTED!',
        `${SG.currentLang === 'tr' ? 'SEBEP' : 'GRUDGE'}: "${this.grudgeReason}"`,
        2.8
      );
      this.sfx.challenger();
    }

    spawnTrafficAndPedestrians() {
      this.pedestrians = [];
      const shirtColors = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#e2e8f0'];
      const panicLines = ['NOT AGAIN!', 'MY LATTE!', 'WHOA!!', 'CALL 911!', 'I\'M LATE!', 'HEY!!'];
      for (let i = 0; i < 30; i++) {
        let px, py, tries = 0;
        do {
          px = 180 + Math.random() * (SG.WORLD_W - 360);
          py = 180 + Math.random() * (SG.WORLD_H - 360);
          tries++;
        } while (this.world.isPointInBuilding(px, py, 24) && tries < 40);
        this.pedestrians.push({
          x: px, y: py, r: 12,
          angle: Math.random() * Math.PI * 2,
          speed: 55 + Math.random() * 35,
          color: shirtColors[i % shirtColors.length],
          skin: i % 3 === 0 ? '#d9a06c' : '#f5cfa0',
          hair: i % 2 === 0 ? '#1f2937' : '#78350f',
          panicTimer: 0, turnTimer: 1 + Math.random() * 3,
          speech: '', speechTimer: 0,
          panicLine: panicLines[i % panicLines.length],
          walkPhase: Math.random() * 6
        });
      }

      this.cars = [];
      const carColors = ['#ef4444', '#eab308', '#3b82f6', '#22c55e', '#f97316', '#f8fafc', '#06b6d4'];
      for (let i = 0; i < 6; i++) {
        const hr = this.world.hRoads[i % this.world.hRoads.length];
        const dir = i % 2 === 0 ? 1 : -1;
        const laneY = dir === 1 ? hr.y + hr.h * 0.72 : hr.y + hr.h * 0.28;
        this.cars.push({
          x: 200 + Math.random() * (SG.WORLD_W - 400),
          y: laneY, axis: 'h', dir,
          speed: 145 + Math.random() * 45, curSpeed: 150,
          w: 68, h: 36,
          color: i % 3 === 0 ? '#facc15' : carColors[i % carColors.length],
          isTaxi: i % 3 === 0, honkCooldown: 0
        });
      }
      for (let i = 0; i < 6; i++) {
        const vr = this.world.vRoads[i % this.world.vRoads.length];
        const dir = i % 2 === 0 ? 1 : -1;
        const laneX = dir === 1 ? vr.x + vr.w * 0.28 : vr.x + vr.w * 0.72;
        this.cars.push({
          x: laneX, y: 200 + Math.random() * (SG.WORLD_H - 400), axis: 'v', dir,
          speed: 140 + Math.random() * 40, curSpeed: 140,
          w: 36, h: 68,
          color: carColors[(i + 2) % carColors.length],
          isTaxi: i === 2, honkCooldown: 0
        });
      }
    }

    getMoveInput() {
      let dx = 0, dy = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) dy -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) dy += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) dx -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) dx += 1;
      const len = Math.hypot(dx, dy);
      if (len > 0) { dx /= len; dy /= len; }
      return { dx, dy };
    }

    showBanner(title, sub = '', duration = 1.9) {
      const el = document.getElementById('eventBanner');
      const subEl = document.getElementById('eventSubBanner');
      el.textContent = title;
      el.classList.remove('hidden', 'banner-slam');
      void el.offsetWidth;
      el.classList.add('banner-slam');
      if (sub) {
        subEl.textContent = sub;
        subEl.classList.remove('hidden');
      } else {
        subEl.classList.add('hidden');
      }
      this.bannerTimer = duration;
    }

    triggerPlayerShout(shouter) {
      if (!shouter || shouter.ko || shouter.shoutCooldown > 0) return;
      shouter.shoutCooldown = 2.6;
      const lines = t('playerShoutLines');
      shouter.say(lines[Math.floor(Math.random() * lines.length)], 2.0);
      this.sfx.shout();
      this.soundRings.push({ x: shouter.x, y: shouter.y, r: 20, maxR: 460, color: '#ffe135', alpha: 0.9 });
      shouter.grudge = Math.min(100, shouter.grudge + 2.5);

      let nearest = null, nearestDist = Infinity;
      for (const r of this.rivals) {
        if (r.ko) continue;
        const d = Math.hypot(r.x - shouter.x, r.y - shouter.y);
        if (d < 850 && r.aiState !== AI_STATES.CALMED && r.aiState !== AI_STATES.COMBAT) {
          r.aiState = AI_STATES.SEARCH;
          r.investigateX = shouter.x; r.investigateY = shouter.y;
          r.aiTimer = 6.5;
        }
        if (d < nearestDist && r.aiState !== AI_STATES.CALMED) {
          nearestDist = d; nearest = r;
        }
      }
      if (nearest) {
        this.soundRings.push({ x: nearest.x, y: nearest.y, r: 16, maxR: 260, color: '#ef4444', alpha: 0.95 });
        nearest.say(nearest.taunts[Math.floor(Math.random() * nearest.taunts.length)], 2.5);
        const dirLabel = this.getCompassDirection(shouter.x, shouter.y, nearest.x, nearest.y);
        this.showSoundCue(`♪ "${nearest.name}" ${dirLabel} (~${Math.round(nearestDist / 10)}m)`);
      }
    }

    getCompassDirection(x1, y1, x2, y2) {
      const ang = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
      if (ang >= -22.5 && ang < 22.5) return 'E';
      if (ang >= 22.5 && ang < 67.5) return 'SE';
      if (ang >= 67.5 && ang < 112.5) return 'S';
      if (ang >= 112.5 && ang < 157.5) return 'SW';
      if (ang >= 157.5 || ang < -157.5) return 'W';
      if (ang >= -157.5 && ang < -112.5) return 'NW';
      if (ang >= -112.5 && ang < -67.5) return 'N';
      return 'NE';
    }

    showSoundCue(text) {
      const pill = document.getElementById('soundCuePill');
      pill.textContent = text;
      pill.classList.remove('hidden');
      clearTimeout(this._cueTimeout);
      this._cueTimeout = setTimeout(() => pill.classList.add('hidden'), 3600);
    }

    spawnMallCop() {
      if (this.mallCop && !this.mallCop.ko) return;
      const px = this.player.x, py = this.player.y;
      const sx = Math.max(120, Math.min(SG.WORLD_W - 120, px + (px < 1500 ? 340 : -340)));
      const sy = Math.max(120, Math.min(SG.WORLD_H - 120, py));
      this.mallCop = new SG.Fighter({
        id: 'mall_cop',
        name: 'SEGWAY GÜVENLİK',
        short: 'COP',
        isPlayer: false,
        isCop: true,
        x: sx, y: sy, r: 21, maxHp: 85, speed: 245,
        giColor: '#1d4ed8', trimColor: '#facc15', skinColor: '#f5cfa0',
        hairColor: '#1e293b', bandanaColor: '#ef4444',
        specialKind: 'lariat', specialName: 'DÜDÜK CEZASI!!', specialColor: '#38bdf8'
      });
      this.mallCop.aiState = AI_STATES.COMBAT;
      this.mallCop.say(SG.currentLang === 'tr' ? 'HEY! MEYDANDA KAVGA YASAK!' : 'HEY! NO FIGHTING IN THE PLAZA!', 3.0);
      this.sfx.whistle();
      this.showBanner(t('copBanner'), t('copSub'), 2.0);
    }

    launchThrownWeapon(attacker, weaponKind) {
      this.sfx.throwItem();
      const colors = { lid: '#cbd5e1', briefcase: '#92400e', cone: '#f97316' };
      const labels = { lid: 'SHIELD TOSS!', briefcase: 'URGENT EMAIL!', cone: 'CONE BONK!' };
      attacker.say(labels[weaponKind] || 'CATCH!', 1.2);
      this.projectiles.push({
        owner: attacker,
        weaponKind,
        x: attacker.x + Math.cos(attacker.angle) * 24,
        y: attacker.y + Math.sin(attacker.angle) * 24,
        vx: Math.cos(attacker.angle) * 580,
        vy: Math.sin(attacker.angle) * 580,
        r: 16,
        color: colors[weaponKind] || '#facc15',
        life: 0.78,
        dmg: Math.round(28 * attacker.getDamageMultiplier())
      });
    }

    executeUltraSuper(attacker) {
      this.sfx.ultraSuper();
      this.speedlineTimer = 0.75;
      this.screenFlash = 0.42;
      this.flashColor = 'rgba(255, 225, 53, ';
      this.cam.shake = 18;
      this.showBanner(t('superBanner'), attacker.name, 1.5);
      this.soundRings.push({ x: attacker.x, y: attacker.y, r: 16, maxR: 240, color: '#ffe135', alpha: 1, lineWidth: 10 });
      const ultraDmg = Math.round(28 * attacker.getDamageMultiplier());
      for (const spread of [-0.35, -0.17, 0, 0.17, 0.35]) {
        const a = attacker.angle + spread;
        this.projectiles.push({
          owner: attacker,
          x: attacker.x + Math.cos(a) * 28,
          y: attacker.y + Math.sin(a) * 28,
          vx: Math.cos(a) * 620,
          vy: Math.sin(a) * 620,
          r: 22, color: '#ffe135', life: 0.7, dmg: Math.round(26 * attacker.getDamageMultiplier())
        });
      }
      for (const tgt of this.getOpponentsOf(attacker)) {
        if (Math.hypot(tgt.x - attacker.x, tgt.y - attacker.y) < 190) {
          this.applyMeleeHit(attacker, tgt, 'special', false, ultraDmg);
        }
      }
    }

    executeCharacterSpecial(attacker) {
      const kind = attacker.specialKind || 'fireball';
      const dmg = Math.round(26 * attacker.getDamageMultiplier());
      const targets = this.getOpponentsOf(attacker);

      if (kind === 'shockwave') {
        this.sfx.shockwave();
        this.soundRings.push({ x: attacker.x, y: attacker.y, r: 16, maxR: 175, color: attacker.specialColor, alpha: 1, lineWidth: 9 });
        this.spawnParticles(attacker.x, attacker.y, attacker.specialColor, 22, 240, 6);
        this.cam.shake = Math.max(this.cam.shake, 14);
        for (const tgt of targets) {
          if (Math.hypot(tgt.x - attacker.x, tgt.y - attacker.y) < 155) this.applyMeleeHit(attacker, tgt, 'special', false, dmg);
        }
        this.hitNearbyProps(attacker, 130);
        return;
      }
      if (kind === 'cyclone' || kind === 'lariat') {
        this.sfx.special();
        attacker.vx += Math.cos(attacker.angle) * 520;
        attacker.vy += Math.sin(attacker.angle) * 520;
        attacker.invulnTimer = 0.25;
        this.soundRings.push({ x: attacker.x, y: attacker.y, r: 16, maxR: 120, color: attacker.specialColor, alpha: 0.9, lineWidth: 6 });
        this.cam.shake = Math.max(this.cam.shake, 9);
        for (const tgt of targets) {
          if (Math.hypot(tgt.x - attacker.x, tgt.y - attacker.y) < 115) this.applyMeleeHit(attacker, tgt, 'special', false, dmg);
        }
        this.hitNearbyProps(attacker, 95);
        return;
      }
      if (kind === 'lightning_blitz') {
        this.sfx.special();
        attacker.vx += Math.cos(attacker.angle) * 560;
        attacker.vy += Math.sin(attacker.angle) * 560;
        attacker.invulnTimer = 0.25;
        attacker.grudge = Math.min(100, attacker.grudge + 8);
        this.soundRings.push({ x: attacker.x, y: attacker.y, r: 16, maxR: 135, color: '#38bdf8', alpha: 0.92, lineWidth: 6 });
        this.spawnParticles(attacker.x, attacker.y, '#fde047', 14, 240, 5);
        this.cam.shake = Math.max(this.cam.shake, 10);
        for (const tgt of targets) {
          if (Math.hypot(tgt.x - attacker.x, tgt.y - attacker.y) < 115) this.applyMeleeHit(attacker, tgt, 'special', false, Math.round(dmg * 0.75));
        }
        this.projectiles.push({
          owner: attacker,
          x: attacker.x + Math.cos(attacker.angle) * 30, y: attacker.y + Math.sin(attacker.angle) * 30,
          vx: Math.cos(attacker.angle) * 720, vy: Math.sin(attacker.angle) * 720,
          r: 20, color: '#38bdf8', life: 0.65, dmg: Math.round(dmg * 0.85)
        });
        this.hitNearbyProps(attacker, 105);
        return;
      }
      if (kind === 'triple_flame') {
        this.sfx.special();
        for (const spread of [-0.26, 0, 0.26]) {
          const a = attacker.angle + spread;
          this.projectiles.push({
            owner: attacker,
            x: attacker.x + Math.cos(a) * 26, y: attacker.y + Math.sin(a) * 26,
            vx: Math.cos(a) * 490, vy: Math.sin(a) * 490,
            r: 17, color: attacker.specialColor, life: 0.55, dmg: Math.round(dmg * 0.72)
          });
        }
        this.cam.shake = Math.max(this.cam.shake, 9);
        return;
      }
      this.sfx.special();
      const speed = kind === 'psycho_beam' ? 680 : 540;
      this.projectiles.push({
        owner: attacker,
        x: attacker.x + Math.cos(attacker.angle) * 28, y: attacker.y + Math.sin(attacker.angle) * 28,
        vx: Math.cos(attacker.angle) * speed, vy: Math.sin(attacker.angle) * speed,
        r: kind === 'psycho_beam' ? 24 : 21, color: attacker.specialColor, life: 0.68, dmg
      });
      this.soundRings.push({ x: attacker.x, y: attacker.y, r: 15, maxR: 130, color: attacker.specialColor, alpha: 0.9 });
      this.cam.shake = Math.max(this.cam.shake, 9);
    }

    getOpponentsOf(attacker) {
      if (attacker.isPlayer) {
        const list = this.rivals.filter((r) => !r.ko);
        if (this.mallCop && !this.mallCop.ko) list.push(this.mallCop);
        return list;
      }
      return this.player && !this.player.ko ? [this.player] : [];
    }

    spawnComicPopup(x, y, text, color = '#ffe135', scale = 1) {
      this.popups.push({
        x, y, vy: -52, text, color, scale, life: 0.85, maxLife: 0.85,
        rot: (Math.random() - 0.5) * 0.35
      });
    }

    spawnParticles(x, y, color, count = 10, speed = 160, size = 5) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.8);
        this.particles.push({
          x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          size: size * (0.6 + Math.random() * 0.8),
          color, life: 0.3 + Math.random() * 0.35, maxLife: 0.65
        });
      }
    }

    applyMeleeHit(attacker, target, type, isWeapon = false, customDmg = null, hitAngle = null) {
      if (target.ko || target.invulnTimer > 0) return;

      const canGuard = target.blocking && !target.ko && target.hitstun <= 0;

      // PERFECT PARRY CHECK!
      if (canGuard && target.parryWindow > 0) {
        this.sfx.parry();
        this.hitstop = 0.09;
        this.screenFlash = 0.25;
        this.flashColor = 'rgba(255, 225, 53, ';
        target.grudge = Math.min(100, target.grudge + 12);
        target.superMeter = Math.min(100, target.superMeter + 24);
        attacker.hitstun = 0.55;
        this.spawnComicPopup(target.x, target.y - 30, 'PARRY!!', '#ffe135', 1.35);
        this.spawnParticles(target.x, target.y, '#ffe135', 16, 220, 5);
        return;
      }

      let baseDmg = isWeapon ? 24 : (type === 'punch' ? (attacker.comboStep === 2 ? 15 : 10) : 18);
      let kb = isWeapon ? 360 : (type === 'punch' ? (attacker.comboStep === 2 ? 260 : 140) : (type === 'projectile' ? 240 : 340));
      let dmg = customDmg !== null ? customDmg : Math.round(baseDmg * attacker.getDamageMultiplier());

      const blocked = canGuard;
      if (blocked && type !== 'kick' && !isWeapon) {
        dmg = Math.max(2, Math.round(dmg * 0.25));
        kb *= 0.4;
        this.sfx.block();
        this.spawnComicPopup(target.x, target.y - 26, 'BLOCK!', '#38bdf8', 0.95);
        this.spawnParticles(target.x, target.y, '#93c5fd', 8, 130, 4);
      } else {
        if (blocked && type === 'kick') {
          this.spawnComicPopup(target.x, target.y - 34, 'GUARD BREAK!', '#f97316', 1.15);
          target.blocking = false;
        }
        if (isWeapon) {
          this.sfx.bonk();
          this.cam.shake = Math.max(this.cam.shake, 11);
          this.hitstop = 0.055;
          this.spawnComicPopup(target.x, target.y - 30, 'BONK!!', '#ffe135', 1.3);
        } else if (type === 'kick' || type === 'special' || attacker.comboStep === 2) {
          this.sfx.hitHeavy();
          this.cam.shake = Math.max(this.cam.shake, 10);
          this.hitstop = 0.055;
          const words = ['WHAM!!', 'KRAK!!', 'SMASH!!', 'BOOM!!'];
          this.spawnComicPopup(target.x, target.y - 28, words[Math.floor(Math.random() * words.length)], '#ffe135', 1.25);
        } else {
          this.sfx.hitLight();
          this.cam.shake = Math.max(this.cam.shake, 5);
          this.hitstop = 0.032;
          const words = ['POW!', 'BAP!', 'ZAP!', 'THWACK!'];
          this.spawnComicPopup(target.x, target.y - 26, words[Math.floor(Math.random() * words.length)], '#fb923c', 1.0);
        }
        this.spawnParticles(target.x, target.y, '#fde047', 12, 210, 5);
        target.hitstun = (type === 'kick' || type === 'special' || isWeapon) ? 0.36 : 0.20;
      }

      target.hp = Math.max(0, target.hp - dmg);
      target.flashTimer = 0.14;
      const ang = hitAngle !== null ? hitAngle : Math.atan2(target.y - attacker.y, target.x - attacker.x);
      target.vx += Math.cos(ang) * kb;
      target.vy += Math.sin(ang) * kb;

      this.panicNearbyPedestrians(target.x, target.y, 260);

      if (attacker.isPlayer) {
        attacker.grudge = Math.min(100, attacker.grudge + (type === 'kick' || type === 'special' ? 3.5 : 2.0));
        attacker.superMeter = Math.min(100, attacker.superMeter + 12);
        this.comboCount++;
        this.comboTimer = 2.0;
        this.score += dmg * 10 * Math.min(5, this.comboCount);
        if (!target.isPlayer && !target.isCop) {
          if (target.aiState !== AI_STATES.CALMED) {
            target.aiState = AI_STATES.COMBAT;
            target.grudge = Math.min(100, target.grudge + 12);
          } else {
            const lines = t('calmedRivalLines');
            target.say(lines[Math.floor(Math.random() * lines.length)], 2.4);
          }
        }
      } else if (target.isPlayer) {
        target.superMeter = Math.min(100, target.superMeter + 8);
      }

      if (target.hp <= 0) this.handleKO(attacker, target);
    }

    scheduleEndDay(outcome, delay = 1.25) {
      if (this.gameOver || this.pendingOutcome) return;
      this.pendingOutcome = outcome;
      this.pendingOutcomeTimer = delay;
    }

    handleKO(attacker, target) {
      target.ko = true;
      target.koTimer = 0;
      this.hitstop = 0.14;
      this.cam.shake = 16;
      this.screenFlash = 0.35;
      this.flashColor = null;

      if (target.isCop) {
        this.sfx.koFanfare();
        this.score += 750;
        this.spawnComicPopup(target.x, target.y - 30, 'COP KO! +750', '#38bdf8', 1.3);
        return;
      }

      if (target.isPlayer) {
        this.sfx.hitHeavy();
        this.endDay('defeat');
      } else {
        this.sfx.koFanfare();
        this.koDecals.push({ x: target.x, y: target.y, short: target.short });
        this.score += 1500 + Math.round(this.player.grudge * 15);
        this.player.grudge = Math.min(100, this.player.grudge + 26);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 20);
        this.showBanner(t('koBanner'), `${target.name} — ${t('koSub')}`, 2.1);
        this.spawnParticles(target.x, target.y, '#ef4444', 24, 260, 6);

        const remaining = this.rivals.filter((r) => !r.ko && r.aiState !== AI_STATES.CALMED);
        if (remaining.length === 0) {
          this.scheduleEndDay('victory', 1.3);
        }
      }
    }

    hitNearbyProps(attacker, range) {
      const hx = attacker.x + Math.cos(attacker.angle) * (range * 0.72);
      const hy = attacker.y + Math.sin(attacker.angle) * (range * 0.72);
      for (const p of this.world.props) {
        if (p.broken) continue;
        if (Math.hypot(p.x - hx, p.y - hy) < p.r + 32) {
          p.hp -= 20;
          p.shake = 0.2;
          if (p.type === 'parked_car') {
            this.sfx.carHorn();
            p.alarmTimer = 5.0;
            this.soundRings.push({ x: p.x, y: p.y, r: 20, maxR: 420, color: '#ef4444', alpha: 0.9 });
            this.spawnComicPopup(p.x, p.y - 24, 'WEE-WOO!', '#ef4444', 1.0);
            this.spawnParticles(p.x, p.y, p.color, 10, 160, 4);
            for (const r of this.rivals) {
              if (!r.ko && r.aiState === AI_STATES.WANDER && Math.hypot(r.x - p.x, r.y - p.y) < 620) {
                r.aiState = AI_STATES.SEARCH;
                r.investigateX = p.x; r.investigateY = p.y; r.aiTimer = 6.0;
                r.say('?!', 1.6);
              }
            }
          }
          if (p.hp <= 0) {
            p.broken = true;
            this.propsSmashed++;
            this.score += 150;
            // Summon Segway Mall Cop after smashing 4+ props!
            if (this.propsSmashed === 4 && !this.mallCop) {
              this.spawnMallCop();
            }
            if (p.type === 'hydrant') {
              p.sprayTimer = 14.0;
              this.sfx.hydrant();
              this.spawnComicPopup(p.x, p.y - 24, 'SPLASH!!', '#38bdf8', 1.1);
              this.spawnParticles(p.x, p.y, '#38bdf8', 18, 220, 5);
            } else if (p.type === 'cone') {
              this.sfx.trashCan();
              this.pickups.push({ x: p.x, y: p.y, kind: 'cone', bob: 0, life: 22 });
            } else if (p.type === 'trash') {
              this.sfx.trashCan();
              this.spawnComicPopup(p.x, p.y - 24, 'CLANG!', '#cbd5e1', 1.0);
              this.spawnParticles(p.x, p.y, '#94a3b8', 14, 190, 5);
              const roll = Math.random();
              if (roll < 0.35) this.pickups.push({ x: p.x, y: p.y, kind: 'espresso', bob: 0, life: 25 });
              else if (roll < 0.55) this.pickups.push({ x: p.x, y: p.y, kind: 'taco', bob: 0, life: 25 });
              else if (roll < 0.78) this.pickups.push({ x: p.x, y: p.y, kind: 'lid', bob: 0, life: 25 });
              else this.pickups.push({ x: p.x, y: p.y, kind: 'briefcase', bob: 0, life: 25 });
            }
          }
        }
      }
    }

    panicNearbyPedestrians(x, y, radius) {
      for (const ped of this.pedestrians) {
        if (Math.hypot(ped.x - x, ped.y - y) < radius) {
          ped.panicTimer = 3.5;
          ped.angle = Math.atan2(ped.y - y, ped.x - x) + (Math.random() - 0.5) * 0.6;
          if (ped.speechTimer <= 0 && Math.random() < 0.45) {
            ped.speech = ped.panicLine; ped.speechTimer = 1.8;
          }
        }
      }
    }

    endDay(outcome) {
      this.pendingOutcome = null;
      this.pendingOutcomeTimer = 0;
      this.lastOutcome = outcome;
      this.gameOver = true;
      this.running = false;
      this.idleSec = 0;
      this.endInputLock = 0.9;
      this.paused = false;
      this.releaseHeldKeys();
      this.syncTouchControls();
      const pauseModal = document.getElementById('pauseModal');
      if (pauseModal) pauseModal.classList.add('hidden');
      const pauseBtn = document.getElementById('btnPause');
      if (pauseBtn) pauseBtn.textContent = t('pauseBtn');

      const totalArcade = SG.ARCADE_TOTAL_STAGES || 6;
      const isArcade = this.mode === 'arcade';
      const isBooth = this.mode === 'booth';
      const isSide = this.mode === 'sf1p' || this.mode === 'sf2p' || isBooth;

      if (isBooth && SG.Booth && this.matchTelemetry) {
        const winnerNum = outcome === 'p1_win' ? 1 : (outcome === 'p2_win' ? 2 : 0);
        const reason = this.sideEngine && this.sideEngine.lastFinishReason === 'timeup' ? 'timeup' : 'ko';
        this.lastTelemetrySummary = SG.Booth.finalizeTelemetry(this.matchTelemetry, {
          winner: winnerNum,
          reason,
          durationSec: this.sideEngine ? this.sideEngine.roundTime : 0
        });
        if (this.activeDraft && this.activeDraft.bansByActor) {
          this.lastBanMetaSummary = SG.Booth.recordBanMetaResult(
            SEC.getSafeStorage(),
            this.activeDraft.bansByActor,
            winnerNum
          );
        }
        this.matchTelemetry = null;
      }

      if (isArcade) {
        if (outcome === 'victory') {
          this.winStreak = (this.winStreak || 0) + 1;
          this.arcadeClearedStages = this.arcadeStage;
          if (this.arcadeStage < totalArcade) {
            this.score += 750 * this.arcadeStage;
            this.arcadeCanAdvance = true;
          } else {
            this.score += 5000;
            this.arcadeCanAdvance = false;
          }
        } else {
          this.winStreak = 0;
          this.arcadeCanAdvance = false;
        }
        this.renderArcadeChecklist();
      } else {
        this.arcadeCanAdvance = false;
        if (outcome === 'victory') {
          this.winStreak = (this.winStreak || 0) + 1;
          this.score += 500 * this.winStreak;
          if (isSide && this.sideEngine && this.sideEngine.p2 && this.sideEngine.p2.isBoss) {
            this.score += 2000;
          }
        } else if (outcome === 'defeat' || outcome === 'forgot') {
          this.winStreak = 0;
        }
      }

      if (this.score > this.highScore) {
        this.highScore = SEC.clampInt(this.score, this.highScore, 0, MAX_HIGH_SCORE);
        writeStoredHighScore(this.highScore);
      }
      const hiStart = document.getElementById('hiScoreStart');
      if (hiStart) hiStart.textContent = `HIGH SCORE: ${this.highScore.toLocaleString()}`;

      const modal = document.getElementById('endModal');
      const kos = isArcade
        ? this.arcadeClearedStages
        : (isSide ? (outcome === 'forgot' || outcome === 'defeat' || outcome === 'draw' ? 0 : 1) : this.rivals.filter((r) => r.ko).length);
      const total = isArcade ? totalArcade : (isSide ? 1 : this.rivals.length);
      document.getElementById('statScore').textContent = this.score.toLocaleString();
      document.getElementById('statKos').textContent = `${kos} / ${total}`;
      document.getElementById('statDist').textContent = `${Math.round(this.walkedDist / 10)}m`;
      document.getElementById('statProps').textContent = this.propsSmashed;
      document.getElementById('endForgottenReason').textContent =
        `${SG.currentLang === 'tr' ? 'Günün Sebebi' : 'Today\'s Grudge'}: "${this.grudgeReason}" • BEST: ${this.highScore.toLocaleString()}`;

      if (outcome === 'forgot') {
        this.sfx.forgotTrombone();
      }

      this.syncEndModalTexts(outcome);
      this.syncBoothEndSection(outcome);
      modal.classList.remove('hidden');
    }

    syncEndModalTexts(outcome) {
      const totalArcade = SG.ARCADE_TOTAL_STAGES || 6;
      const isArcade = this.mode === 'arcade';
      const isArcadeChamp = isArcade && outcome === 'victory' && this.arcadeStage >= totalArcade;
      const modal = document.getElementById('endModal');
      const card = modal && typeof modal.querySelector === 'function' ? modal.querySelector('.modal-card') : null;
      if (card) card.classList.toggle('arcade-champ-card', isArcadeChamp);

      const badge = document.getElementById('endBadge');
      const title = document.getElementById('endTitle');
      const quote = document.getElementById('endQuote');
      const playAgainBtn = document.getElementById('btnPlayAgain');

      if (outcome === 'forgot') {
        badge.style.background = '#64748b'; badge.textContent = t('forgotBadge');
        title.style.color = '#475569'; title.textContent = t('forgotTitle');
        const qs = t('forgotQuotes');
        quote.textContent = qs[Math.floor(Math.random() * qs.length)];
        playAgainBtn.textContent = isArcade ? t('arcadeRetryBtn') : t('playAgainBtn');
      } else if (outcome === 'defeat') {
        badge.style.background = '#dc2626'; badge.textContent = t('defeatBadge');
        title.style.color = '#ef4444'; title.textContent = t('defeatTitle');
        quote.textContent = t('defeatQuote');
        playAgainBtn.textContent = isArcade ? t('arcadeRetryBtn') : t('playAgainBtn');
      } else if (outcome === 'draw') {
        badge.style.background = '#64748b';
        badge.textContent = 'BOOTH TIME UP';
        title.style.color = '#475569';
        title.textContent = t('boothDrawTitle');
        quote.textContent = t('boothDrawQuote');
        playAgainBtn.textContent = t('playAgainBtn');
      } else if (outcome === 'p1_win' || outcome === 'p2_win') {
        badge.style.background = outcome === 'p1_win' ? '#f59e0b' : '#0284c7';
        badge.textContent = this.sideEngine && this.sideEngine.lastFinishReason === 'timeup' ? 'TIME UP' : 'K.O.';
        title.style.color = outcome === 'p1_win' ? '#f97316' : '#38bdf8';
        title.textContent = outcome === 'p1_win' ? t('p1WinTitle') : t('p2WinTitle');
        quote.textContent = this.sideEngine && this.sideEngine.arenaFloor === 2 ? t('rooftopWinQuote') : t('vsWinQuote');
        playAgainBtn.textContent = t('playAgainBtn');
      } else if (isArcade && this.arcadeStage < totalArcade) {
        const nextStage = this.arcadeStage + 1;
        badge.style.background = '#16a34a';
        badge.textContent = `${t('arcadeStageClearBadge')} (${t('arcadeStageLbl')} ${this.arcadeStage}/${totalArcade})`;
        title.style.color = '#f59e0b';
        title.textContent = t('arcadeStageClearTitle');
        quote.textContent = t('arcadeStageClearQuote');
        playAgainBtn.textContent = `${t('nextStageBtn')} (${t('arcadeStageLbl')} ${nextStage}/${totalArcade}) →`;
      } else if (isArcadeChamp) {
        badge.style.background = '#d97706';
        badge.textContent = t('arcadeChampBadge');
        title.style.color = '#f59e0b';
        title.textContent = t('arcadeChampTitle');
        quote.textContent = t('arcadeChampQuote');
        playAgainBtn.textContent = t('arcadeNewRunBtn');
      } else {
        badge.style.background = '#16a34a';
        badge.textContent = this.winStreak > 1
          ? `${t('victoryBadge')} • 🔥 STREAK x${this.winStreak}`
          : t('victoryBadge');
        title.style.color = '#f59e0b'; title.textContent = t('victoryTitle');
        quote.textContent = t('victoryQuote');
        playAgainBtn.textContent = t('playAgainBtn');
      }
    }

    update(dt) {
      this.endInputLock = Math.max(0, this.endInputLock - dt);
      this.pollGamepads();
      if (this.paused) return;
      if (this.hitstop > 0) { this.hitstop -= dt; return; }
      if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt);
      if (this.subwayOverlayTimer > 0) this.subwayOverlayTimer = Math.max(0, this.subwayOverlayTimer - dt);
      if (this.speedlineTimer > 0) this.speedlineTimer = Math.max(0, this.speedlineTimer - dt);
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          document.getElementById('eventBanner').classList.add('hidden');
          document.getElementById('eventSubBanner').classList.add('hidden');
        }
      }

      if (this.draftSession && !this.draftSession.locked && SG.Booth) {
        SG.Booth.tickDraft(this.draftSession, dt);
        const timerEl = document.getElementById('draftTimer');
        if (timerEl) timerEl.textContent = `${this.draftSession.remainingSec.toFixed(1)}s`;
        if (this.draftSession.locked) {
          this.launchBoothMatch();
        }
        return;
      }

      if (!this.running || this.gameOver) {
        if (this.mode === 'topdown') {
          this.updateTrafficAndPedestrians(dt);
          this.cam.x = 1480 + Math.sin(performance.now() * 0.00025) * 320;
          this.cam.y = 1040 + Math.cos(performance.now() * 0.0002) * 220;
        }
        if (!this.running && !this.gameOver && !this.inAttractMode && SG.Booth) {
          this.idleSec += dt;
          const editingSettings = document.activeElement && ['boothEventName', 'boothPrizeLine'].includes(document.activeElement.id);
          if (SG.Booth.shouldStartAttractMode(this.idleSec, this.running, Boolean(this.draftSession) || editingSettings)) {
            this.startAttractDemo();
          }
        }
        // Nobody claimed the result: give the booth back to the next person in line
        if (this.gameOver && this.mode === 'booth') {
          this.idleSec += dt;
          if (this.idleSec > 45) {
            this.resetBoothTitlePair(true);
            document.getElementById('btnBackTitle').click();
          }
        }
        return;
      }

      if (this.pendingOutcome) {
        this.pendingOutcomeTimer -= dt;
        if (this.pendingOutcomeTimer <= 0) {
          const out = this.pendingOutcome;
          this.pendingOutcome = null;
          this.endDay(out);
          return;
        }
      }

      this.dayMinutes += dt * 1.8;

      if (this.inAttractMode || this.mode === 'sf1p' || this.mode === 'sf2p' || this.mode === 'arcade' || this.mode === 'booth') {
        let sideDt = dt;
        if (this.koSlowMoTimer > 0) {
          this.koSlowMoTimer = Math.max(0, this.koSlowMoTimer - dt);
          sideDt = dt * 0.25;
        }
        this.sideEngine.update(sideDt);
        this.updateSideHUD();
        return;
      }

      // Top-Down Open-World Update
      this.updateTrafficAndPedestrians(dt);
      this.world.update(dt, [this.player, this.mallCop, ...this.rivals]);
      this.updatePlayerFighter(this.player, dt);
      this.updateRivals(dt);
      this.updateMallCop(dt);
      this.update1PCamera(dt);
      this.updateWorldEntities(dt);

      const inCombat = !!(this.activeRival && this.activeRival.aiState === AI_STATES.COMBAT && !this.activeRival.ko);
      const musicMode = inCombat ? 'combat' : (this.player.grudge < 30 ? 'chill' : 'explore');
      this.sfx.updateMusic(dt, musicMode);

      this.ambientSirenTimer -= dt;
      if (this.ambientSirenTimer <= 0) {
        this.ambientSirenTimer = 9 + Math.random() * 8;
        this.sfx.distantSiren(0.035);
        const alive = this.rivals.filter((r) => !r.ko && r.aiState !== AI_STATES.CALMED);
        if (alive.length > 0 && !this.activeRival) {
          const pick = alive[Math.floor(Math.random() * alive.length)];
          const dir = this.getCompassDirection(this.player.x, this.player.y, pick.x, pick.y);
          this.soundRings.push({ x: pick.x, y: pick.y, r: 12, maxR: 200, color: '#fb923c', alpha: 0.75 });
          this.showSoundCue(`♪ Rumor: ${pick.name} ${dir} (${this.world.getZone(pick.x)})`);
        }
      }

      this.updateTopDownHUD();
    }

    update1PCamera(dt) {
      const inCombat = !!(this.activeRival && this.activeRival.aiState === AI_STATES.COMBAT && !this.activeRival.ko);
      const targetZoom = inCombat ? 1.07 : 0.96;
      this.cam.zoom += (targetZoom - this.cam.zoom) * Math.min(1, dt * 3.5);
      const focusX = inCombat ? (this.player.x * 0.68 + this.activeRival.x * 0.32) : this.player.x;
      const focusY = inCombat ? (this.player.y * 0.68 + this.activeRival.y * 0.32) : this.player.y;
      this.cam.x += (focusX - this.cam.x) * Math.min(1, dt * 7);
      this.cam.y += (focusY - this.cam.y) * Math.min(1, dt * 7);
      this.cam.shake = Math.max(0, this.cam.shake - dt * 36);
    }

    updatePlayerFighter(p, dt) {
      p.attackCooldown = Math.max(0, p.attackCooldown - dt);
      p.specialCooldown = Math.max(0, p.specialCooldown - dt);
      p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
      p.hitstun = Math.max(0, p.hitstun - dt);
      p.flashTimer = Math.max(0, p.flashTimer - dt);
      p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      p.speechTimer = Math.max(0, p.speechTimer - dt);
      p.shoutCooldown = Math.max(0, p.shoutCooldown - dt);
      p.subwayCooldown = Math.max(0, p.subwayCooldown - dt);
      p.caffeineTimer = Math.max(0, p.caffeineTimer - dt);
      p.parryWindow = Math.max(0, p.parryWindow - dt);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }

      const blockPressed = !!(this.keys['KeyL'] || this.keys['ShiftLeft'] || this.keys['ShiftRight']);
      if (blockPressed && !p.wasBlocking && p.hitstun <= 0 && p.attackTimer <= 0 && p.dashTimer <= 0) p.parryWindow = 0.22;
      p.wasBlocking = blockPressed;
      p.blocking = blockPressed && p.hitstun <= 0 && p.attackTimer <= 0 && p.dashTimer <= 0;

      const prevX = p.x, prevY = p.y;
      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        p.x += p.dashDirX * 640 * dt; p.y += p.dashDirY * 640 * dt;
        this.afterimages.push({ x: p.x, y: p.y, angle: p.angle, color: '#fb923c', alpha: 0.45 });
      } else if (p.hitstun <= 0) {
        const { dx, dy } = this.getMoveInput();
        const moveScale = p.blocking ? 0.35 : (p.attackTimer > 0 ? 0.32 : 1.0);
        const spd = p.getMoveSpeed();
        p.x += dx * spd * moveScale * dt; p.y += dy * spd * moveScale * dt;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
          p.angle = Math.atan2(dy, dx);
          p.walkCycle += dt * 13 * moveScale;
        }
      }

      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.001, dt); p.vy *= Math.pow(0.001, dt);
      this.world.resolveCircleCollisions(p);
      this.walkedDist += Math.hypot(p.x - prevX, p.y - prevY);

      // Interactive Espresso / Döner Kiosks!
      for (const k of this.world.kiosks) {
        if (k.cooldown <= 0 && Math.hypot(p.x - k.x, p.y - k.y) < 58) {
          k.cooldown = 18;
          this.sfx.pickup();
          if (k.kind === 'espresso') {
            p.grudge = Math.min(100, p.grudge + 26);
            p.caffeineTimer = 6.0;
            this.spawnComicPopup(p.x, p.y - 28, 'CAFFEINE RUSH! ☕', '#f97316', 1.2);
          } else {
            p.hp = Math.min(p.maxHp, p.hp + 38);
            this.spawnComicPopup(p.x, p.y - 28, '+38 HP DÖNER! 🌮', '#22c55e', 1.2);
          }
        }
      }

      // Window-Shopping Distractions
      for (const d of this.world.distractions) {
        if (d.cd <= 0 && Math.hypot(p.x - d.x, p.y - d.y) < d.r) {
          d.cd = 16;
          p.grudge = Math.max(1, p.grudge - 2.5);
          const lines = t('distractionLines');
          p.say(lines[d.idx % lines.length], 2.2);
        }
      }

      // Subway Express
      if (p.subwayCooldown <= 0) {
        for (const sub of this.world.subways) {
          if (p.x > sub.x + 15 && p.x < sub.x + sub.w - 15 && p.y > sub.y + 15 && p.y < sub.y + sub.h - 15) {
            p.x = sub.exitX; p.y = sub.exitY;
            p.grudge = Math.min(100, p.grudge + 5);
            p.subwayCooldown = 3.2;
            this.cam.x = p.x; this.cam.y = p.y;
            this.subwayOverlayTimer = 0.65;
            this.sfx.subway();
            this.showBanner(t('subwayBanner'), t('subwaySub'), 1.6);
            break;
          }
        }
      }

      if (p.attackTimer > 0) {
        p.attackTimer -= dt;
        if (!p.attackHitApplied && p.attackTimer <= p.attackDuration * 0.58) {
          p.attackHitApplied = true;
          if (p.attackType === 'punch' || p.attackType === 'kick') {
            const opponents = this.getOpponentsOf(p);
            let closest = null, bestD = 92;
            for (const o of opponents) {
              const d = Math.hypot(o.x - p.x, o.y - p.y);
              if (d < bestD) { bestD = d; closest = o; }
            }
            if (closest) p.angle = Math.atan2(closest.y - p.y, closest.x - p.x);

            const range = p.attackType === 'kick' ? 68 : 56;
            for (const o of opponents) {
              const dx = o.x - p.x, dy = o.y - p.y;
              if (Math.hypot(dx, dy) <= range + o.r) {
                let diff = Math.abs(Math.atan2(dy, dx) - p.angle);
                if (diff > Math.PI) diff = Math.PI * 2 - diff;
                if (diff < 1.15) this.applyMeleeHit(p, o, p.attackType);
              }
            }
            this.hitNearbyProps(p, range);
          }
        }
      }

      const inCloseFight = !!(this.activeRival && !this.activeRival.ko && this.activeRival.aiState === AI_STATES.COMBAT);
      p.grudge = Math.max(0, p.grudge - (inCloseFight ? 0.22 : 1.50) * dt);

      if (p.grudge >= 70 && Math.random() < dt * 6) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 16, y: p.y - 18,
          vx: (Math.random() - 0.5) * 18, vy: -35 - Math.random() * 25,
          size: 4, color: '#ef4444', life: 0.45, maxLife: 0.45
        });
      }
      if (p.grudge < 35 && p.grudge > 0) {
        p.lowGrudgeMutterTimer -= dt;
        if (p.lowGrudgeMutterTimer <= 0 && p.speechTimer <= 0) {
          p.lowGrudgeMutterTimer = 4.2;
          const lines = t('playerLowGrudgeLines');
          p.say(lines[Math.floor(Math.random() * lines.length)], 2.4);
        }
      }
      if (p.grudge <= 0 && !this.gameOver) {
        p.say(SG.currentLang === 'tr' ? 'Niye sinirlenmiştim ki? 🤷' : 'Wait... why was I mad? 🤷', 4.0);
        for (const r of this.rivals) { if (!r.ko) r.aiState = AI_STATES.CALMED; }
        this.endDay('forgot');
      }
    }

    updateMallCop(dt) {
      const c = this.mallCop;
      if (!c || c.ko) return;
      c.speechTimer = Math.max(0, c.speechTimer - dt);
      c.flashTimer = Math.max(0, c.flashTimer - dt);
      c.hitstun = Math.max(0, c.hitstun - dt);
      c.attackCooldown = Math.max(0, c.attackCooldown - dt);
      const p = this.player;
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (c.hitstun <= 0) {
        const a = Math.atan2(p.y - c.y, p.x - c.x);
        c.angle = a;
        if (d > 58) {
          c.x += Math.cos(a) * c.speed * dt;
          c.y += Math.sin(a) * c.speed * dt;
        } else if (c.attackCooldown <= 0) {
          c.attackCooldown = 1.25;
          this.sfx.whistle();
          this.applyMeleeHit(c, p, 'punch');
        }
      }
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.vx *= Math.pow(0.001, dt); c.vy *= Math.pow(0.001, dt);
      this.world.resolveCircleCollisions(c);
    }

    updateRivals(dt) {
      const p = this.player;
      let closestCombat = null, closestCombatDist = Infinity;
      let closestNearby = null, closestNearbyDist = Infinity;

      for (const r of this.rivals) {
        r.speechTimer = Math.max(0, r.speechTimer - dt);
        r.flashTimer = Math.max(0, r.flashTimer - dt);
        r.hitstun = Math.max(0, r.hitstun - dt);
        r.invulnTimer = Math.max(0, r.invulnTimer - dt);
        r.attackCooldown = Math.max(0, r.attackCooldown - dt);
        r.specialCooldown = Math.max(0, r.specialCooldown - dt);
        r.dashCooldown = Math.max(0, r.dashCooldown - dt);

        if (r.ko) {
          r._announcedCombat = false;
          r.koTimer += dt;
          r.x += r.vx * dt; r.y += r.vy * dt;
          r.vx *= Math.pow(0.002, dt); r.vy *= Math.pow(0.002, dt);
          this.world.resolveCircleCollisions(r);
          continue;
        }

        const distToPlayer = Math.hypot(p.x - r.x, p.y - r.y);
        if (r.aiState !== AI_STATES.COMBAT && r.aiState !== AI_STATES.CALMED) {
          r.grudge = Math.max(0, r.grudge - r.aiCalmRate * dt);
          if (r.grudge <= 0) {
            r.aiState = AI_STATES.CALMED;
            r.blocking = false;
            const lines = t('calmedRivalLines');
            r.say(lines[Math.floor(Math.random() * lines.length)], 2.8);
          }
        }
        if (r.attackTimer > 0) {
          r.attackTimer -= dt;
          if (!r.attackHitApplied && r.attackTimer <= r.attackDuration * 0.52) {
            r.attackHitApplied = true;
            if (r.attackType === 'punch' || r.attackType === 'kick') {
              const range = r.attackType === 'kick' ? 62 : 52;
              if (distToPlayer <= range + p.r) this.applyMeleeHit(r, p, r.attackType);
            }
          }
        }
        if (r.hitstun > 0) {
          r.blocking = false;
        } else {
          if (r.dashTimer > 0) {
            r.dashTimer -= dt;
            r.x += r.dashDirX * 520 * dt; r.y += r.dashDirY * 520 * dt;
          } else {
            switch (r.aiState) {
              case AI_STATES.WANDER: this.aiStepWander(r, distToPlayer, dt); break;
              case AI_STATES.SEARCH: this.aiStepSearch(r, distToPlayer, dt); break;
              case AI_STATES.COMBAT: this.aiStepCombat(r, distToPlayer, dt); break;
              case AI_STATES.CALMED: this.aiStepCalmed(r, distToPlayer, dt); break;
            }
          }
        }
        if (r.aiState === AI_STATES.COMBAT) {
          if (distToPlayer <= 540 && distToPlayer < closestCombatDist) {
            closestCombatDist = distToPlayer;
            closestCombat = r;
          }
        } else {
          r._announcedCombat = false;
          if (r.aiState !== AI_STATES.CALMED && distToPlayer < 420 && distToPlayer < closestNearbyDist) {
            closestNearbyDist = distToPlayer;
            closestNearby = r;
          }
        }
        r.x += r.vx * dt; r.y += r.vy * dt;
        r.vx *= Math.pow(0.001, dt); r.vy *= Math.pow(0.001, dt);
        this.world.resolveCircleCollisions(r);
      }

      const closestEngaged = closestCombat || closestNearby;
      if (closestEngaged && closestEngaged.aiState === AI_STATES.COMBAT && !closestEngaged._announcedCombat) {
        closestEngaged._announcedCombat = true;
        this.showBanner(t('challengerBanner'), `${closestEngaged.name} — ${t('fightSub')}`, 1.7);
        this.sfx.challenger();
      }
      this.activeRival = closestEngaged;

      // Prevent softlock when all remaining rivals have calmed down!
      if (!this.gameOver && !this.pendingOutcome && this.rivals.length > 0) {
        const remainingHostile = this.rivals.some((rv) => !rv.ko && rv.aiState !== AI_STATES.CALMED);
        if (!remainingHostile) {
          const anyKo = this.rivals.some((rv) => rv.ko);
          this.scheduleEndDay(anyKo ? 'victory' : 'forgot', 1.1);
        }
      }
    }

    aiStepWander(r, distToPlayer, dt) {
      r.blocking = false; r.aiTimer -= dt;
      if (distToPlayer < 210) { r.aiState = AI_STATES.COMBAT; r.say(r.taunts[Math.floor(Math.random() * r.taunts.length)], 2.2); return; }
      if (distToPlayer < 350) { r.aiState = AI_STATES.SEARCH; r.investigateX = this.player.x; r.investigateY = this.player.y; r.aiTimer = 4.5; r.say('WAIT... IS THAT HIM?!', 1.8); return; }
      if (Math.hypot(r.targetX - r.x, r.targetY - r.y) < 24 || r.aiTimer <= 0) {
        r.aiTimer = 3.0 + Math.random() * 3.5;
        const ang = Math.random() * Math.PI * 2, rad = 110 + Math.random() * 230;
        const nx = Math.max(90, Math.min(SG.WORLD_W - 90, r.homeX + Math.cos(ang) * rad));
        const ny = Math.max(90, Math.min(SG.WORLD_H - 90, r.homeY + Math.sin(ang) * rad));
        if (!this.world.isPointInBuilding(nx, ny, 28)) { r.targetX = nx; r.targetY = ny; }
      } else {
        const ang = Math.atan2(r.targetY - r.y, r.targetX - r.x);
        r.angle = ang; r.x += Math.cos(ang) * (r.speed * 0.48) * dt; r.y += Math.sin(ang) * (r.speed * 0.48) * dt; r.walkCycle += dt * 7;
      }
    }

    aiStepSearch(r, distToPlayer, dt) {
      r.blocking = false; r.aiTimer -= dt;
      if (distToPlayer < 225) { r.aiState = AI_STATES.COMBAT; r.say(r.taunts[Math.floor(Math.random() * r.taunts.length)], 2.2); return; }
      const dx = r.investigateX - r.x, dy = r.investigateY - r.y, d = Math.hypot(dx, dy);
      if (d > 28) {
        const ang = Math.atan2(dy, dx);
        r.angle = ang; r.x += Math.cos(ang) * (r.speed * 0.78) * dt; r.y += Math.sin(ang) * (r.speed * 0.78) * dt; r.walkCycle += dt * 10;
      }
      if (r.aiTimer <= 0 || d <= 28) { r.aiState = AI_STATES.WANDER; r.say('Must\'ve been the wind...', 1.7); }
    }

    aiStepCombat(r, distToPlayer, dt) {
      const p = this.player;
      const angToPlayer = Math.atan2(p.y - r.y, p.x - r.x);
      r.angle = angToPlayer;
      if (distToPlayer > 520) { r.aiState = AI_STATES.SEARCH; r.investigateX = p.x; r.investigateY = p.y; r.aiTimer = 5.0; r.say('HEY! COME BACK HERE!', 1.8); return; }
      r.aiAttackDelay -= dt; r.aiTimer -= dt;
      if (r.aiTimer <= 0) {
        r.aiTimer = 0.8 + Math.random() * 1.1;
        r.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
        r.blocking = p.attackTimer > 0 && distToPlayer < 95 && Math.random() < 0.42;
      }
      if (r.attackTimer <= 0) {
        if (distToPlayer > 72) {
          const weave = angToPlayer + r.aiStrafeDir * 0.35;
          const spd = r.blocking ? r.speed * 0.4 : r.speed * 0.92;
          r.x += Math.cos(weave) * spd * dt; r.y += Math.sin(weave) * spd * dt; r.walkCycle += dt * 11;
        } else {
          const perp = angToPlayer + r.aiStrafeDir * (Math.PI / 2);
          r.x += Math.cos(perp) * (r.speed * 0.36) * dt; r.y += Math.sin(perp) * (r.speed * 0.36) * dt; r.walkCycle += dt * 6;
        }
      }
      if (r.aiAttackDelay <= 0) {
        if (distToPlayer < 72) {
          r.blocking = false;
          const roll = Math.random();
          if (roll < 0.58) r.startAttack('punch', this);
          else if (roll < 0.88) r.startAttack('kick', this);
          else r.startAttack('special', this);
          r.aiAttackDelay = 0.52 + Math.random() * 0.55;
        } else if (distToPlayer > 140 && distToPlayer < 290 && r.specialCooldown <= 0 && Math.random() < 0.35) {
          r.blocking = false; r.startAttack('special', this); r.aiAttackDelay = 1.1;
        } else if (distToPlayer > 120 && r.dashCooldown <= 0 && Math.random() < 0.25) {
          r.startDash(Math.cos(angToPlayer), Math.sin(angToPlayer), this); r.aiAttackDelay = 0.45;
        } else {
          r.aiAttackDelay = 0.35;
        }
      }
    }

    aiStepCalmed(r, distToPlayer, dt) {
      r.blocking = false;
      if (distToPlayer < 95 && r.speechTimer <= 0) {
        const lines = t('calmedRivalLines');
        r.say(lines[Math.floor(Math.random() * lines.length)], 2.8);
      }
      r.aiTimer -= dt;
      if (Math.hypot(r.targetX - r.x, r.targetY - r.y) < 20 || r.aiTimer <= 0) {
        r.aiTimer = 4 + Math.random() * 4;
        const ang = Math.random() * Math.PI * 2;
        const nx = Math.max(100, Math.min(SG.WORLD_W - 100, r.x + Math.cos(ang) * 140));
        const ny = Math.max(100, Math.min(SG.WORLD_H - 100, r.y + Math.sin(ang) * 140));
        if (!this.world.isPointInBuilding(nx, ny, 28)) { r.targetX = nx; r.targetY = ny; }
      } else {
        const ang = Math.atan2(r.targetY - r.y, r.targetX - r.x);
        r.angle = ang; r.x += Math.cos(ang) * 52 * dt; r.y += Math.sin(ang) * 52 * dt; r.walkCycle += dt * 4;
      }
    }

    updateTrafficAndPedestrians(dt) {
      for (const ped of this.pedestrians) {
        ped.speechTimer = Math.max(0, ped.speechTimer - dt);
        if (ped.panicTimer > 0) {
          ped.panicTimer -= dt;
          ped.x += Math.cos(ped.angle) * (ped.speed * 2.4) * dt;
          ped.y += Math.sin(ped.angle) * (ped.speed * 2.4) * dt;
          ped.walkPhase += dt * 16;
        } else {
          ped.turnTimer -= dt;
          if (ped.turnTimer <= 0) { ped.turnTimer = 2.0 + Math.random() * 3.5; ped.angle += (Math.random() - 0.5) * 1.8; }
          ped.x += Math.cos(ped.angle) * ped.speed * dt; ped.y += Math.sin(ped.angle) * ped.speed * dt;
          ped.walkPhase += dt * 7;
        }
        if (this.world.isPointInBuilding(ped.x, ped.y, ped.r + 4) || ped.x < 50 || ped.x > SG.WORLD_W - 50 || ped.y < 50 || ped.y > SG.WORLD_H - 50) {
          ped.angle += Math.PI * 0.75; this.world.resolveCircleCollisions(ped);
        }
      }

      const activeFighters = [this.player, this.mallCop, ...this.rivals].filter((f) => f && !f.ko);
      for (const car of this.cars) {
        car.honkCooldown = Math.max(0, car.honkCooldown - dt);
        let shouldStop = false;
        const redForCar = (car.axis === 'v' && (this.world.trafficPhase === 2 || this.world.trafficPhase === 3))
                       || (car.axis === 'h' && (this.world.trafficPhase === 0 || this.world.trafficPhase === 1));
        if (redForCar) {
          for (const inter of this.world.intersections) {
            if (car.axis === 'h') {
              const df = car.dir === 1 ? (inter.x - (car.x + 34)) : ((car.x - 34) - (inter.x + inter.w));
              if (df > 0 && df < 42 && Math.abs(car.y - inter.cy) < inter.h * 0.6) { shouldStop = true; break; }
            } else {
              const df = car.dir === 1 ? (inter.y - (car.y + 34)) : ((car.y - 34) - (inter.y + inter.h));
              if (df > 0 && df < 42 && Math.abs(car.x - inter.cx) < inter.w * 0.6) { shouldStop = true; break; }
            }
          }
        }
        if (!shouldStop) {
          for (const f of activeFighters) {
            const fx = car.axis === 'h' ? car.x + car.dir * 52 : car.x;
            const fy = car.axis === 'v' ? car.y + car.dir * 52 : car.y;
            if (Math.hypot(f.x - fx, f.y - fy) < 42) {
              shouldStop = true;
              if (car.honkCooldown <= 0 && this.player && Math.hypot(car.x - this.player.x, car.y - this.player.y) < 480) {
                car.honkCooldown = 2.4; this.sfx.carHorn();
                this.spawnComicPopup(car.x, car.y - 24, 'HONK!', '#ffe135', 0.85);
              }
              break;
            }
          }
        }
        car.curSpeed += ((shouldStop ? 0 : car.speed) - car.curSpeed) * Math.min(1, dt * 6);
        if (car.axis === 'h') {
          car.x += car.dir * car.curSpeed * dt;
          if (car.x > SG.WORLD_W + 90) car.x = -90;
          if (car.x < -90) car.x = SG.WORLD_W + 90;
        } else {
          car.y += car.dir * car.curSpeed * dt;
          if (car.y > SG.WORLD_H + 90) car.y = -90;
          if (car.y < -90) car.y = SG.WORLD_H + 90;
        }
      }
    }

    updateWorldEntities(dt) {
      for (const p of this.world.props) {
        if (p.shake > 0) p.shake = Math.max(0, p.shake - dt);
        if (p.alarmTimer > 0) p.alarmTimer = Math.max(0, p.alarmTimer - dt);
        if (p.type === 'hydrant' && p.broken && p.sprayTimer > 0) {
          p.sprayTimer -= dt;
          if (Math.random() < dt * 28) {
            this.particles.push({
              x: p.x + (Math.random() - 0.5) * 6, y: p.y,
              vx: (Math.random() - 0.5) * 120, vy: -90 - Math.random() * 90,
              size: 4 + Math.random() * 3,
              color: Math.random() < 0.4 ? '#e0f2fe' : '#38bdf8', life: 0.45, maxLife: 0.45
            });
          }
          const nowSec = performance.now() / 1000;
          const tdFighters = this.player ? [this.player, ...this.rivals] : this.rivals;
          for (const f of tdFighters) {
            if (!f.ko && (f.nextGeyserAt || 0) <= nowSec && Math.hypot(f.x - p.x, f.y - p.y) < 38) {
              f.nextGeyserAt = nowSec + 1.9;
              const ang = Math.atan2(f.y - p.y, f.x - p.x);
              f.vx += Math.cos(ang) * 340;
              f.vy += Math.sin(ang) * 340;
              f.grudge = Math.min(100, f.grudge + 8);
              this.sfx.hydrant();
              this.spawnComicPopup(f.x, f.y - 34, 'SPLASH! +8% 💦', '#38bdf8', 1.05);
            }
          }
        }
      }

      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
        this.particles.push({
          x: pr.x, y: pr.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
          size: 5, color: pr.color, life: 0.2, maxLife: 0.2
        });
        let hit = !!this.world.isPointInBuilding(pr.x, pr.y, 6);
        for (const tgt of this.getOpponentsOf(pr.owner)) {
          if (Math.hypot(tgt.x - pr.x, tgt.y - pr.y) < pr.r + tgt.r) {
            this.applyMeleeHit(
              pr.owner,
              tgt,
              pr.weaponKind ? 'weapon' : 'projectile',
              !!pr.weaponKind,
              typeof pr.dmg === 'number' ? pr.dmg : null,
              Math.atan2(pr.vy, pr.vx)
            );
            hit = true; break;
          }
        }
        if (hit || pr.life <= 0) {
          this.spawnParticles(pr.x, pr.y, pr.color, 14, 220, 5);
          this.projectiles.splice(i, 1);
        }
      }

      // Pickups (Espresso, Taco, Street Weapons!)
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.bob += dt * 5; pk.life -= dt;
        if (pk.life <= 0) { this.pickups.splice(i, 1); continue; }
        if (this.player && !this.player.ko && Math.hypot(this.player.x - pk.x, this.player.y - pk.y) < this.player.r + 18) {
          this.sfx.pickup();
          if (pk.kind === 'espresso') {
            this.player.grudge = Math.min(100, this.player.grudge + 22);
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 12);
            this.spawnComicPopup(pk.x, pk.y - 20, '+22% GRUDGE! ☕', '#f97316', 1.15);
          } else if (pk.kind === 'taco') {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
            this.spawnComicPopup(pk.x, pk.y - 20, '+30 HP! 🌮', '#22c55e', 1.15);
          } else {
            this.player.weapon = pk.kind;
            this.spawnComicPopup(pk.x, pk.y - 22, 'WEAPON! [C] THROW', '#ffe135', 1.1);
          }
          this.pickups.splice(i, 1);
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= Math.pow(0.05, dt); pt.vy *= Math.pow(0.05, dt); pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.y += pp.vy * dt; pp.life -= dt;
        if (pp.life <= 0) this.popups.splice(i, 1);
      }
      for (let i = this.soundRings.length - 1; i >= 0; i--) {
        const sr = this.soundRings[i];
        sr.r += 420 * dt; sr.alpha -= dt * 1.1;
        if (sr.r >= sr.maxR || sr.alpha <= 0) this.soundRings.splice(i, 1);
      }
      for (let i = this.afterimages.length - 1; i >= 0; i--) {
        this.afterimages[i].alpha -= dt * 2.6;
        if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
      }
    }

    /* =======================================================================
       HUD UPDATES (BOTH SIDE-VIEW SF MODE & TOP-DOWN MODE)
       ======================================================================= */
    updateSideHUD() {
      const p1 = this.sideEngine.p1;
      const p2 = this.sideEngine.p2;
      if (!p1 || !p2) return;
      // The booth is read from a few metres away: names, bars and the clock, words only when they call for a press
      const booth = this.mode === 'booth';

      document.getElementById('p1Name').textContent = typeof SG.getFighterDisplayName === 'function'
        ? SG.getFighterDisplayName(p1, booth)
        : p1.name;
      const hp1 = Math.max(0, (p1.hp / p1.maxHp) * 100);
      document.getElementById('p1HealthFill').style.width = `${hp1}%`;
      document.getElementById('p1HealthTrail').style.width = `${hp1}%`;
      document.getElementById('p1HpText').textContent = `${Math.ceil(p1.hp)}/${p1.maxHp}`;
      const superChip = document.getElementById('koCountText');
      superChip.textContent = `SUPER ${Math.floor(p1.superMeter)}%`;
      superChip.classList.remove('hidden');
      document.getElementById('rivalZoneHint').classList.remove('hidden');
      document.getElementById('scoreDisplay').textContent = `SCORE ${String(this.score).padStart(6, '0')}`;

      this.updateGrudgeBarDOM(p1.grudge, p1.superMeter);

      const zoneBadge = document.getElementById('zoneBadge');
      if (this.mode === 'arcade') {
        zoneBadge.classList.remove('hidden');
        zoneBadge.textContent = this.getArcadeZoneLabel();
        const isFinal = this.arcadeStage >= (SG.ARCADE_TOTAL_STAGES || 6);
        const zCol = (isFinal || this.sideEngine.merged) ? '#ef4444' : '#ffe135';
        zoneBadge.style.color = zCol;
        zoneBadge.style.borderColor = zCol;
        this.renderArcadeChecklist();
      } else {
        zoneBadge.classList.add('hidden');
      }

      if (this.mode === 'booth' && this.sideEngine.matchTimeLimit > 0) {
        const rem = Math.max(0, Math.ceil(this.sideEngine.matchTimeLimit - this.sideEngine.roundTime));
        document.getElementById('clockText').textContent = `${String(rem).padStart(2, '0')}s`;
      } else {
        const hrs = Math.floor(this.dayMinutes / 60) % 24;
        const mins = Math.floor(this.dayMinutes % 60);
        document.getElementById('clockText').textContent = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      }

      // Right panel: P2 / AI Rival
      document.getElementById('rivalName').textContent = typeof SG.getFighterDisplayName === 'function'
        ? SG.getFighterDisplayName(p2, booth)
        : p2.name;
      const hp2 = Math.max(0, (p2.hp / p2.maxHp) * 100);
      document.getElementById('rivalHealthFill').style.width = `${hp2}%`;
      document.getElementById('rivalHealthTrail').style.width = `${hp2}%`;
      document.getElementById('rivalHpText').textContent = `${Math.ceil(p2.hp)}/${p2.maxHp}`;
      document.getElementById('rivalStateTag').textContent = this.getArenaLabel(p2.floor);
      const rivalSuper = document.getElementById('rivalSuperFill');
      if (rivalSuper) {
        rivalSuper.style.width = `${Math.min(100, p2.superMeter)}%`;
        rivalSuper.style.backgroundColor = p2.superMeter >= 100 ? '#ffe135' : '#38bdf8';
      }
      if (booth) {
        const callUltra = (id, fighter, playerNum, key) => {
          const chip = document.getElementById(id);
          const locked = SG.Booth && SG.Booth.isAbilityBanned(this.activeDraft, playerNum, 'super');
          const ready = fighter.superMeter >= 100 && !locked;
          chip.textContent = ready ? `ULTRA [${key}]` : '';
          chip.classList.toggle('hidden', !ready);
        };
        callUltra('koCountText', p1, 1, 'T');
        callUltra('rivalZoneHint', p2, 2, 'U');
      } else if (this.mode === 'sf2p') {
        const p2Sup = p2.superMeter >= 100 ? '⚡ULTRA [U]!' : `SUP ${Math.floor(p2.superMeter)}%`;
        document.getElementById('rivalZoneHint').textContent = `${p2Sup} • ${t('grudge')} ${Math.ceil(p2.grudge)}%`;
      } else {
        document.getElementById('rivalZoneHint').textContent = `${t('grudge')} ${Math.ceil(p2.grudge)}%`;
      }
      document.getElementById('rivalGrudgeFill').style.width = `${p2.grudge}%`;
      const renderRoundPips = (elId, wins, total, cls) => {
        const el = document.getElementById(elId);
        if (!el) return;
        if (total <= 1) {
          el.classList.add('hidden');
          return;
        }
        el.classList.remove('hidden');
        const frag = document.createDocumentFragment();
        for (let i = 0; i < total; i++) {
          const pip = document.createElement('span');
          pip.className = `round-pip${i < wins ? ` ${cls}` : ''}`;
          frag.appendChild(pip);
        }
        el.replaceChildren(frag);
      };
      renderRoundPips('p1RoundPips', this.sideEngine.p1RoundWins || 0, this.sideEngine.roundsToWin || 1, 'won-p1');
      renderRoundPips('p2RoundPips', this.sideEngine.p2RoundWins || 0, this.sideEngine.roundsToWin || 1, 'won-p2');
      // Keys are a first-round reminder, not part of the furniture
      const strip = document.getElementById('controlsStrip');
      if (strip) strip.classList.toggle('hidden', (this.mode === 'booth' || this.mode === 'sf2p') && this.sideEngine.roundNumber > 1);
      const banStrip = document.getElementById('activeBanStrip');
      if (this.mode === 'booth' && this.activeDraft && this.activeDraft.bannedForPlayer) {
        const fmt = SG.Booth && typeof SG.Booth.formatBanTag === 'function'
          ? SG.Booth.formatBanTag
          : (x) => String(x || '-').toUpperCase();
        const b1 = this.activeDraft.bannedForPlayer[1] ? fmt(this.activeDraft.bannedForPlayer[1]) : '-';
        const b2 = this.activeDraft.bannedForPlayer[2] ? fmt(this.activeDraft.bannedForPlayer[2]) : '-';
        if (banStrip) {
          banStrip.textContent = `BAN • P1:${b1} | P2:${b2}`;
          banStrip.classList.remove('hidden');
        }
      } else {
        if (banStrip) banStrip.classList.add('hidden');
      }
      document.getElementById('grudgeReasonHud').textContent = booth ? t('grudge') : `${t('grudge')}: ${this.grudgeReason}`;
      if (booth) document.getElementById('grudgeStateText').textContent = t('grudge');

      const comboBox = document.getElementById('comboBox');
      if (this.comboCount >= 2) {
        comboBox.classList.remove('hidden');
        document.getElementById('comboCountText').textContent = `${this.comboCount} HITS!`;
      } else {
        comboBox.classList.add('hidden');
      }
    }

    updateTopDownHUD() {
      const p = this.player;
      document.getElementById('p1Name').textContent = typeof SG.getFighterDisplayName === 'function'
        ? SG.getFighterDisplayName(p, false)
        : p.name;
      const hpPct = Math.max(0, (p.hp / p.maxHp) * 100);
      document.getElementById('p1HealthFill').style.width = `${hpPct}%`;
      document.getElementById('p1HealthTrail').style.width = `${hpPct}%`;
      document.getElementById('p1HpText').textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;

      const kos = this.rivals.filter((r) => r.ko).length;
      document.getElementById('koCountText').textContent = `KO ${kos}/${this.rivals.length} • SUP ${Math.floor(p.superMeter)}%`;
      document.getElementById('scoreDisplay').textContent = `SCORE ${String(this.score).padStart(6, '0')}`;

      this.updateGrudgeBarDOM(p.grudge, p.superMeter);

      const zone = this.world.getZone(p.x);
      const zoneBadge = document.getElementById('zoneBadge');
      zoneBadge.textContent = zone;
      zoneBadge.style.color = zone === 'DOWNTOWN' ? '#fb923c' : '#38bdf8';
      zoneBadge.style.borderColor = zone === 'DOWNTOWN' ? '#fb923c' : '#38bdf8';

      const hrs = Math.floor(this.dayMinutes / 60) % 24;
      const mins = Math.floor(this.dayMinutes % 60);
      document.getElementById('clockText').textContent = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

      const r = this.activeRival;
      document.getElementById('grudgeReasonHud').textContent = `${SG.currentLang === 'tr' ? 'KİN' : 'GRUDGE'}: ${this.grudgeReason}`;
      if (r && !r.ko) {
        document.getElementById('rivalName').textContent = typeof SG.getFighterDisplayName === 'function'
          ? SG.getFighterDisplayName(r, false)
          : r.name;
        const rPct = (r.hp / r.maxHp) * 100;
        document.getElementById('rivalHealthFill').style.width = `${rPct}%`;
        document.getElementById('rivalHealthTrail').style.width = `${rPct}%`;
        document.getElementById('rivalHpText').textContent = `${Math.ceil(r.hp)}/${r.maxHp}`;
        document.getElementById('rivalStateTag').textContent = r.aiState;
        document.getElementById('rivalZoneHint').textContent = `${this.world.getZone(r.x)} • ${t('grudge')} ${Math.ceil(r.grudge)}%`;
        document.getElementById('rivalGrudgeFill').style.width = `${r.grudge}%`;
      } else {
        document.getElementById('rivalName').textContent = t('noRival');
        document.getElementById('rivalHealthFill').style.width = '0%';
        document.getElementById('rivalHealthTrail').style.width = '0%';
        document.getElementById('rivalHpText').textContent = '--';
        document.getElementById('rivalStateTag').textContent = t('searchingCity');
        document.getElementById('rivalZoneHint').textContent = t('roamHint');
        document.getElementById('rivalGrudgeFill').style.width = '0%';
      }

      // Rival Checklist Badges
      const listEl = document.getElementById('rivalChecklist');
      if (listEl) {
        const frag = document.createDocumentFragment();
        for (const rv of this.rivals) {
          const icon = rv.ko ? '💀' : (rv.aiState === AI_STATES.CALMED ? '☕' : '🔥');
          const bg = rv.ko ? '#334155' : (rv.aiState === AI_STATES.CALMED ? '#0369a1' : '#b91c1c');
          const chip = document.createElement('span');
          chip.className = 'rival-chip';
          chip.style.background = bg;
          chip.textContent = `${icon}${rv.short}`;
          frag.appendChild(chip);
        }
        listEl.replaceChildren(frag);
      }

      const comboBox = document.getElementById('comboBox');
      if (this.comboCount >= 2) {
        comboBox.classList.remove('hidden');
        document.getElementById('comboCountText').textContent = `${this.comboCount} HITS!`;
      } else {
        comboBox.classList.add('hidden');
      }
    }

    updateGrudgeBarDOM(grudgeVal, superVal) {
      const gPct = Math.max(0, Math.min(100, grudgeVal));
      const gFill = document.getElementById('grudgeFill');
      gFill.style.width = `${gPct}%`;
      const statusBadge = document.getElementById('p1StatusBadge');
      const gStateText = document.getElementById('grudgeStateText');
      document.getElementById('grudgePctText').textContent = `${Math.ceil(gPct)}%`;

      const superFill = document.getElementById('superFill');
      if (superFill) {
        superFill.style.width = `${Math.min(100, superVal)}%`;
        superFill.style.backgroundColor = superVal >= 100 ? '#ffe135' : '#38bdf8';
      }

      if (superVal >= 100) {
        const ultraKey = this.mode === 'sf2p' || this.mode === 'booth' ? 'T' : 'U';
        gFill.style.backgroundColor = '#ef4444';
        statusBadge.style.backgroundColor = '#f59e0b';
        statusBadge.textContent = `ULTRA READY [${ultraKey}]!`;
        gStateText.textContent = `⚡ SUPER 100% — PRESS [${ultraKey}]!!`;
      } else if (gPct >= 70) {
        gFill.style.backgroundColor = '#ef4444'; statusBadge.style.backgroundColor = '#ef4444';
        statusBadge.textContent = t('fuming'); gStateText.textContent = t('grudgeHigh');
      } else if (gPct >= 35) {
        gFill.style.backgroundColor = '#f59e0b'; statusBadge.style.backgroundColor = '#f59e0b';
        statusBadge.textContent = t('annoyed'); gStateText.textContent = t('grudgeMid');
      } else if (gPct > 0) {
        gFill.style.backgroundColor = '#38bdf8'; statusBadge.style.backgroundColor = '#38bdf8';
        statusBadge.textContent = t('cooling'); gStateText.textContent = t('grudgeLow');
      } else {
        gFill.style.backgroundColor = '#64748b'; statusBadge.style.backgroundColor = '#64748b';
        statusBadge.textContent = t('calm'); gStateText.textContent = t('grudgeZero');
      }
    }

    loop(ts) {
      const dt = Math.max(0, Math.min(0.05, (ts - this.lastTime) / 1000));
      this.lastTime = ts;
      this.update(dt);
      const isSideMode = this.inAttractMode || this.mode === 'sf1p' || this.mode === 'sf2p' || this.mode === 'arcade' || this.mode === 'booth';
      if (isSideMode) {
        if ((this.running || this.gameOver) && this.sideEngine && this.sideEngine.active) {
          this.sideEngine.render(this.renderer.ctx, this.viewW, this.viewH);
        } else if (this.sideEngine && typeof this.sideEngine.renderMenuBackdrop === 'function') {
          this.sideEngine.renderMenuBackdrop(this.renderer.ctx, this.viewW, this.viewH);
        }
      } else {
        this.renderer.render(this);
      }
      requestAnimationFrame((nextTs) => this.loop(nextTs));
    }

    /* =======================================================================
       BOOTH KIOSK MODE: 10s PICK/BAN, ATTRACT DEMO, LEADERBOARD & GAMEPAD
       ======================================================================= */
    loadDailyBoothLeaderboard() {
      if (!SG.Booth || !this.boothState) return [];
      const day = SG.Booth.normalizeDateKey();
      const loaded = SG.Booth.readDailyLeaderboard(SEC.getSafeStorage(), day);
      this.boothState.dailyLeaderboards[day] = loaded;
      return loaded;
    }

    syncBoothResetButton() {
      const button = document.getElementById('btnResetBoothScores');
      if (button) button.textContent = t(Date.now() < this.boothResetDeadline ? 'boothConfirmReset' : 'boothResetScores');
    }

    resetTodayBoothScores() {
      if (!SG.Booth || !this.boothState) return;
      if (Date.now() >= this.boothResetDeadline) {
        this.boothResetDeadline = Date.now() + 4000;
        this.syncBoothResetButton();
        clearTimeout(this.boothResetTimer);
        this.boothResetTimer = setTimeout(() => this.syncBoothResetButton(), 4000);
        return;
      }
      this.boothResetDeadline = 0;
      clearTimeout(this.boothResetTimer);
      const day = SG.Booth.normalizeDateKey();
      if (SG.Booth.clearDailyLeaderboard(SEC.getSafeStorage(), day)) {
        this.boothState.dailyLeaderboards[day] = [];
        this.renderBoothLeaderboard();
      }
      this.syncBoothResetButton();
    }

    renderLeaderboardRows(container, entries) {
      if (!container) return;
      const frag = document.createDocumentFragment();
      entries.slice(0, 10).forEach((entry, idx) => {
        const row = document.createElement('div');
        row.className = 'booth-lb-row';

        const rank = document.createElement('span');
        rank.className = 'booth-lb-rank';
        rank.textContent = `#${idx + 1}`;

        const name = document.createElement('span');
        name.className = 'booth-lb-name';
        name.textContent = entry.initials;

        const streak = document.createElement('span');
        streak.className = 'booth-lb-streak';
        streak.textContent = `x${entry.streak}`;

        const score = document.createElement('span');
        score.textContent = `${Number(entry.score || 0).toLocaleString()}`;

        const ko = document.createElement('span');
        ko.className = 'booth-lb-ko';
        ko.textContent = `${entry.fastestKoSec}s`;

        row.append(rank, name, streak, score, ko);
        frag.appendChild(row);
      });
      container.replaceChildren(frag);
    }

    renderBoothLeaderboard() {
      const panel = document.getElementById('boothLeaderboardPanel');
      const rows = document.getElementById('boothLeaderboardRows');
      if (!panel || !rows || !SG.Booth || !this.boothState) return;
      const day = SG.Booth.normalizeDateKey();
      const entries = this.boothState.dailyLeaderboards[day] || [];
      if (entries.length === 0) {
        panel.classList.add('hidden');
        return;
      }
      panel.classList.remove('hidden');
      this.renderLeaderboardRows(rows, entries);
    }

    openBoothDraft() {
      this.running = false;
      this.activeDraft = null;
      this.draftCursor = { 1: 0, 2: 0 };
      this.draftSession = SG.Booth.createDraftSession({
        durationSec: SG.Booth.DRAFT_DEFAULT_DURATION_SEC,
        mode: 'sf2p',
        seed: this.boothSeed || `${Date.now()}-${(this.boothState && this.boothState.matchesPlayed) || 0}`
      });
      const hud = document.getElementById('hud');
      if (hud) hud.classList.add('hidden');
      const modal = document.getElementById('draftModal');
      if (modal) modal.classList.remove('hidden');
      this.renderDraftModal();
    }

    renderDraftModal() {
      if (!this.draftSession || !SG.Booth) return;
      const timerEl = document.getElementById('draftTimer');
      if (timerEl) timerEl.textContent = `${this.draftSession.remainingSec.toFixed(1)}s`;
      const p1Pool = document.getElementById('draftP1Pool');
      const p2Pool = document.getElementById('draftP2Pool');
      const status = document.getElementById('draftStatus');

      const buildPool = (container, actor, keyLabels) => {
        if (!container) return;
        const frag = document.createDocumentFragment();
        SG.Booth.BAN_POOL.forEach((item, idx) => {
          const btn = document.createElement('button');
          const secret = this.draftSession.secret;
          const pickedByThis = !secret && this.draftSession.bansByActor[actor] === item.id;
          const otherActor = actor === 1 ? 2 : 1;
          const pickedByOther = !secret && this.draftSession.bansByActor[otherActor] === item.id;
          btn.className = `draft-btn font-pixel${pickedByThis ? (actor === 1 ? ' draft-picked-p1' : ' draft-picked-p2') : ''}${this.draftPadSeen[actor] && this.draftCursor[actor] === idx ? ' draft-cursor' : ''}`;
          btn.disabled = this.draftSession.locked || pickedByOther;

          const nameSpan = document.createElement('span');
          nameSpan.className = 'draft-name';
          nameSpan.textContent = SG.currentLang === 'tr' ? item.labelTr : item.labelEn;
          btn.title = SG.currentLang === 'tr' ? item.hintTr : item.hintEn;

          const keySpan = document.createElement('span');
          keySpan.className = 'keycap';
          keySpan.textContent = keyLabels[idx];

          btn.append(nameSpan, keySpan);
          btn.addEventListener('click', () => {
            if (!this.draftSession || this.draftSession.locked) return;
            SG.Booth.applyBan(this.draftSession, actor, item.id);
            if (this.draftSession.locked) {
              this.launchBoothMatch();
            } else if (this.isTouchDevice()) {
              // On a phone there is one player, so one tap is the whole draft
              this.lockBoothDraft();
            } else {
              this.renderDraftModal();
            }
          });
          frag.appendChild(btn);
        });
        container.replaceChildren(frag);
      };

      buildPool(p1Pool, 1, ['1', '2', '3', '4', '5']);
      buildPool(p2Pool, 2, ['6', '7', '8', '9', '0']);
      document.querySelectorAll('#draftModal .draft-col-head').forEach((head, i) => {
        const ready = this.draftSession.secret && this.draftSession.bansByActor[i + 1];
        head.textContent = ready ? `P${i + 1} ${t('draftReady')}` : `P${i + 1}`;
      });

      // The picked row is already highlighted, so this line only helps gamepad players
      if (status) {
        const onPad = this.draftPadSeen[1] || this.draftPadSeen[2];
        status.textContent = onPad ? t('padDraftHint') : '';
        status.classList.toggle('hidden', !onPad);
      }
    }

    handleDraftKey(code) {
      if (!this.draftSession || this.draftSession.locked || !SG.Booth) return false;
      const p1Keys = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
      const p2Keys = ['Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
      const i1 = p1Keys.indexOf(code);
      if (i1 !== -1) {
        SG.Booth.applyBan(this.draftSession, 1, SG.Booth.BAN_POOL[i1].id);
        if (this.draftSession.locked) this.launchBoothMatch();
        else this.renderDraftModal();
        return true;
      }
      const i2 = p2Keys.indexOf(code);
      if (i2 !== -1) {
        SG.Booth.applyBan(this.draftSession, 2, SG.Booth.BAN_POOL[i2].id);
        if (this.draftSession.locked) this.launchBoothMatch();
        else this.renderDraftModal();
        return true;
      }
      if (code === 'Enter' || code === 'Space') {
        this.lockBoothDraft();
        return true;
      }
      return false;
    }

    lockBoothDraft() {
      if (!this.draftSession || !SG.Booth) return;
      SG.Booth.resolveDraft(this.draftSession);
      this.launchBoothMatch();
    }

    ensureDistinctTitlePair() {
      const p1 = SG.PLAYABLE_ROSTER[this.selectedFighterIdx];
      if (!p1 || !SG.Booth) return;
      if (this.titleFighter2Id === p1.id) {
        this.titleFighter2Id = SG.Booth.stepPlayableFighter(SG.PLAYABLE_ROSTER, this.titleFighter2Id, 1, p1.id);
      }
    }

    selectTitleFighter(player, direction) {
      if (!SG.Booth || (player !== 1 && player !== 2)) return false;
      if (this.boothState && this.boothState.kingPlayer === player) return false;
      const roster = SG.PLAYABLE_ROSTER;
      const currentPair = this.getBoothPair();
      const currentId = currentPair[player - 1] ? currentPair[player - 1].id : null;
      const opponentId = currentPair[2 - player] ? currentPair[2 - player].id : null;
      const nextId = SG.Booth.stepPlayableFighter(roster, currentId, direction, opponentId);
      if (!nextId) return false;

      if (player === 1) {
        const nextIndex = roster.findIndex((fighter) => fighter.id === nextId);
        if (nextIndex < 0) return false;
        this.selectedFighterIdx = nextIndex;
        this.renderFighterPicker();
        this.persistSettings();
      } else {
        this.titleFighter2Id = nextId;
      }
      this.updateHeroFighterLabels();
      return true;
    }

    // The two fighters on the title screen and in the booth match
    getBoothPair() {
      const roster = SG.PLAYABLE_ROSTER;
      const selectedFighter = roster[this.selectedFighterIdx];
      return SG.Booth.resolveBoothPair(
        roster,
        selectedFighter ? selectedFighter.id : null,
        this.boothState,
        this.titleFighter2Id
      );
    }

    launchBoothMatch() {
      const resolved = this.draftSession ? this.draftSession.resolved : null;
      this.boothMatchSeed = this.draftSession ? this.draftSession.seed : (this.boothSeed || 'booth');
      this.boothScoreSaved = false;
      this.lastBanMetaSummary = null;
      this.lastTelemetrySummary = null;
      this.draftSession = null;
      this.activeDraft = resolved;
      const draftModal = document.getElementById('draftModal');
      if (draftModal) draftModal.classList.add('hidden');
      const hud = document.getElementById('hud');
      if (hud) hud.classList.remove('hidden');

      this.running = true;
      const [p1Tpl, p2Tpl] = this.getBoothPair();
      this.matchTelemetry = SG.Booth.createMatchTelemetry({
        mode: 'booth',
        p1Fighter: p1Tpl.id,
        p2Fighter: p2Tpl.id,
        bans: resolved ? resolved.allBanned : []
      });

      const rotation = [1, 0, 2];
      const baseIdx = Math.max(0, rotation.indexOf(this.selectedArenaFloor));
      // The rooftop party keeps its place all evening; the other arenas take turns.
      const boothFloor = this.boothMatchCount === 0 || this.selectedArenaFloor === 2
        ? this.selectedArenaFloor
        : rotation[(baseIdx + this.boothMatchCount) % rotation.length];
      this.boothMatchCount += 1;
      if (boothFloor === 2) {
        this.grudgeReasonIdx = SG.ROOFTOP_REASON_IDX;
        this.grudgeReason = t('reasons')[SG.ROOFTOP_REASON_IDX];
      }

      this.sideEngine.start(true, p1Tpl, p2Tpl, {
        mode: 'booth',
        stageFloor: boothFloor,
        seed: this.boothMatchSeed,
        draft: resolved,
        matchTimeLimit: SG.Booth.BOOTH_ROUND_SEC,
        roundsToWin: SG.Booth.BOOTH_ROUNDS_TO_WIN,
        attractMode: false,
        telemetry: this.matchTelemetry
      });
      this.syncTouchControls();
      const checklist = document.getElementById('rivalChecklist');
      if (checklist) checklist.classList.add('hidden');
      const fmtBan = SG.Booth && typeof SG.Booth.formatBanTag === 'function'
        ? SG.Booth.formatBanTag
        : (x) => String(x || '-').toUpperCase();
      const b1 = resolved ? fmtBan(resolved.bannedForPlayer[1]) : '-';
      const b2 = resolved ? fmtBan(resolved.bannedForPlayer[2]) : '-';
      this.showBanner(
        t('boothMatchBanner'),
        `P1 NO ${b1} · P2 NO ${b2}`,
        2.2
      );
      this.sfx.challenger();
    }

    syncBoothEndSection(outcome) {
      const sec = document.getElementById('boothEndSection');
      if (!sec) return;
      if (this.mode !== 'booth' || !SG.Booth || !this.boothState) {
        const statDist = document.getElementById('statDist');
        if (statDist && statDist.parentElement) statDist.parentElement.classList.remove('hidden');
        sec.classList.add('hidden');
        return;
      }
      sec.classList.remove('hidden');
      const kingBadge = document.getElementById('boothKingBadge');
      const winnerNum = outcome === 'p1_win' ? 1 : (outcome === 'p2_win' ? 2 : 0);
      const nextStreak = winnerNum > 0
        ? (this.boothScoreSaved
          ? (this.boothState.kingPlayer === winnerNum ? this.boothState.kingStreak : 1)
          : (this.boothState.kingPlayer === winnerNum ? this.boothState.kingStreak + 1 : 1))
        : this.boothState.kingStreak;
      if (kingBadge) {
        kingBadge.textContent = winnerNum > 0
          ? `${t('boothKingLabel')}: P${winnerNum} • STREAK x${nextStreak}`
          : `${t('boothKingLabel')}: ${this.boothState.kingPlayer ? `P${this.boothState.kingPlayer} x${this.boothState.kingStreak}` : '-'}`;
      }
      const saveRow = sec.querySelector('.booth-save-row');
      if (saveRow) saveRow.classList.toggle('hidden', winnerNum === 0 || this.boothScoreSaved);
      const input = document.getElementById('boothInitialsInput');
      if (input && winnerNum > 0 && !this.boothScoreSaved) {
        const winnerFighter = winnerNum === 1 ? this.sideEngine.p1 : this.sideEngine.p2;
        input.value = this.boothState.kingInitials && this.boothState.kingPlayer === winnerNum
          ? this.boothState.kingInitials
          : SG.Booth.sanitizeInitials(winnerFighter ? winnerFighter.short : '', `P${winnerNum}`);
      }
      this.initialsPos = 0;
      const padHint = document.getElementById('padEndHint');
      if (padHint) {
        padHint.textContent = t('padEndHint');
        padHint.classList.toggle('hidden', this.prevGamepadButtons.size === 0);
      }
      const day = SG.Booth.normalizeDateKey();
      this.renderLeaderboardRows(
        document.getElementById('boothEndLeaderboard'),
        this.boothState.dailyLeaderboards[day] || []
      );
      const telEl = document.getElementById('boothTelemetryLine');
      if (telEl && this.lastTelemetrySummary) {
        const s = this.lastTelemetrySummary;
        telEl.textContent = SG.currentLang === 'tr'
          ? `${s.durationSec}sn • ${s.hits} İsabet • ${s.parries} Parry • ${s.specials} Özel • ${s.bannedAttempts} Yasaklı Deneme`
          : `${s.durationSec}s • ${s.hits} Hits • ${s.parries} Parries • ${s.specials} Specials • ${s.bannedAttempts} Banned Tries`;
      }
      const statDist = document.getElementById('statDist');
      if (statDist && statDist.parentElement) statDist.parentElement.classList.add('hidden');
      this.endStreak = nextStreak;
      this.renderBoothVictoryPreview(outcome, nextStreak);
    }

    renderBoothVictoryPreview(outcome, streak = this.endStreak) {
      if (this.mode !== 'booth' || !SG.Booth || !this.sideEngine) return null;
      const canvas = document.getElementById('boothVictoryCanvas');
      if (!canvas) return null;
      const winnerNum = outcome === 'p1_win' ? 1 : (outcome === 'p2_win' ? 2 : 0);
      const winnerFighter = winnerNum === 1 ? this.sideEngine.p1 : this.sideEngine.p2;
      const fallbackInitials = winnerNum > 0 && winnerFighter ? winnerFighter.short : 'DRW';
      const initialsInput = document.getElementById('boothInitialsInput');
      const initials = winnerNum > 0
        ? SG.Booth.sanitizeInitials(initialsInput ? initialsInput.value : '', fallbackInitials)
        : 'DRW';
      const bans = this.activeDraft && Array.isArray(this.activeDraft.allBanned)
        ? this.activeDraft.allBanned.slice(0, 2)
        : [];
      const storage = SEC.getSafeStorage();
      const meta = SG.Booth.readBanMeta(storage);
      const cardBans = bans.map((id) => ({
        id,
        // A percentage from a handful of matches says nothing, so it stays off the card
        metaPercent: meta[id] && meta[id].matches >= SG.Booth.BAN_META_MIN_MATCHES ? SG.Booth.getBanMetaPercent(meta, id) : null,
        matches: (meta[id] && Number.isFinite(meta[id].matches)) ? meta[id].matches : 0
      }));
      const durationSec = this.lastTelemetrySummary ? this.lastTelemetrySummary.durationSec : 0;
      const reason = this.lastTelemetrySummary ? this.lastTelemetrySummary.reason : 'ko';
      const summary = SG.Booth.createBoothVictorySummary({
        winnerPlayerNum: winnerNum,
        durationSec,
        reason,
        bans
      });
      const pageUrl = typeof window !== 'undefined' && window.location && typeof window.location.href === 'string'
        ? window.location.href.split(/[?#]/, 1)[0]
        : '';
      const replayUrl = SG.Booth.createBoothReplayUrl(this.boothMatchSeed || 'booth', pageUrl);
      return SG.Booth.renderBoothVictoryCard(canvas, {
        winnerInitials: initials,
        streak,
        score: this.score,
        bans: cardBans,
        summary,
        grudgeLine: this.grudgeReason || '',
        eventName: this.boothSettings.eventName,
        approved: winnerNum > 0,
        replayUrl
      });
    }

    downloadBoothVictoryCard() {
      if (this.mode !== 'booth') return false;
      const canvas = document.getElementById('boothVictoryCanvas');
      if (!canvas || typeof canvas.toDataURL !== 'function') return false;
      try {
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/png');
        const input = document.getElementById('boothInitialsInput');
        link.download = `street-grudge-${SG.Booth.sanitizeInitials(input ? input.value : '', 'DRW')}-victory.png`;
        link.click();
        return true;
      } catch (_) {
        return false;
      }
    }

    saveBoothScore() {
      if (this.boothScoreSaved || !SG.Booth || !this.boothState) return;
      const winnerNum = this.lastOutcome === 'p1_win' ? 1 : (this.lastOutcome === 'p2_win' ? 2 : 0);
      if (winnerNum === 0) return;
      const input = document.getElementById('boothInitialsInput');
      const initials = SG.Booth.sanitizeInitials(input ? input.value : '', `P${winnerNum}`);
      const day = SG.Booth.normalizeDateKey();
      const koSec = this.lastTelemetrySummary ? this.lastTelemetrySummary.durationSec : SG.Booth.BOOTH_MATCH_DURATION_SEC;
      const winnerFighter = winnerNum === 1 ? this.sideEngine.p1 : this.sideEngine.p2;
      const res = SG.Booth.recordBoothMatch(this.boothState, {
        winnerPlayerNum: winnerNum,
        winnerFighterId: winnerFighter ? winnerFighter.id : null,
        winnerInitials: initials,
        score: this.score,
        koSec,
        dateKey: day
      });
      SG.Booth.writeDailyLeaderboard(SEC.getSafeStorage(), day, res.leaderboard);
      this.boothScoreSaved = true;
      this.syncBoothEndSection(this.lastOutcome);
      this.renderBoothLeaderboard();
    }

    startAttractDemo() {
      if (this.running || this.draftSession || !SG.PLAYABLE_ROSTER || SG.PLAYABLE_ROSTER.length < 2) return;
      this.inAttractMode = true;
      this.running = true;
      document.getElementById('startModal').classList.add('hidden');
      document.getElementById('endModal').classList.add('hidden');
      document.getElementById('hud').classList.add('hidden');
      const banner = document.getElementById('attractBanner');
      if (banner) banner.classList.remove('hidden');
      this.launchAttractPair();
      this.syncTouchControls();
    }

    launchAttractPair() {
      const i1 = Math.floor(Math.random() * SG.PLAYABLE_ROSTER.length);
      const i2 = (i1 + 1 + Math.floor(Math.random() * (SG.PLAYABLE_ROSTER.length - 1))) % SG.PLAYABLE_ROSTER.length;
      this.sideEngine.start(false, SG.PLAYABLE_ROSTER[i1], SG.PLAYABLE_ROSTER[i2], {
        stageFloor: this.selectedArenaFloor,
        matchTimeLimit: 25,
        attractMode: true
      });
    }

    restartAttractDemo() {
      // One demo match, then back to the title so the leaders and the call to play come round again
      if (this.inAttractMode) this.exitAttractDemo();
    }

    // The demo says "press any button to play", so one press has to be enough
    leaveAttractForPlay() {
      this.exitAttractDemo();
      if (this.isHeroShowing()) this.startNewDay();
    }

    resetBoothTitlePair(resetChampion = false) {
      const zeynepIndex = SG.PLAYABLE_ROSTER.findIndex((fighter) => fighter.id === 'zeynep');
      this.selectedFighterIdx = zeynepIndex >= 0 ? zeynepIndex : 0;
      this.titleFighter2Id = 'selin';
      if (resetChampion && this.boothState) {
        this.boothState.kingPlayer = null;
        this.boothState.kingFighterId = null;
        this.boothState.kingInitials = null;
        this.boothState.kingStreak = 0;
      }
      this.renderFighterPicker();
      this.updateHeroFighterLabels();
    }

    exitAttractDemo() {
      this.inAttractMode = false;
      this.running = false;
      this.idleSec = 0;
      this.heroShownAt = 0;
      this.sideEngine.active = false;
      this.sideEngine.attractMode = false;
      this.resetBoothTitlePair(true);
      this.toggleExtraModes(false);
      const banner = document.getElementById('attractBanner');
      if (banner) banner.classList.add('hidden');
      document.getElementById('hud').classList.add('hidden');
      document.getElementById('startModal').classList.remove('hidden');
      this.renderBoothLeaderboard();
      this.syncTouchControls();
    }

    handleDraftPad(actor, stepY, confirm, start, twoPads) {
      const pool = SG.Booth.BAN_POOL;
      const other = actor === 1 ? 2 : 1;
      const firstSight = !this.draftPadSeen[actor];
      this.draftPadSeen[actor] = true;
      if (stepY) {
        // Skip the move the other player already took
        let next = this.draftCursor[actor];
        do next = (next + stepY + pool.length) % pool.length;
        while (!this.draftSession.secret && pool[next].id === this.draftSession.bansByActor[other]);
        this.draftCursor[actor] = next;
      }
      const alreadyPicked = this.draftSession.bansByActor[actor] === pool[this.draftCursor[actor]].id;
      if (start || (confirm && alreadyPicked && !twoPads)) {
        this.lockBoothDraft();
        return;
      }
      if (confirm) SG.Booth.applyBan(this.draftSession, actor, pool[this.draftCursor[actor]].id);
      if (this.draftSession.locked) this.launchBoothMatch();
      else if (firstSight || stepY || confirm) this.renderDraftModal();
    }

    handleEndPad(stepX, stepY, confirm, back) {
      if (back) {
        document.getElementById('btnBackTitle').click();
        return;
      }
      const input = document.getElementById('boothInitialsInput');
      const canType = this.mode === 'booth' && input && !this.boothScoreSaved && this.lastOutcome !== 'draw';
      if (canType && (stepX || stepY)) {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        const chars = SG.Booth.sanitizeInitials(input.value, 'AAA').padEnd(3, 'A').split('');
        this.initialsPos = ((this.initialsPos || 0) + stepX + 3) % 3;
        const at = letters.indexOf(chars[this.initialsPos]);
        chars[this.initialsPos] = letters[(at + stepY + letters.length) % letters.length];
        input.value = chars.join('');
        input.focus();
        if (typeof input.setSelectionRange === 'function') input.setSelectionRange(this.initialsPos, this.initialsPos + 1);
        this.renderBoothVictoryPreview(this.lastOutcome);
      }
      if (confirm) {
        if (this.mode === 'booth') this.saveBoothScore();
        document.getElementById('btnPlayAgain').click();
      }
    }

    pollGamepads() {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      let pads = [];
      try {
        pads = navigator.getGamepads() || [];
      } catch (_) {
        return;
      }
      // Only release what this pad pressed, so a plugged-in pad never blocks the keyboard
      const hold = (code, on) => {
        if (on) {
          this.keys[code] = true;
          this.gamepadHeld.add(code);
        } else if (this.gamepadHeld.delete(code)) {
          this.keys[code] = false;
        }
      };
      const mapPad = (pad, idx) => {
        if (!pad || !pad.buttons) return;
        const prev = this.prevGamepadButtons.get(idx) || [];
        const pressedNow = (b) => Boolean(pad.buttons[b] && pad.buttons[b].pressed);
        const edge = (b) => pressedNow(b) && !prev[b];
        const ax = (pad.axes && typeof pad.axes[0] === 'number') ? pad.axes[0] : 0;
        const ay = (pad.axes && typeof pad.axes[1] === 'number') ? pad.axes[1] : 0;
        const stick = { x: Math.abs(ax) > 0.55 ? Math.sign(ax) : 0, y: Math.abs(ay) > 0.55 ? Math.sign(ay) : 0 };
        const lastStick = this.prevGamepadStick.get(idx) || { x: 0, y: 0 };
        const stepX = edge(15) || (stick.x > 0 && lastStick.x <= 0) ? 1 : (edge(14) || (stick.x < 0 && lastStick.x >= 0) ? -1 : 0);
        const stepY = edge(13) || (stick.y > 0 && lastStick.y <= 0) ? 1 : (edge(12) || (stick.y < 0 && lastStick.y >= 0) ? -1 : 0);
        const anyEdge = pad.buttons.some((btn, b) => edge(b));
        // Store first: the actions below can change screens, and one press must count once.
        this.prevGamepadButtons.set(idx, pad.buttons.map((btn) => Boolean(btn && btn.pressed)));
        this.prevGamepadStick.set(idx, stick);
        if (anyEdge || stepX || stepY) this.idleSec = 0;

        if (this.inAttractMode) {
          if (anyEdge) this.leaveAttractForPlay();
          return;
        }
        if (this.draftSession && !this.draftSession.locked) {
          this.handleDraftPad(idx === 0 ? 1 : 2, stepY, edge(0), edge(9), Boolean(pads[0] && pads[1]));
          return;
        }
        if (this.gameOver) {
          if (this.endInputLock <= 0) this.handleEndPad(stepX, stepY, edge(0), edge(1));
          return;
        }
        if (!this.running) {
          if (this.isHeroShowing()) {
            if (this.mode === 'booth' && stepX && (idx === 0 || idx === 1)) {
              this.selectTitleFighter(idx === 0 ? 1 : 2, stepX);
            } else if (anyEdge) this.startNewDay();
          } else if (edge(0) || edge(9)) {
            this.startNewDay();
          } else if (edge(1) && this.mode === 'booth') {
            this.toggleExtraModes(false);
          }
          return;
        }
        if (edge(9) || (this.paused && edge(0))) {
          this.togglePause();
          return;
        }
        if (this.paused) {
          if (edge(1)) document.getElementById('btnBackTitle').click();
          return;
        }

        const is2P = this.mode === 'sf2p' || this.mode === 'booth';
        if (idx === 0) {
          hold('KeyA', ax < -0.35 || pressedNow(14));
          hold('KeyD', ax > 0.35 || pressedNow(15));
          hold('KeyS', ay > 0.45 || pressedNow(13));
          hold(is2P ? 'KeyH' : 'KeyL', pressedNow(4));
          if (edge(12) || edge(3)) this.dispatchGameAction('KeyW');
          if (edge(0)) this.dispatchGameAction(is2P ? 'KeyF' : 'KeyJ');
          if (edge(1)) this.dispatchGameAction(is2P ? 'KeyG' : 'KeyK');
          if (edge(2)) this.dispatchGameAction(is2P ? 'KeyT' : 'KeyU');
          if (edge(5)) this.dispatchGameAction('Space');
        } else if (idx === 1 && is2P) {
          hold('ArrowLeft', ax < -0.35 || pressedNow(14));
          hold('ArrowRight', ax > 0.35 || pressedNow(15));
          hold('ArrowDown', ay > 0.45 || pressedNow(13));
          hold('KeyL', pressedNow(4));
          if (edge(12) || edge(3)) this.dispatchGameAction('ArrowUp');
          if (edge(0)) this.dispatchGameAction('KeyJ');
          if (edge(1)) this.dispatchGameAction('KeyK');
          if (edge(2)) this.dispatchGameAction('KeyU');
          if (edge(5)) this.dispatchGameAction('ShiftRight');
        }
      };
      if (pads[0]) mapPad(pads[0], 0);
      if (pads[1]) mapPad(pads[1], 1);
    }
  }

  SG.StreetGrudgeGame = StreetGrudgeGame;

  window.addEventListener('DOMContentLoaded', () => {
    window.streetGrudgeGame = new StreetGrudgeGame();
  });
})(window.StreetGrudge);
