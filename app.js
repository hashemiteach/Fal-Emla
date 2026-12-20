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
  let completingReveal = false;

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
      $("studentName").focus();
      return;
    }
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
    $("loginForm").addEventListener("submit",event => {
      event.preventDefault();
      startGame($("studentName").value);
    });
    $("studentName").addEventListener("input",() => $("loginError").textContent = "");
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