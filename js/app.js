/* HanLingo shared runtime: data, cards, progress, navigation. */
(function () {
  "use strict";

  const LEARNED_DATES_KEY = "hanlingo_learned_dates_v1";
  const LEARNED_DAYS_KEY = "hanlingo_learned_days_v1";
  const LEARNED_MIGRATION_KEY = "hanlingo_learned_dates_migrated_v1";
  const LEGACY_LEARNED_KEY = "hanlingo_learned_today_v1";
  const UNLOCK_KEY = "hanlingo_full_unlocked";
  const REGION_KEY = "hanlingo_region_v1";
  const BLOCKS_KEY = "hanlingo_review_blocks_v1";
  const REGIONS = { sg: "新加坡", us: "欧美" };
  const REGION_LABELS = { "新加坡": "Singapore", "欧美": "US / Europe" };
  const LEGACY_UNLOCK_KEY = "hanlingo_full_unlocked_v1";
  const VALID_CODES = ["HANLINGO19"];

  const SCENE_TAG_EN = {
    "点餐、购物": "Ordering & shopping",
    "要东西": "Asking for things",
    "忌口": "Dietary requests",
    "问路": "Directions",
    "请求许可": "Asking permission",
    "找款式": "Finding options",
    "问价": "Prices",
    "求助": "Asking for help",
    "寒暄": "Small talk",
    "自我介绍": "Introducing yourself",
    "社交": "Social",
    "礼貌": "Politeness",
    "交通": "Transport",
    "找司机": "Finding your driver",
    "付款": "Payment",
    "购物": "Shopping",
    "提要求": "Making requests",
    "时间": "Time",
    "学词": "Learning words",
    "线上聊天": "Texting",
    "约见面": "Meeting up",
    "约时间": "Scheduling",
    "约人": "Inviting people",
    "吃饭": "Eating",
    "点饮料": "Ordering drinks",
    "点餐": "Ordering food",
    "看病": "Health",
    "砍价": "Bargaining",
    "生活服务": "Errands & services",
    "租房": "Renting",
    "职场": "Workplace",
    "会议": "Meetings",
    "邮件": "Email",
    "职场礼貌": "Workplace courtesy",
    "应酬": "Business dinner",
    "送客": "Seeing guests off",
    "送别": "Farewells",
    "鼓励": "Encouragement"
  };

  function topicLabelFor(item) {
    const zh = String(item.tag || "").split(" · ").pop().trim();
    return SCENE_TAG_EN[zh] || zh;
  }

  function sceneTagEn(tag) {
    const zh = String(tag || "").trim();
    return SCENE_TAG_EN[zh] || zh;
  }

  function wordPinyin(text) {
    for (const pattern of HL.patterns) {
      const hit = (pattern.replaceWords || []).find((word) => word.zh === text);
      if (hit && hit.py) return hit.py;
    }
    return "";
  }

  const STAGES = [
    {
      key: "starter",
      zh: "入门档",
      en: "Starter",
      from: 1,
      to: 30,
      goalZh: "敢开口，能完成最基本的日常交流。",
      goalEn: "Speak up and handle the most basic everyday exchanges."
    },
    {
      key: "daily",
      zh: "日常档",
      en: "Everyday",
      from: 31,
      to: 70,
      goalZh: "日常聊天、线上沟通、处理生活小事。",
      goalEn: "Daily chats, messages, and small life tasks."
    },
    {
      key: "advanced",
      zh: "进阶档",
      en: "Advanced",
      from: 71,
      to: 100,
      goalZh: "职场沟通、正式场合、更复杂的表达。",
      goalEn: "Workplace talk, formal settings, and more complex ideas."
    }
  ];

  const CATEGORY_LABELS = {
    starter: { zh: "起步", en: "Starter", note: "第一次开口就能用的框架" },
    social: { zh: "社交", en: "Social", note: "寒暄、认识人、约见面" },
    requests: { zh: "请求", en: "Requests", note: "请人帮忙、提要求" },
    everyday: { zh: "日常", en: "Everyday", note: "生活琐事、时间、比较" },
    workplace: { zh: "职场", en: "Workplace", note: "会议、邮件、同事沟通" },
    spoken: { zh: "口语", en: "Spoken", note: "地道口语、语气、转折" }
  };

  const HL = {
    patterns: [],
    coursePlan: [],
    useTraditional: false,
    STAGES,
    CATEGORY_LABELS,
    topicLabelFor,
    sceneTagEn,
    wordPinyin
  };

  /* ---------- storage ---------- */
  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (error) { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (error) { /* storage unavailable */ }
  }

  function localDateKey(date) {
    const d = date || new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function getLearnedDates() {
    try {
      const dates = JSON.parse(safeGet(LEARNED_DATES_KEY) || "[]");
      return new Set(Array.isArray(dates) ? dates.filter((date) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) : []);
    } catch (error) {
      return new Set();
    }
  }

  function saveLearnedDates(dates) {
    safeSet(LEARNED_DATES_KEY, JSON.stringify([...dates].sort()));
  }

  function migrateLearnedDates() {
    if (safeGet(LEARNED_MIGRATION_KEY) === "true") return;
    const dates = getLearnedDates();
    if (safeGet(LEGACY_LEARNED_KEY) === "true") dates.add(localDateKey());
    saveLearnedDates(dates);
    safeSet(LEARNED_MIGRATION_KEY, "true");
  }

  function hasLearnedToday() {
    return getLearnedDates().has(localDateKey());
  }

  function getLearnedDays() {
    try {
      const days = JSON.parse(safeGet(LEARNED_DAYS_KEY) || "[]");
      return new Set((Array.isArray(days) ? days : []).map(Number).filter((day) => day >= 1 && day <= 100));
    } catch (error) {
      return new Set();
    }
  }

  function saveLearnedDays(days) {
    safeSet(LEARNED_DAYS_KEY, JSON.stringify([...days].sort((a, b) => a - b)));
  }

  function isDayLearned(day) {
    return getLearnedDays().has(Number(day));
  }

  function toggleLearnedDay(day) {
    const days = getLearnedDays();
    const target = Number(day);
    const dates = getLearnedDates();
    if (days.has(target)) {
      days.delete(target);
      if (HL.todayPlanEntry() && Number(HL.todayPlanEntry().day) === target) dates.delete(localDateKey());
    } else {
      days.add(target);
      dates.add(localDateKey());
    }
    saveLearnedDays(days);
    saveLearnedDates(dates);
    document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
    return days.has(target);
  }

  function getCurrentStreak(dates) {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    if (!dates.has(localDateKey(today))) today.setDate(today.getDate() - 1);
    let streak = 0;
    while (dates.has(localDateKey(today))) {
      streak += 1;
      today.setDate(today.getDate() - 1);
    }
    return streak;
  }

  /* ---------- unlock ---------- */
  function isFullUnlocked() {
    if (safeGet(UNLOCK_KEY) === "true") return true;
    if (safeGet(LEGACY_UNLOCK_KEY) === "true") {
      safeSet(UNLOCK_KEY, "true");
      return true;
    }
    return false;
  }

  function setFullUnlocked() {
    safeSet(UNLOCK_KEY, "true");
  }

  function checkRedirectUnlock() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("unlocked") === "1") {
      setFullUnlocked();
      window.history.replaceState({}, document.title, window.location.pathname);
      return true;
    }
    return false;
  }

  /* ---------- staging ---------- */
  function stageFor(pattern) {
    const byLabel = STAGES.find((stage) => stage.zh === pattern.courseStage);
    if (byLabel) return byLabel;
    const difficulty = Math.max(1, Math.min(5, Number(pattern.difficulty) || 1));
    if (difficulty <= 2) return STAGES[0];
    if (difficulty === 3) return STAGES[1];
    return STAGES[2];
  }

  function dayLabel(pattern) {
    if (pattern.courseDay) return `Day ${pattern.courseDay}`;
    const stage = stageFor(pattern);
    return `Day ${stage.from}–${stage.to}`;
  }

  function patternsInStage(stageKey) {
    return HL.patterns.filter((pattern) => stageFor(pattern).key === stageKey);
  }

  /* ---------- speech ---------- */
  function speakText(text, rate) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const xiaoxiao = voices.find((voice) =>
      voice.name === "zh-CN-XiaoxiaoNeural" ||
      voice.voiceURI === "zh-CN-XiaoxiaoNeural" ||
      /xiaoxiao/i.test(voice.name + " " + voice.voiceURI)
    );
    if (xiaoxiao) utter.voice = xiaoxiao;
    utter.lang = "zh-CN";
    utter.rate = rate || 0.92;
    window.speechSynthesis.speak(utter);
  }

  function escapeAttr(text) {
    return String(text).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function formatPatternSlots(text) {
    return String(text || "").replace(/\[([^\]]+)\]/g, '<span class="slot-hl">[$1]</span>');
  }

  /* ---------- card ---------- */
  function zhOf(item) {
    if (!item) return "";
    return HL.useTraditional ? (item.patternZhTw || item.patternZh || "") : (item.patternZh || "");
  }

  function exampleZh(example) {
    return HL.useTraditional ? (example.zhTw || example.zh || "") : (example.zh || "");
  }

  function buildCardHtml(item, options) {
    const opts = options || {};
    const isHero = Boolean(opts.hero);
    const patternText = zhOf(item);
    const isLearned = isHero && hasLearnedToday();

    const examplesHtml = (item.examples || []).map((example, index) => {
      const zhText = exampleZh(example);
      return `
        <div class="example-item">
          <div>
            <span class="example-number">Example ${index + 1}</span>
            <div class="example-zh zh-font">${zhText}</div>
            <div class="example-py">${example.py}</div>
            <div class="example-en">${example.en}</div>
          </div>
          <div class="audio-actions">
            <button class="speak-btn" type="button" onclick="speakText('${escapeAttr(zhText)}')">▶ Listen</button>
            <button class="speak-btn slow" type="button" onclick="speakText('${escapeAttr(zhText)}', 0.68)" title="Play slowly" aria-label="Play slowly">🐢</button>
          </div>
        </div>
      `;
    }).join("");

    const patternIndex = HL.patterns.findIndex((pattern) => pattern.id === item.id);
    const patternNumber = String(patternIndex + 1).padStart(2, "0");
    const categoryLabel = (CATEGORY_LABELS[item.category] || { en: item.category || "PATTERN" }).en.toUpperCase();
    const topicLabel = topicLabelFor(item);
    const isUnlockedCard = String(item.tag || "").indexOf("Unlocked ✓ · ") === 0;

    const difficulty = Math.max(1, Math.min(5, Number(item.difficulty) || 1));
    const difficultyStars = "★".repeat(difficulty) + "☆".repeat(5 - difficulty);
    const stage = stageFor(item);

    const usageHtml = `<div class="pattern-usage"><p><strong>Usage:</strong> ${item.usageEn || "Use the examples below to practice this pattern."}</p></div>`;

    const replacementsHtml = (item.replaceWords || []).length
      ? `<section class="daily-section"><h3>Swap-in words</h3><div class="word-chips">${item.replaceWords.map((word) => `<span class="word-chip"><strong class="zh-font">${word.zh}</strong><small>${word.py} · ${word.en}</small></span>`).join("")}</div></section>`
      : "";

    const localList = localReplacementsFor(item).items;
    const localHtml = localList.length
      ? `<section class="daily-section"><h3>Local examples</h3><div class="local-examples">${localList.map((entry) => `<p><strong>${regionLabel(entry.region)}:</strong> <span class="zh-font">${entry.phrase}</span><br><small>${entry.pinyin} · ${entry.english}</small></p>`).join("")}</div></section>`
      : "";

    const practiceHtml = item.practiceScenario
      ? `<section class="daily-section practice-box"><h3>Daily practice</h3><p>${item.practiceScenarioEn || item.practiceScenario}</p><textarea id="practice-${item.id}" rows="2" placeholder="Write your sentence here"></textarea><button class="practice-answer-btn" type="button" onclick="showPracticeAnswer('${item.id}')">Show answer</button><div class="practice-answer" id="answer-${item.id}" hidden><strong class="zh-font">${item.practiceAnswer || ""}</strong><br><span>${item.practiceAnswerPy || ""}</span><br><span>${item.practiceAnswerEn || ""}</span></div></section>`
      : "";

    const footerHtml = isHero
      ? `
        <div class="card-footer-action">
          <span class="footer-hint">Read all 3 lines out loud once.</span>
          <div class="btn-row">
            <button class="share-today-btn" type="button" onclick="shareTodayPattern('${item.id}', this)">Copy this pattern</button>
            <button id="markLearnedBtn" class="check-btn ${isLearned ? "done" : ""}" type="button" onclick="toggleLearned()">
              ${isLearned ? `✓ Learned · Day ${item.courseDay || ""}` : "Mark as learned"}
            </button>
          </div>
        </div>
      `
      : "";

    return `
      <article class="pattern-card ${isHero ? "hero-card" : ""}" id="card-${item.id}">
        <div class="card-meta">
          <div class="card-labels">
            ${isHero && opts.label ? `<span class="date-pill">${opts.label}</span>` : ""}
            <span class="card-tag">PATTERN ${patternNumber} · ${categoryLabel}</span>
            <span class="card-topic">${topicLabel}</span>
            ${isUnlockedCard ? `<span class="unlocked-status">Unlocked ✓</span>` : ""}
          </div>
          ${isHero ? "" : `<button class="pinyin-btn" type="button" onclick="toggleCardPinyin('${item.id}', this)">Example Pinyin: OFF</button>`}
        </div>
        <div class="pattern-main zh-font">${formatPatternSlots(patternText)}</div>
        <div class="pattern-difficulty"><strong>Difficulty:</strong> <span>${difficultyStars}</span> · ${stage.en} · ${dayLabel(item)}</div>
        <div class="pattern-pinyin"><strong>Pinyin:</strong> ${item.patternPy}</div>
        <div class="pattern-en"><strong>English:</strong> ${item.patternEn}</div>
        ${usageHtml}
        ${replacementsHtml}
        <div class="examples">
          <div class="examples-heading">${item.examplesHeading || "Examples"}</div>
          ${examplesHtml}
          <div class="examples-note">${item.examplesNote || "One pattern. Three useful sentences."}</div>
        </div>
        ${localHtml}
        <div class="mistake-box">
          <span class="mistake-label">Avoid this mistake:</span>${item.mistakeAlert}
          ${item.mistakeWrongPy || item.mistakeRightPy ? `<p class="mistake-py">${item.mistakeWrongPy ? `✗ ${item.mistakeWrongPy}` : ""}${item.mistakeWrongPy && item.mistakeRightPy ? " · " : ""}${item.mistakeRightPy ? `✓ ${item.mistakeRightPy}` : ""}</p>` : ""}
        </div>
        ${practiceHtml}
        ${footerHtml}
      </article>
    `;
  }

  /* ---------- daily pick ---------- */
  function dayNumber() {
    const now = new Date();
    return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  }

  function todayPattern() {
    if (!HL.patterns.length) return null;
    if (isFullUnlocked()) {
      const plan = todayPlanEntry();
      const pattern = plan ? patternForDay(plan.day) : null;
      if (pattern) return pattern;
    }
    const free = HL.patterns.filter((item) => item.isFree);
    const pool = free.length ? free : HL.patterns;
    return pool[dayNumber() % pool.length];
  }

  function todayPlanEntry() {
    if (!HL.coursePlan.length) return null;
    const index = dayNumber() % HL.coursePlan.length;
    return HL.coursePlan[index];
  }

  function todayLabel(item) {
    const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${stageFor(item).en} · ${dayLabel(item)} · ${dateStr}`;
  }

  /* ---------- day / pattern link ---------- */
  function normalizeTitle(text) {
    return String(text || "").replace(/\s+/g, "").replace(/[，,。.？?！!、/·]/g, "");
  }

  function patternByDay() {
    if (HL._patternByDay) return HL._patternByDay;
    const map = new Map();
    HL.patterns.forEach((pattern) => {
      const day = Number(pattern.courseDay);
      if (day >= 1 && day <= 100 && !map.has(day)) map.set(day, pattern);
    });
    HL.coursePlan.forEach((entry) => {
      if (map.has(entry.day)) return;
      const target = normalizeTitle(entry.title);
      const hit = HL.patterns.find((pattern) => normalizeTitle(pattern.patternZh) === target);
      if (hit) map.set(entry.day, hit);
    });
    HL._patternByDay = map;
    return map;
  }

  function patternForDay(day) {
    return patternByDay().get(Number(day)) || null;
  }

  function dayRowsHtml(days) {
    const unlocked = isFullUnlocked();
    return days.map((entry) => {
      const pattern = patternForDay(entry.day);
      const title = pattern && HL.useTraditional && pattern.patternZhTw ? pattern.patternZhTw : entry.title;
      const titlePy = pattern ? pattern.patternPy : "";
      const scene = sceneTagEn(entry.sceneTag || entry.scene || "");
      let status = `<span class="day-status">Coming soon</span>`;
      if (pattern) {
        if (unlocked) status = `<span class="day-status free">Unlocked ✓</span>`;
        else if (pattern.isFree) status = `<span class="day-status free">Free</span>`;
        else status = `<span class="day-status locked">🔒 Paid</span>`;
      }
      const learned = isDayLearned(entry.day) ? ` <span class="day-status free">✓</span>` : "";
      return `
        <a class="day-row" href="./day.html?day=${entry.day}">
          <span class="day-num">Day ${entry.day}</span>
          <span class="day-title zh-font">${title}${titlePy ? `<small class="day-py">${titlePy}</small>` : ""}</span>
          <span class="day-scene">${scene}</span>
          <span class="day-status-wrap">${learned}${status}</span>
        </a>
      `;
    }).join("");
  }

  /* ---------- region preference ---------- */
  function getRegion() {
    const value = safeGet(REGION_KEY);
    return value === "sg" || value === "us" ? value : "";
  }

  function setRegion(value) {
    safeSet(REGION_KEY, value);
    document.dispatchEvent(new CustomEvent("hanlingo:regionchange"));
  }

  function regionLabel(name) {
    return REGION_LABELS[name] || name || "";
  }

  function sortLocalReplacements(list) {
    const region = REGIONS[getRegion()];
    const items = Array.isArray(list) ? list.slice() : [];
    if (!region) return items;
    return items.sort((a, b) => (b.region === region ? 1 : 0) - (a.region === region ? 1 : 0));
  }

  /* 开关打开时只显示所选地区的加餐；该句型没有对应地区则回退显示全部 */
  function localReplacementsFor(pattern) {
    const list = Array.isArray(pattern.localReplacements) ? pattern.localReplacements.slice() : [];
    const region = REGIONS[getRegion()];
    if (!region) return { items: list, region: "", matched: false };
    const matched = list.filter((item) => item.region === region);
    if (matched.length) return { items: matched, region, matched: true };
    return { items: list, region, matched: false };
  }

  /* ---------- review blocks ---------- */
  function getCompletedBlocks() {
    try {
      const blocks = JSON.parse(safeGet(BLOCKS_KEY) || "[]");
      return new Set((Array.isArray(blocks) ? blocks : []).map(Number).filter((n) => n >= 1 && n <= 10));
    } catch (error) {
      return new Set();
    }
  }

  function markBlockComplete(block) {
    const blocks = getCompletedBlocks();
    blocks.add(Number(block));
    safeSet(BLOCKS_KEY, JSON.stringify([...blocks].sort((a, b) => a - b)));
    document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
  }

  function mountRegionToggle() {
    const actions = document.querySelector(".nav-actions");
    if (!actions || document.getElementById("regionToggle")) return;
    const button = document.createElement("button");
    button.id = "regionToggle";
    button.type = "button";
    button.className = "script-toggle region-toggle";
    button.title = "Local examples region";

    const label = () => {
      const region = getRegion();
      button.textContent = region === "sg" ? "Singapore ▾" : region === "us" ? "US / Europe ▾" : "All regions ▾";
      button.classList.toggle("on", Boolean(region));
    };

    button.addEventListener("click", () => {
      const order = ["", "sg", "us"];
      const next = order[(order.indexOf(getRegion()) + 1) % order.length];
      if (next) {
        setRegion(next);
      } else {
        safeSet(REGION_KEY, "");
        document.dispatchEvent(new CustomEvent("hanlingo:regionchange"));
      }
      label();
    });

    document.addEventListener("hanlingo:regionchange", label);
    label();
    actions.insertBefore(button, actions.firstChild);
  }

  /* ---------- quiz helpers ---------- */
  function blankQuestion(pattern) {
    const words = (pattern.replaceWords || []).map((word) => word.zh).filter(Boolean);
    for (const example of pattern.examples || []) {
      const word = words.find((candidate) => example.zh.includes(candidate));
      if (word) return { pattern, word, blanked: example.zh.replace(word, "＿＿"), py: example.py, en: example.en };
    }
    return null;
  }

  function distractorWords(answer, count) {
    const pool = new Set();
    HL.patterns.forEach((pattern) => {
      (pattern.replaceWords || []).forEach((word) => {
        const text = String(word.zh || "");
        if (text && text !== answer && text.length <= 6 && !/[？?，,。.！!、]/.test(text)) pool.add(text);
      });
    });
    const options = [...pool];
    const picked = [];
    while (picked.length < count && options.length) {
      picked.push(options.splice(Math.floor(Math.random() * options.length), 1)[0]);
    }
    return picked;
  }

  function shuffleList(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function quizHtml(question, uid) {
    const pattern = question.pattern;
    const day = pattern.courseDay ? ` · Day ${pattern.courseDay}` : "";
    const options = shuffleList([question.word, ...distractorWords(question.word, 2)]);
    return `
      <div class="quiz-card" data-answer="${question.word}" data-pattern="${pattern.id}" data-uid="${uid}">
        <div class="quiz-q">Pick the missing word · ${pattern.patternZh}${day}</div>
        <div class="quiz-sentence zh-font">${question.blanked}</div>
        ${question.py ? `<div class="quiz-py">${question.py}</div>` : ""}
        <div class="quiz-options">
          ${options.map((option) => {
            const py = wordPinyin(option);
            return `<button class="opt" type="button" data-opt="${option}"><span class="zh-font">${option}</span>${py ? `<small>${py}</small>` : ""}</button>`;
          }).join("")}
        </div>
        <div class="quiz-feedback" hidden></div>
      </div>
    `;
  }

  function bindQuiz(root) {
    (root || document).addEventListener("click", (event) => {
      const button = event.target.closest(".opt");
      if (!button) return;
      const card = button.closest(".quiz-card");
      if (!card || card.dataset.done === "1") return;
      card.dataset.done = "1";

      const answer = card.dataset.answer;
      const pattern = HL.patterns.find((item) => item.id === card.dataset.pattern);
      const feedback = card.querySelector(".quiz-feedback");
      const isRight = button.dataset.opt === answer;

      card.querySelectorAll(".opt").forEach((option) => {
        if (option.dataset.opt === answer) option.classList.add("correct");
      });

      if (isRight) {
        feedback.className = "quiz-feedback ok";
        feedback.innerHTML = `✅ Correct${pattern ? `　${pattern.patternPy}<br>${pattern.patternEn}` : ""}`;
      } else {
        button.classList.add("wrong");
        feedback.className = "quiz-feedback wrong";
        feedback.innerHTML = `❌ Not quite. Correct answer: ${answer}${pattern ? `<br>${pattern.patternEn || ""}` : ""}${pattern && pattern.mistakeAlert ? `<span class="mistake">${pattern.mistakeAlert}</span>` : ""}`;
      }
      feedback.hidden = false;
      document.dispatchEvent(new CustomEvent("hanlingo:quiz-answered", { detail: { patternId: pattern ? pattern.id : "", correct: isRight } }));
    });
  }

  /* ---------- UI wiring ---------- */
  function updateStreakUI() {
    const streak = getCurrentStreak(getLearnedDates());
    document.querySelectorAll("[data-streak]").forEach((node) => {
      node.textContent = `${streak}-day streak`;
      node.classList.toggle("active", streak > 0);
    });
  }

  function markActiveNav() {
    const file = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    document.querySelectorAll(".nav-link").forEach((link) => {
      const target = (link.getAttribute("href") || "").split("#")[0].toLowerCase();
      if (target === file) link.classList.add("active");
    });
  }

  function bindScriptToggle() {
    const toggle = document.getElementById("scriptToggle");
    if (!toggle) return;
    toggle.addEventListener("click", () => {
      HL.useTraditional = !HL.useTraditional;
      toggle.textContent = HL.useTraditional ? "Traditional" : "Simplified";
      document.dispatchEvent(new CustomEvent("hanlingo:scriptchange"));
    });
  }

  function bindInstall() {
    let deferredPrompt = null;
    const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const buttons = () => Array.from(document.querySelectorAll("[data-install]"));
    if (isStandalone()) buttons().forEach((button) => { button.hidden = true; });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      buttons().forEach((button) => { button.hidden = true; });
    });

    document.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-install]");
      if (!button) return;
      if (deferredPrompt) {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        return;
      }
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;
      if (isIOS) {
        window.alert("To install HanLingo, tap Share in Safari, then choose 'Add to Home Screen'.");
      } else {
        window.alert("Open HanLingo in Chrome or Edge, then use the browser menu and choose 'Install HanLingo' or 'Add to desktop'.");
      }
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed:", error));
    }
  }

  /* ---------- bootstrap ---------- */
  async function init() {
    migrateLearnedDates();
    const unlockedByRedirect = checkRedirectUnlock();

    try {
      const res = await fetch("./patterns.json", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load patterns.json");
      const data = await res.json();
      HL.patterns = Array.isArray(data) ? data : [];
    } catch (error) {
      HL.patterns = [];
    }

    try {
      const res = await fetch("./course-plan.json", { cache: "no-store" });
      if (res.ok) HL.coursePlan = await res.json();
    } catch (error) {
      HL.coursePlan = [];
    }

    try {
      const res = await fetch("./scenarios.json", { cache: "no-store" });
      if (res.ok) HL.scenarios = await res.json();
    } catch (error) {
      HL.scenarios = [];
    }

    if (HL.useTraditional) {
      const toggle = document.getElementById("scriptToggle");
      if (toggle) toggle.textContent = "Traditional";
    }

    markActiveNav();
    mountRegionToggle();
    bindScriptToggle();
    bindInstall();
    bindQuiz(document);
    registerServiceWorker();
    updateStreakUI();

    document.dispatchEvent(new CustomEvent("hanlingo:ready"));

    if (unlockedByRedirect) {
      window.alert("Full archive unlocked!\n\nSingle-user license for personal study.");
    }
  }

  /* ---------- public globals for inline handlers ---------- */
  HL.init = init;
  HL.buildCardHtml = buildCardHtml;
  HL.speakText = speakText;
  HL.localDateKey = localDateKey;
  HL.getLearnedDates = getLearnedDates;
  HL.hasLearnedToday = hasLearnedToday;
  HL.getLearnedDays = getLearnedDays;
  HL.isDayLearned = isDayLearned;
  HL.toggleLearnedDay = toggleLearnedDay;
  HL.getCurrentStreak = getCurrentStreak;
  HL.updateStreakUI = updateStreakUI;
  HL.isFullUnlocked = isFullUnlocked;
  HL.setFullUnlocked = setFullUnlocked;
  HL.stageFor = stageFor;
  HL.dayLabel = dayLabel;
  HL.patternsInStage = patternsInStage;
  HL.patternForDay = patternForDay;
  HL.dayRowsHtml = dayRowsHtml;
  HL.scenarios = [];
  HL.todayPattern = todayPattern;
  HL.todayPlanEntry = todayPlanEntry;
  HL.todayLabel = todayLabel;
  HL.dayNumber = dayNumber;
  HL.getRegion = getRegion;
  HL.setRegion = setRegion;
  HL.REGIONS = REGIONS;
  HL.regionLabel = regionLabel;
  HL.sortLocalReplacements = sortLocalReplacements;
  HL.localReplacementsFor = localReplacementsFor;
  HL.getCompletedBlocks = getCompletedBlocks;
  HL.markBlockComplete = markBlockComplete;
  HL.blankQuestion = blankQuestion;
  HL.quizHtml = quizHtml;
  HL.bindQuiz = bindQuiz;

  window.HL = HL;
  window.speakText = speakText;

  window.toggleLearned = function () {
    const plan = HL.todayPlanEntry();
    if (plan) {
      toggleLearnedDay(plan.day);
      return;
    }
    const dates = getLearnedDates();
    const today = localDateKey();
    if (dates.has(today)) dates.delete(today);
    else dates.add(today);
    saveLearnedDates(dates);
    document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
  };

  window.toggleCardPinyin = function (id, button) {
    const card = document.getElementById(`card-${id}`);
    if (!card) return;
    const isNowOn = card.classList.toggle("show-pinyin");
    button.classList.toggle("on", isNowOn);
    button.textContent = isNowOn ? "Example Pinyin: ON" : "Example Pinyin: OFF";
  };

  window.showPracticeAnswer = function (id) {
    const input = document.getElementById(`practice-${id}`);
    if (!input || !input.value.trim()) {
      window.alert("Write one sentence first, then check the sample answer.");
      return;
    }
    document.getElementById(`answer-${id}`).hidden = false;
  };

  window.showReviewAnswer = function (id) {
    const answer = document.getElementById(`review-answer-${id}`);
    if (answer) answer.hidden = false;
  };

  window.shareTodayPattern = async function (id, button) {
    const item = HL.patterns.find((pattern) => pattern.id === id);
    if (!item) return;
    const examples = (item.examples || []).map((example, index) => `${index + 1}. ${exampleZh(example)}\n${example.py}\n${example.en}`).join("\n\n");
    const text = `HanLingo · Today's pattern\n${zhOf(item)}\n${item.patternPy}\n${item.patternEn}\n\n${item.usageZh}\n${item.usageEn}\n\n${examples}\n\nLearn with HanLingo: https://hanlingo.app`;
    try {
      await navigator.clipboard.writeText(text);
      const original = button.textContent;
      button.textContent = "Copied ✓";
      window.setTimeout(() => { button.textContent = original; }, 1800);
    } catch (error) {
      window.alert("Copy is unavailable in this browser. Please select and copy the pattern manually.");
    }
  };

  window.promptUnlockCode = function () {
    const input = window.prompt("Enter your unlock code from the confirmation page:");
    if (!input) return;
    const cleaned = input.trim().toUpperCase();
    if (VALID_CODES.includes(cleaned)) {
      setFullUnlocked();
      window.alert("Full archive unlocked!\n\nSingle-user license for personal study.");
      window.location.reload();
    } else {
      window.alert("Invalid code. Please check your payment confirmation.");
    }
  };

  init();
})();
