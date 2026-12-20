(() => {
  "use strict";

  // Original supplied word forms are preserved exactly. The repeated "مهربان" is kept once.
  const WORDS = [
    "گندم","قشنگی","کشاورز","کوشایی","دوست","خوش مزه‌ای","پخته","نانوا","سحر خیز","کوچه",
    "خیابان","پاکیزه","تمیز","رفتگر","زحمت کش","مهربان","راحت","زیبا","ساخته","بنّا",
    "باغ","درخت","کاشته","باغبان","پرتلاش","منظّمی","مرتّبی","نظم","ترتیب","مأمور",
    "راهنمایی","رانندگی","کلاس","بانشاط","سخت کوش","شاداب","معلّم","پرورش","دانایی","قشنگ","آفریده"
  ];
  const GAME_SIZE = 20;
  const SESSION_KEY = "fal-hafez-active-session-v3";
  const $ = id => document.getElementById(id);
  let game = null;
  let timer = null;
  let tickTimer = null;
  let tickPhase = false;
  let completingReveal = false;


  // Sound layer: short synthesized reactions + the user's looping Music.mp3.
  const Sound = (() => {
    let audioContext = null;
    let musicStarted = false;
    const music = () => $("backgroundMusic");
    function unlock() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !audioContext) audioContext = new AudioCtx();
      if (audioContext && audioContext.state === "suspended") audioContext.resume().catch(() => {});
      const track = music();
      if (track && !musicStarted) {
        track.volume = 0.32;
        const attempt = track.play();
        if (attempt && typeof attempt.then === "function") {
          attempt.then(() => { musicStarted = true; }).catch(() => {});
        }
      }
    }
    function tone(freq, endFreq, duration, type, volume, delay=0) {
      if (!audioContext) return;
      const start = audioContext.currentTime + delay;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type || "sine";
      oscillator.frequency.setValueAtTime(freq, start);
      if (endFreq) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.min((volume || 0.045) * 16, 1.0), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(start); oscillator.stop(start + duration + 0.025);
    }
    function clap(delay=0, strength=1) {
      if (!audioContext) return;
      const duration = 0.12 + Math.random() * 0.055;
      const start = audioContext.currentTime + delay;
      const length = Math.ceil(audioContext.sampleRate * duration);
      const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const fade = Math.pow(1 - i / length, 2.8);
        data[i] = (Math.random() * 2 - 1) * fade;
      }
      const source = audioContext.createBufferSource();
      const high = audioContext.createBiquadFilter();
      const low = audioContext.createBiquadFilter();
      const gain = audioContext.createGain();
      source.buffer = buffer;
      high.type = "highpass";
      high.frequency.value = 650;
      low.type = "lowpass";
      low.frequency.value = 4200;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(Math.min(0.42 * strength, 0.8), start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(high);
      high.connect(low);
      low.connect(gain);
      gain.connect(audioContext.destination);
      source.start(start);
      source.stop(start + duration + 0.01);
    }
    function applause() {
      // A short, lively burst of layered handclaps when the certificate appears.
      for (let i = 0; i < 30; i++) {
        const delay = i * 0.105 + Math.random() * 0.055;
        clap(delay, 0.8 + Math.random() * 0.35);
      }
    }
    const sounds = {
      tap: () => { tone(720,520,.075,"sine",.025); },
      focus: () => { tone(440,560,.09,"sine",.018); },
      typing: () => { tone(620,760,.035,"triangle",.012); },
      start: () => { tone(523,659,.16,"sine",.045); tone(659,784,.2,"sine",.045,.13); tone(784,1046,.28,"sine",.05,.29); },
      card: () => { tone(660,880,.12,"triangle",.04); tone(990,740,.1,"sine",.025,.08); },
      reveal: () => {
        tone(330,494,.13,"sine",.055);
        tone(494,740,.2,"sine",.06,.1);
        tone(740,988,.22,"triangle",.045,.2);
      },
      tick: () => {
        const f = tickPhase ? 1050 : 820;
        tickPhase = !tickPhase;
        tone(f, f * .78, .055, "triangle", .038);
      },
      finish: () => { tone(880,660,.12,"triangle",.035); tone(660,880,.15,"triangle",.035,.13); },
      certificate: () => { [523,659,784,1046].forEach((f,i)=>tone(f,f*1.12,.34,"sine",.045,i*.14)); applause(); },
      error: () => { tone(260,190,.18,"sawtooth",.025); },
      success: () => { tone(659,784,.13,"sine",.035); tone(784,988,.2,"sine",.04,.12); },
      hover: () => { tone(500,620,.045,"sine",.012); },
      close: () => { tone(520,360,.11,"sine",.025); }
    };
    return {
      unlock,
      play(name) { unlock(); if (sounds[name]) sounds[name](); },
      startMusic() { unlock(); }
    };
  })();

  function normalizeName(value) {
    return String(value || "").normalize("NFKC")
      .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[\u200c\u200d\u200e\u200f\u202a-\u202e]/g, " ")
      .replace(/\s+/g, " ").trim().toLocaleLowerCase("fa");
  }
  function saveSession() {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(game));
      return true;
    } catch (error) {
      console.error("Session save failed", error);
      return false;
    }
  }
  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved || saved.version !== 3 || !Array.isArray(saved.cards) ||
          saved.cards.length !== WORDS.length || new Set(saved.cards).size !== WORDS.length ||
          !saved.cards.every(word => WORDS.includes(word)) ||
          !Array.isArray(saved.selected) || saved.selected.length > GAME_SIZE ||
          new Set(saved.selected).size !== saved.selected.length ||
          !saved.selected.every(word => saved.cards.includes(word))) return null;
      if (!["playing","certificate"].includes(saved.stage)) return null;
      if (saved.stage === "certificate" && saved.selected.length !== GAME_SIZE) return null;
      return saved;
    } catch (_) { return null; }
  }
  function shuffle(list) {
    const result = list.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function fa(n) {
    return String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  }
  function durationSeconds(word) {
    const letters = [...word.replace(/[\s\u200c\u200d]/g, "")].length;
    return Math.max(3, Math.min(5, letters));
  }
  function showScreen(id) {
    ["loginScreen","playScreen","certificateScreen"].forEach(screen => {
      $(screen).classList.toggle("active", screen === id);
    });
    window.scrollTo({top:0,behavior:"auto"});
  }
  function startGame(name) {
    const cleanName = name.normalize("NFKC").replace(/\s+/g," ").trim();
    if (!normalizeName(cleanName)) {
      $("loginError").textContent = "نام و نام خانوادگی را وارد کن.";
      Sound.play("error");
      $("studentName").focus();
      return;
    }
    Sound.play("start");
    const existing = readSession();
    if (existing && existing.normalizedName === normalizeName(cleanName)) {
      game = existing;
      resumeGame();
      return;
    }
    game = {
      version:3,
      name:cleanName,
      normalizedName:normalizeName(cleanName),
      cards:shuffle(WORDS),
      selected:[],
      stage:"playing",
      activeWord:null,
      revealUntil:null
    };
    saveSession();
    showScreen("playScreen");
    renderCards();
  }
  function renderCards() {
    if (!game) return;
    const progress = (game.selected.length / GAME_SIZE) * 100;
    $("progressFill").style.width = `${progress}%`;
    $("progressCaption").textContent = `${fa(game.selected.length)} کارت از ${fa(GAME_SIZE)} کارت`;
    const progressWrap = document.querySelector(".progress-wrap");
    if (progressWrap) progressWrap.setAttribute("aria-valuenow", String(game.selected.length));
    const chosen = new Set(game.selected);
    const grid = $("cardsGrid");
    grid.innerHTML = "";
    game.cards.forEach((word,index) => {
      const burned = chosen.has(word);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "word-card" + (burned ? " burned" : "");
      button.style.setProperty("--card-index", String(index));
      button.disabled = burned || Boolean(game.activeWord) || game.stage !== "playing";
      button.setAttribute("aria-label", burned ? `کارت ${fa(index+1)}، سوخته شده` : `انتخاب کارت ${fa(index+1)}`);
      const number = document.createElement("span");
      number.className = "card-number";
      number.textContent = `کارت ${fa(index+1)}`;
      const seal = document.createElement("span");
      seal.className = "card-seal";
      seal.textContent = burned ? "✓" : "✦";
      button.append(number,seal);
      if (burned) {
        const status = document.createElement("span");
        status.className = "card-status";
        status.textContent = "سوخته شده";
        button.append(status);
      }
      if (!burned) button.addEventListener("click", () => selectCard(word));
      grid.appendChild(button);
    });
  }
  function selectCard(word) {
    if (!game || game.stage !== "playing" || game.activeWord || game.selected.includes(word) || game.selected.length >= GAME_SIZE) return;
    Sound.play("card");
    game.selected.push(word);
    game.activeWord = word;
    game.revealUntil = Date.now() + durationSeconds(word) * 1000;
    saveSession();
    renderCards();
    showWord(word);
  }
  function showWord(word) {
    completingReveal = false;
    $("wordText").textContent = word;
    Sound.play("reveal");
    clearInterval(tickTimer);
    tickPhase = false;
    tickTimer = setInterval(() => Sound.play("tick"), 520);
    $("wordOverlay").classList.add("show");
    $("wordOverlay").setAttribute("aria-hidden","false");
    clearInterval(timer);
    const total = durationSeconds(word) * 1000;
    const update = () => {
      if (!game || completingReveal) return;
      const remaining = Math.max(0, game.revealUntil - Date.now());
      $("wordProgressFill").style.width = `${Math.max(0, Math.min(100, remaining / total * 100))}%`;
      if (remaining <= 0) finishWord();
    };
    update();
    timer = setInterval(update,80);
  }
  function finishWord() {
    if (!game || completingReveal) return;
    completingReveal = true;
    clearInterval(timer);
    timer = null;
    clearInterval(tickTimer);
    tickTimer = null;
    Sound.play("finish");
    $("wordOverlay").classList.remove("show");
    $("wordOverlay").setAttribute("aria-hidden","true");
    game.activeWord = null;
    game.revealUntil = null;
    if (game.selected.length === GAME_SIZE) {
      game.stage = "certificate";
      saveSession();
      showCertificate();
    } else {
      saveSession();
      renderCards();
    }
  }
  function showCertificate() {
    if (!game) return;
    $("certificateName").textContent = game.name;
    Sound.play("certificate");
    showScreen("certificateScreen");
  }
  function resumeGame() {
    if (!game) return;
    if (game.stage === "certificate") {
      showCertificate();
      return;
    }
    showScreen("playScreen");
    renderCards();
    if (game.activeWord && game.revealUntil) {
      if (game.revealUntil > Date.now()) showWord(game.activeWord);
      else finishWord();
    }
  }
  function createSnow() {
    const layer = $("snowLayer");
    if (!layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    layer.replaceChildren();
    const mobile = window.innerWidth < 600;
    const count = mobile ? 88 : 158;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const flake = document.createElement("i");
      const size = Math.random() < .14 ? 5 + Math.random() * 4 : 1.5 + Math.random() * 3.5;
      flake.className = "snowflake" + (Math.random() < .2 ? " snowflake-glow" : "");
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.width = `${size}px`;
      flake.style.height = `${size}px`;
      flake.style.setProperty("--duration", `${7 + Math.random() * 15}s`);
      flake.style.setProperty("--delay", `${-Math.random() * 22}s`);
      flake.style.setProperty("--drift", `${-85 + Math.random() * 170}px`);
      flake.style.setProperty("--opacity", `${.28 + Math.random() * .68}`);
      flake.style.setProperty("--blur", `${Math.random() * .9}px`);
      flake.style.setProperty("--sway", `${2.5 + Math.random() * 4.5}s`);
      fragment.appendChild(flake);
    }
    layer.appendChild(fragment);
  }

  function init() {
    // Browsers block audible autoplay until the visitor interacts; unlock on the first gesture.
    ["pointerdown","keydown","touchstart"].forEach(type =>
      document.addEventListener(type, () => Sound.startMusic(), { once:true, passive:true, capture:true })
    );
    document.addEventListener("click", event => {
      if (event.target.closest("button")) Sound.play("tap");
    });
    $("studentName").addEventListener("focus", () => Sound.play("focus"));
    $("studentName").addEventListener("input", () => {
      $("loginError").textContent = "";
      if ($("studentName").value.length) Sound.play("typing");
    });
    $("loginForm").addEventListener("submit",event => {
      event.preventDefault();
      startGame($("studentName").value);
    });
    createSnow();

    // sessionStorage survives accidental refreshes in this tab, but is cleared with the browser session.
    const saved = readSession();
    if (saved) {
      game = saved;
      resumeGame();
    }
    if (WORDS.length !== 41 || new Set(WORDS).size !== 41) {
      console.error("Word bank validation failed: expected 41 unique cards.");
    }
  }
  document.addEventListener("DOMContentLoaded",init);
})();