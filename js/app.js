/* HanLingo shared runtime: data, cards, progress, navigation. */
(function () {
  "use strict";

  const LEARNED_DATES_KEY = "hanlingo_learned_dates_v1";
  const LEARNED_DAYS_KEY = "hanlingo_learned_days_v1";
  const LEARNED_MIGRATION_KEY = "hanlingo_learned_dates_migrated_v1";
  const LEGACY_LEARNED_KEY = "hanlingo_learned_today_v1";
  const UNLOCK_KEY = "hanlingo_full_unlocked";
  const LICENSE_KEY = "hanlingo_license_v2";
  const FREE_DAYS = 10;
  const KDF_INFO = "hanlingo-license-v1";
  /* 域名迁到 Cloudflare 后可换成 https://api.hanlingo.app */
  const API_BASE = "https://hanlingo-api.minqi118.workers.dev";
  const REGION_KEY = "hanlingo_region_v1";
  const BLOCKS_KEY = "hanlingo_review_blocks_v1";
  const FAVORITES_KEY = "hanlingo_favorite_days_v1";
  const PINYIN_KEY = "hanlingo_pinyin_v1";
  const LEARNED_AT_KEY = "hanlingo_learned_at_v1";
  const REGIONS = { sg: "新加坡", us: "欧美" };
  const REGION_LABELS = { "新加坡": "Singapore", "欧美": "US / Europe" };
  /* 数据地址带版本号：旧版 Service Worker 用 cache-first 缓存 JSON，换地址可强制拿到新数据 */
  const DATA_VERSION = "70";

  const SCENE_TAG_EN = {
    "点餐、购物": "Ordering & shopping",
    "点餐、买东西": "Ordering & shopping",
    "要东西": "Asking for things",
    "要水、要菜单、要纸巾": "Water, menu, napkins",
    "忌口": "Dietary requests",
    "忌口、挑款式": "Dietary requests & options",
    "问路": "Directions",
    "问路、找东西": "Directions & finding things",
    "请求许可": "Asking permission",
    "找款式": "Finding options",
    "找款式、口味、尺寸": "Style, flavour, size",
    "问价": "Prices",
    "求助": "Asking for help",
    "寒暄": "Small talk",
    "自我介绍": "Introducing yourself",
    "社交": "Social",
    "礼貌": "Politeness",
    "交通": "Transport",
    "交通（新加坡）": "Transport (Singapore)",
    "找司机": "Finding your driver",
    "付款": "Payment",
    "购物": "Shopping",
    "提要求": "Making requests",
    "时间": "Time",
    "学词": "Learning words",
    "自嘲、求助": "Self-deprecating & asking for help",
    "砍价（巴刹/市场）": "Bargaining (wet market)",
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
    "鼓励": "Encouragement",
    "酒店前台": "Hotel front desk",
    "客房服务": "Housekeeping",
    "餐厅接待": "Restaurant service",
    "客服沟通": "Guest support"
  };

  function sceneLabel(entry) {
    const detailed = entry && entry.scene ? SCENE_TAG_EN[entry.scene] : "";
    if (detailed) return detailed;
    return sceneTagEn(entry && (entry.sceneTag || entry.scene || ""));
  }

  /* 场景标签统一取 100 天课程表（course-plan.json）里的 scene 字段 */
  function topicLabelFor(item) {
    return sceneLabel(item);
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
      goalZh: "敢开口，能完成最基本的交流。",
      goalEn: "Speak up and handle the most basic exchanges."
    },
    {
      key: "daily",
      zh: "日常档",
      en: "Everyday",
      from: 31,
      to: 70,
      goalZh: "日常聊天、线上沟通、处理生活小事。",
      goalEn: "Chat with Chinese speakers, message online and handle small life tasks."
    },
    {
      key: "advanced",
      zh: "进阶档",
      en: "Advanced",
      from: 71,
      to: 100,
      goalZh: "职场沟通、正式场合、复杂表达。",
      goalEn: "Handle workplace communication, formal settings and more complex ideas."
    }
  ];

  const HL = {
    patterns: [],
    coursePlan: [],
    STAGES,
    topicLabelFor,
    sceneTagEn,
    sceneLabel,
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

  /* 每个已学天记住「哪天学会的」，用来区分「刚学、还不熟」和「已经掌握」 */
  function getLearnedAt() {
    try {
      const map = JSON.parse(safeGet(LEARNED_AT_KEY) || "{}");
      return map && typeof map === "object" ? map : {};
    } catch (error) {
      return {};
    }
  }

  function saveLearnedAt(map) {
    safeSet(LEARNED_AT_KEY, JSON.stringify(map));
  }

  function toggleLearnedDay(day) {
    const days = getLearnedDays();
    const target = Number(day);
    const dates = getLearnedDates();
    const learnedAt = getLearnedAt();
    if (days.has(target)) {
      days.delete(target);
      delete learnedAt[target];
      if (HL.todayPlanEntry() && Number(HL.todayPlanEntry().day) === target) dates.delete(localDateKey());
    } else {
      days.add(target);
      dates.add(localDateKey());
      learnedAt[target] = localDateKey();
    }
    saveLearnedDays(days);
    saveLearnedDates(dates);
    saveLearnedAt(learnedAt);
    if (days.has(target)) track("day_learned");
    document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
    return days.has(target);
  }

  /* ---------- favourites ---------- */
  function getFavoriteDays() {
    try {
      const days = JSON.parse(safeGet(FAVORITES_KEY) || "[]");
      return new Set((Array.isArray(days) ? days : []).map(Number).filter((day) => day >= 1 && day <= 100));
    } catch (error) {
      return new Set();
    }
  }

  function isDayFavorite(day) {
    return getFavoriteDays().has(Number(day));
  }

  function toggleFavoriteDay(day) {
    const days = getFavoriteDays();
    const target = Number(day);
    if (days.has(target)) days.delete(target);
    else days.add(target);
    safeSet(FAVORITES_KEY, JSON.stringify([...days].sort((a, b) => a - b)));
    track("favorite_toggle");
    document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
    return days.has(target);
  }

  /* 导出范围：已学过的 + 已收藏的，不含未学也未收藏的天 */
  function exportDays() {
    const days = new Set([...getLearnedDays(), ...getFavoriteDays()]);
    return [...days].sort((a, b) => a - b);
  }

  /* 轻量复习三分法：今天的新句型 / 最近学过还不熟的 / 已经掌握的。
     不做算法，只按「学会日期」分桶：7 天内学会的算待巩固，更早的算已掌握。 */
  function reviewQueue() {
    const entry = HL.todayPlanEntry();
    const todayDay = entry ? Number(entry.day) : null;
    const learned = [...getLearnedDays()].sort((a, b) => a - b);
    const learnedAt = getLearnedAt();
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - 7);
    const cutoffKey = localDateKey(cutoff);

    const fresh = learned
      .filter((day) => day !== todayDay)
      .filter((day) => {
        const at = learnedAt[day];
        return !at || at >= cutoffKey;
      })
      .sort((a, b) => String(learnedAt[b] || "").localeCompare(String(learnedAt[a] || "")) || b - a)
      .slice(0, 5);
    const mastered = learned.filter((day) => day !== todayDay && !fresh.includes(day));

    return {
      todayDay,
      review: fresh,
      masteredCount: mastered.length,
      learnedCount: learned.length
    };
  }

  /* ---------- 拼音开关记忆（默认显示） ---------- */
  function isPinyinOn() {
    return safeGet(PINYIN_KEY) !== "off";
  }

  function savePinyinPref(on) {
    safeSet(PINYIN_KEY, on ? "on" : "off");
  }

  /* ---------- 进度备份：换设备或清缓存后能恢复 ---------- */
  function buildBackup() {
    return {
      app: "hanlingo",
      version: 1,
      exportedAt: new Date().toISOString(),
      learnedDays: [...getLearnedDays()].sort((a, b) => a - b),
      learnedDates: [...getLearnedDates()].sort(),
      learnedAt: getLearnedAt(),
      favoriteDays: [...getFavoriteDays()].sort((a, b) => a - b),
      region: getRegion(),
      pinyin: isPinyinOn() ? "on" : "off"
    };
  }

  function downloadProgressBackup() {
    const blob = new Blob([JSON.stringify(buildBackup(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hanlingo-progress-${localDateKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    track("progress_export");
  }

  /* 合并而不是覆盖：在已有记录的设备上恢复，只补不删 */
  function importProgress(text) {
    let data = null;
    try { data = JSON.parse(text); } catch (error) { return { ok: false, reason: "parse" }; }
    if (!data || data.app !== "hanlingo") return { ok: false, reason: "format" };

    const cleanDays = (list) => (Array.isArray(list) ? list : [])
      .map(Number)
      .filter((day) => Number.isInteger(day) && day >= 1 && day <= 100);
    const cleanDates = (list) => (Array.isArray(list) ? list : [])
      .filter((date) => typeof date === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date));

    const learned = getLearnedDays();
    cleanDays(data.learnedDays).forEach((day) => learned.add(day));
    const favorites = getFavoriteDays();
    cleanDays(data.favoriteDays).forEach((day) => favorites.add(day));
    const dates = getLearnedDates();
    cleanDates(data.learnedDates).forEach((date) => dates.add(date));

    saveLearnedDays(learned);
    saveLearnedDates(dates);
    if (data.learnedAt && typeof data.learnedAt === "object") {
      const merged = getLearnedAt();
      Object.entries(data.learnedAt).forEach(([day, at]) => {
        const number = Number(day);
        if (Number.isInteger(number) && number >= 1 && number <= 100 && typeof at === "string") {
          if (!merged[number]) merged[number] = at;
        }
      });
      saveLearnedAt(merged);
    }
    safeSet(FAVORITES_KEY, JSON.stringify([...favorites].sort((a, b) => a - b)));
    if (data.region === "sg" || data.region === "us") safeSet(REGION_KEY, data.region);
    if (data.pinyin === "on" || data.pinyin === "off") safeSet(PINYIN_KEY, data.pinyin);

    track("progress_import");
    return { ok: true, learned: learned.size, favorites: favorites.size };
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

  /* ---------- analytics ----------
   Cloudflare Web Analytics 只统计页面浏览量，不支持自定义事件，
   因此这里保留统一入口（换成 Umami / Plausible 时只改这一个函数即可）。 */
  function track() {}

  /* ---------- unlock（一单一码：码解开付费正文，正文本身是密文） ---------- */
  let paidDetails = null;

  function b64ToBytes(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function isFullUnlocked() {
    return Boolean(paidDetails);
  }

  function isPatternReadable(pattern) {
    if (!pattern) return false;
    if (pattern.isFree) return true;
    return Boolean(paidDetails && paidDetails[pattern.id]);
  }

  function applyPaidDetails(details) {
    HL.patterns.forEach((pattern) => {
      const extra = details[pattern.id];
      if (!extra) return;
      Object.assign(pattern, extra);
    });
    paidDetails = details;
  }

  /* 先问 Worker 要该订单的包裹密钥，拿不到再退回静态 keys 文件。
     返回：对象=找到；null=确实没有这个订单；"error"=网络/服务不可用。 */
  async function fetchKeyEntry(id) {
    let apiFailed = false;
    try {
      const res = await fetch(`${API_BASE}/api/key/${id}`, { cache: "no-store" });
      if (res.ok) return await res.json();
      if (res.status === 400 || res.status === 404) return null;
      apiFailed = true;
    } catch (error) {
      apiFailed = true;
    }
    try {
      const res = await fetch(`./paid-keys.json?v=${DATA_VERSION}`, { cache: "no-store" });
      if (!res.ok) return apiFailed ? "error" : null;
      const data = await res.json();
      const hit = (data.keys || []).find((item) => item.id === id);
      return hit || (apiFailed ? "error" : null);
    } catch (error) {
      return "error";
    }
  }

  /* 点“购买”时创建 Stripe Checkout。
     注意：不再退回旧 Payment Link —— 那条路径不会生成兑换码，用户付钱却拿不到码。
     接口不可用时直接提示重试，宁可不成交也不收钱不发货。 */
  let checkoutPending = false;

  async function startCheckout() {
    if (checkoutPending) return;
    checkoutPending = true;
    try {
      const res = await fetch(`${API_BASE}/api/checkout`, { method: "POST" });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data && data.url) {
        window.location.href = data.url;
        return;
      }
      if (res.status === 429) {
        window.alert("Too many checkout attempts from this device. Please wait a few minutes and try again.");
      } else {
        window.alert("Checkout is temporarily unavailable. Please try again in a few minutes — you have not been charged.");
      }
    } catch (error) {
      window.alert("Could not reach the checkout server. Check your connection and try again — you have not been charged.");
    }
    checkoutPending = false;
  }

  async function unlockWithCode(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    const match = code.match(/^HL-(\d{4})-[A-Z0-9]{6,}$/);
    if (!match) return "format";

    const entry = await fetchKeyEntry(match[1]);
    if (entry === "error") return "network";
    if (!entry) return "invalid";
    const payloadRes = await fetch(`./paid-details.enc.json?v=${DATA_VERSION}`, { cache: "no-store" }).catch(() => null);
    if (!payloadRes || !payloadRes.ok) return "network";
    const payload = await payloadRes.json();

    try {
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "HKDF", false, ["deriveKey"]);
      const wrapKey = await crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: b64ToBytes(entry.salt), info: new TextEncoder().encode(KDF_INFO) },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["decrypt"]
      );
      const masterRaw = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64ToBytes(entry.iv) },
        wrapKey,
        b64ToBytes(entry.wrapped)
      );
      const masterKey = await crypto.subtle.importKey("raw", masterRaw, "AES-GCM", false, ["decrypt"]);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64ToBytes(payload.iv) },
        masterKey,
        b64ToBytes(payload.data)
      );
      const parsed = JSON.parse(new TextDecoder().decode(plain));
      applyPaidDetails(parsed.details || {});
      safeSet(LICENSE_KEY, code);
      track("unlock_success");
      document.dispatchEvent(new CustomEvent("hanlingo:progresschange"));
      return "ok";
    } catch (error) {
      track("unlock_fail", { reason: "decrypt" });
      return "invalid";
    }
  }

  /* 静默恢复：本机存过码就自动解密，失败则清掉旧码 */
  async function restoreLicense() {
    const code = safeGet(LICENSE_KEY) || "";
    if (!code) return;
    const result = await unlockWithCode(code);
    if (result !== "ok") safeSet(LICENSE_KEY, "");
  }

  /* 付款成功页的一键链接：pricing.html?code=HL-xxxx-xxxxxxxxxx
     解锁后立刻把 URL 里的码抹掉，避免留在地址栏/浏览记录里 */
  async function unlockFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code) return;
    params.delete("code");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    const result = await unlockWithCode(code);
    if (result === "ok") {
      document.dispatchEvent(new CustomEvent("hanlingo:paidunlock"));
      return;
    }
    window.alert(`Automatic unlock failed. You can still enter your code manually: ${code}`);
  }

  /* ---------- 已购买凭据展示：让用户随时能确认「我的购买还在」 ---------- */
  function getLicenseCode() {
    return (safeGet(LICENSE_KEY) || "").replace(/[^A-Za-z0-9-]/g, "");
  }

  function licensePanelHtml() {
    const code = getLicenseCode();
    return `
      <div class="license-panel">
        <p class="license-badge">Lifetime access active on this browser</p>
        <p class="license-line"><span>Your unlock code</span> <code id="licenseCode">${code || "—"}</code></p>
        <div class="btn-row">
          <button class="btn-ghost" type="button" onclick="HL.copyLicenseCode()">Copy code</button>
          <a class="btn-ghost" href="./library.html">Open the 100 days</a>
        </div>
        <p class="license-note">Keep this code. It is all you need to unlock a new phone, another browser, or this one after clearing site data. Lost it? Email <a href="mailto:support@hanlingo.app?subject=Lost%20unlock%20code">support@hanlingo.app</a> with your Stripe receipt and we resend it within one business day.</p>
      </div>`;
  }

  function copyLicenseCode() {
    const code = getLicenseCode();
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(
        () => window.alert("Unlock code copied. Keep it somewhere safe."),
        () => window.prompt("Copy your unlock code:", code)
      );
      return;
    }
    window.prompt("Copy your unlock code:", code);
  }

  window.promptUnlockCode = async function () {
    const input = window.prompt("Enter your HanLingo unlock code (looks like HL-0001-XXXXXXXXXX):");
    if (!input) return;
    const result = await unlockWithCode(input);
    if (result === "ok") {
      document.dispatchEvent(new CustomEvent("hanlingo:paidunlock"));
      window.alert("Unlocked. All 100 days are readable on this device now.\n\nYour code is saved here and also shown on the Pricing page and the 100 Days page, so you can check it any time.");
      window.location.reload();
      return;
    }
    if (result === "format") window.alert("That code format looks wrong. It should look like HL-0001-XXXXXXXXXX.");
    else if (result === "network") window.alert("Could not reach the server. Check your connection and try again.");
    else window.alert("This code does not match any order. Check for typos, or email support with your Stripe receipt.");
  };

  /* ---------- staging ---------- */
  function stageFor(pattern) {
    const byLabel = STAGES.find((stage) => stage.zh === pattern.courseStage);
    if (byLabel) return byLabel;
    const day = Number(pattern.courseDay);
    return STAGES.find((stage) => day >= stage.from && day <= stage.to) || STAGES[0];
  }

  function dayLabel(pattern) {
    if (pattern.courseDay) return `Day ${pattern.courseDay}`;
    const stage = stageFor(pattern);
    return `Day ${stage.from}–${stage.to}`;
  }

  function patternsInStage(stageKey) {
    return HL.patterns.filter((pattern) => stageFor(pattern).key === stageKey);
  }

  /* ---------- speech ----------
     优先播放预生成的 Xiaoxiao 音频（audio/index.json 里的映射），
     找不到对应文件或播放失败时才回退到浏览器语音合成。 */
  let audioIndex = null;
  let currentAudio = null;

  async function loadAudioIndex() {
    if (audioIndex) return audioIndex;
    try {
      const res = await fetch(`./audio/index.json?v=${DATA_VERSION}`);
      if (res.ok) audioIndex = await res.json();
    } catch (error) { /* 离线或没生成音频时走语音合成 */ }
    return audioIndex || {};
  }

  async function playRecorded(text, slow) {
    const index = await loadAudioIndex();
    const entry = index[String(text || "").trim()];
    if (!entry) return false;
    const src = slow && entry.s ? entry.s : entry.n;
    if (!src) return false;
    try {
      if (currentAudio) currentAudio.pause();
      const audio = new Audio(src);
      currentAudio = audio;
      await audio.play();
      return true;
    } catch (error) {
      return false;
    }
  }

  function speakWithBrowser(text, rate) {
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

  function speakText(text, rate) {
    const slow = Boolean(rate);
    playRecorded(text, slow).then((played) => {
      if (!played) speakWithBrowser(text, rate);
    });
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
    return item.patternZh || "";
  }

  function exampleZh(example) {
    return example.zh || "";
  }

  function buildCardHtml(item, options) {
    const opts = options || {};
    const isHero = Boolean(opts.hero);
    const patternText = zhOf(item);
    const isLearned = isHero && hasLearnedToday();
    const locked = !isPatternReadable(item);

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
            <button class="speak-btn slow" type="button" onclick="speakText('${escapeAttr(zhText)}', 0.45)" title="Play slowly" aria-label="Play slowly">🐢</button>
          </div>
        </div>
      `;
    }).join("");

    const topicLabel = topicLabelFor(item);

    const difficulty = Math.max(1, Math.min(5, Number(item.difficulty) || 1));
    const difficultyStars = "★".repeat(difficulty) + "☆".repeat(5 - difficulty);
    const stage = stageFor(item);
    const dayTag = item.courseDay ? `Day ${item.courseDay} · ${stage.en}` : stage.en;

    const usageHtml = `<div class="pattern-usage"><p><strong>Usage:</strong> ${item.usageEn || "Use the examples below to practise today's sentence."}</p></div>`;

    const replacementsHtml = (item.replaceWords || []).length
      ? `<section class="daily-section"><h3>Swap-in words</h3><div class="word-chips">${item.replaceWords.map((word) => `<span class="word-chip"><strong class="zh-font">${word.zh}</strong><small><span class="py-text">${word.py}</span> · ${word.en}</small></span>`).join("")}</div></section>`
      : "";

    const localList = localReplacementsFor(item).items;
    const localHtml = localList.length
      ? `<section class="daily-section"><h3>Local examples</h3><div class="local-examples">${localList.map((entry) => `<p><strong>${regionLabel(entry.region)}:</strong> <span class="zh-font">${entry.phrase}</span><br><small><span class="py-text">${entry.pinyin}</span> · ${entry.english}</small></p>`).join("")}</div></section>`
      : "";

    const practiceHtml = item.practiceScenario
      ? `<section class="daily-section practice-box"><h3>Daily practice</h3><p>${item.practiceScenarioEn || item.practiceScenario}</p><textarea id="practice-${item.id}" rows="2" placeholder="Write your sentence here"></textarea><button class="practice-answer-btn" type="button" onclick="showPracticeAnswer('${item.id}')">Show answer</button><div class="practice-answer" id="answer-${item.id}" hidden><strong class="zh-font">${item.practiceAnswer || ""}</strong><br><span class="py-text">${item.practiceAnswerPy || ""}</span><br><span>${item.practiceAnswerEn || ""}</span></div></section>`
      : "";

    const footerHtml = isHero && !locked
      ? `
        <div class="card-footer-action">
          <span class="footer-hint">Read all 3 lines out loud once.</span>
          <div class="btn-row">
            <button class="share-today-btn" type="button" onclick="shareTodayPattern('${item.id}', this)">Copy this day</button>
            <button id="markLearnedBtn" class="check-btn ${isLearned ? "done" : ""}" type="button" onclick="toggleLearned()">
              ${isLearned ? `✓ Learned · Day ${item.courseDay || ""}` : "Mark as learned"}
            </button>
          </div>
        </div>
      `
      : "";

    const pinyinOn = isPinyinOn();

    return `
      <article class="pattern-card ${isHero ? "hero-card" : ""} ${pinyinOn ? "" : "pinyin-off"}" id="card-${item.id}">
        <div class="card-meta">
          <div class="card-labels">
            ${isHero && opts.label ? `<span class="date-pill">${opts.label}</span>` : ""}
            <span class="card-tag">${dayTag}</span>
            <span class="card-topic">${topicLabel}</span>
          </div>
          <button class="pinyin-btn ${pinyinOn ? "on" : ""}" type="button" onclick="toggleCardPinyin('${item.id}', this)">Pinyin: ${pinyinOn ? "ON" : "OFF"}</button>
        </div>
        <div class="pattern-main zh-font">${formatPatternSlots(patternText)}</div>
        <div class="pattern-difficulty"><strong>Difficulty:</strong> <span>${difficultyStars}</span></div>
        <div class="pattern-pinyin"><strong>Pinyin:</strong> ${item.patternPy}</div>
        <div class="pattern-en"><strong>English:</strong> ${item.patternEn}</div>
        ${locked
          ? `<div class="notice">This day is part of the paid library. The full lesson has usage notes, three examples, swap-in words, the mistake to avoid, the practice prompt and local examples.</div>
             <div class="btn-row">
               <a class="btn-primary" href="#" onclick="event.preventDefault(); HL.startCheckout();">Get lifetime access · US$39.99</a>
               <a class="btn-ghost" href="./today.html">See a free lesson</a>
             </div>`
          : `${usageHtml}
        ${replacementsHtml}
        <div class="examples">
          <div class="examples-heading">${item.examplesHeading || "Examples"}</div>
          ${examplesHtml}
          <div class="examples-note">${item.examplesNote || "One sentence frame. Three useful sentences."}</div>
        </div>
        ${localHtml}
        ${mistakeHtml(item, "Avoid this mistake")}
        ${practiceHtml}
        ${footerHtml}`}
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
  function patternByDay() {
    if (HL._patternByDay) return HL._patternByDay;
    const map = new Map();
    HL.patterns.forEach((pattern) => {
      const day = Number(pattern.courseDay);
      if (day >= 1 && day <= 100 && !map.has(day)) map.set(day, pattern);
    });
    HL._patternByDay = map;
    return map;
  }

  function patternForDay(day) {
    return patternByDay().get(Number(day)) || null;
  }

  /* 把 "❌ 错句。✅ 对句。说明…" 拆成 错句 / 对句 / 说明 三段 */
  function mistakeParts(text) {
    const source = String(text || "").trim();
    if (!source) return { wrong: "", right: "", note: "" };
    const wrongMatch = source.match(/❌\s*([^❌✅]*?[。！？.!?])/);
    const rightMatch = source.match(/✅\s*([^❌✅]*?[。！？.!?])/);
    let note = source;
    if (rightMatch) note = source.slice(source.indexOf(rightMatch[0]) + rightMatch[0].length);
    else if (wrongMatch) note = source.slice(source.indexOf(wrongMatch[0]) + wrongMatch[0].length);
    return {
      wrong: wrongMatch ? wrongMatch[1].trim() : "",
      right: rightMatch ? rightMatch[1].trim() : "",
      note: note.replace(/^[\s，,。]+/, "").trim()
    };
  }

  function mistakeHtml(item, label) {
    const parts = mistakeParts(item.mistakeAlert);
    const heading = `<span class="mistake-label">${label || "Avoid this mistake"}</span>`;
    if (!parts.wrong && !parts.right) {
      return `<div class="mistake-box">${heading}${item.mistakeAlert || ""}</div>`;
    }
    return `
      <div class="mistake-box">
        ${heading}
        ${parts.wrong ? `<p class="mistake-line wrong"><span class="mistake-mark">❌</span><span class="zh-font">${parts.wrong}</span>${item.mistakeWrongPy ? `<small>${item.mistakeWrongPy}</small>` : ""}</p>` : ""}
        ${parts.right ? `<p class="mistake-line right"><span class="mistake-mark">✅</span><span class="zh-font">${parts.right}</span>${item.mistakeRightPy ? `<small>${item.mistakeRightPy}</small>` : ""}</p>` : ""}
        ${parts.note ? `<p class="mistake-note">${parts.note}</p>` : ""}
      </div>
    `;
  }

  function dayRowsHtml(days) {
    return days.map((entry) => {
      const pattern = patternForDay(entry.day);
      const title = pattern ? pattern.patternZh : entry.title;
      const titlePy = pattern ? pattern.patternPy : "";
      const scene = sceneLabel(entry);
      let status = `<span class="day-status">Coming soon</span>`;
      if (pattern && isPatternReadable(pattern)) {
        status = pattern.isFree
          ? `<span class="day-status free">Free</span>`
          : `<span class="day-status free">Unlocked ✓</span>`;
      } else if (pattern) {
        status = `<span class="day-status locked">🔒 Paid</span>`;
      }
      const learned = isDayLearned(entry.day) ? ` <span class="day-status free">✓</span>` : "";
      const favorite = isDayFavorite(entry.day) ? ` <span class="day-status saved">★</span>` : "";
      return `
        <a class="day-row" href="./day.html?day=${entry.day}">
          <span class="day-num">Day ${entry.day}</span>
          <span class="day-title zh-font">${title}${titlePy ? `<small class="day-py">${titlePy}</small>` : ""}</span>
          <span class="day-scene">${scene}</span>
          <span class="day-status-wrap">${favorite}${learned}${status}</span>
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

  /* 本地替换词同时显示两个地区；若在订阅页选过地区，该地区排在前面 */
  function localReplacementsFor(pattern) {
    const list = Array.isArray(pattern.localReplacements) ? pattern.localReplacements.slice() : [];
    return { items: sortLocalReplacements(list), region: REGIONS[getRegion()] || "", matched: false };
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

  /* Chrome 只在页面加载早期抛一次 beforeinstallprompt。数据、付费正文解密都在 await，
     等 init 结束再注册就永远收不到这个事件，按钮会退化成提示文案——所以在解析时立刻挂监听。 */
  let installPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    document.querySelectorAll("[data-install]").forEach((button) => { button.hidden = true; });
  });

  function bindInstall() {
    const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (isStandalone()) {
      document.querySelectorAll("[data-install]").forEach((button) => { button.hidden = true; });
    }

    document.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-install]");
      if (!button) return;
      if (installPrompt) {
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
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
    if (!("serviceWorker" in navigator) || !(location.protocol === "https:" || location.hostname === "localhost")) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    /* 新版本 Service Worker 接管后自动刷新一次，避免旧缓存的页面一直停在旧内容 */
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed:", error));
  }

  /* 越早注册，Chrome 越早认定可安装；不要等数据加载完 */
  registerServiceWorker();

  /* ---------- bootstrap ---------- */
  async function init() {
    migrateLearnedDates();
    safeSet(UNLOCK_KEY, "");

    try {
      const res = await fetch(`./patterns.json?v=${DATA_VERSION}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load patterns.json");
      const data = await res.json();
      HL.patterns = Array.isArray(data) ? data : [];
    } catch (error) {
      HL.patterns = [];
    }

    try {
      const res = await fetch(`./course-plan.json?v=${DATA_VERSION}`, { cache: "no-store" });
      if (res.ok) HL.coursePlan = await res.json();
    } catch (error) {
      HL.coursePlan = [];
    }

    /* 100 天课程表是唯一来源：把当天的阶段、场景、标题合并进句型对象 */
    const planByDay = new Map(HL.coursePlan.map((entry) => [Number(entry.day), entry]));
    HL.patterns.forEach((pattern) => {
      const entry = planByDay.get(Number(pattern.courseDay));
      if (!entry) return;
      pattern.scene = entry.scene;
      pattern.sceneTag = entry.sceneTag;
      pattern.courseStage = pattern.courseStage || entry.stage;
      pattern.courseTitle = entry.title;
    });

    try {
      const res = await fetch(`./scenarios.json?v=${DATA_VERSION}`, { cache: "no-store" });
      if (res.ok) HL.scenarios = await res.json();
    } catch (error) {
      HL.scenarios = [];
    }

    /* 从付款成功页一键回来时，URL 里带码就直接解开 */
    await unlockFromUrl();

    /* 本机存过兑换码就自动解密付费正文 */
    await restoreLicense();

    markActiveNav();
    bindInstall();
    bindQuiz(document);
    updateStreakUI();

    document.dispatchEvent(new CustomEvent("hanlingo:ready"));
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
  HL.getFavoriteDays = getFavoriteDays;
  HL.isDayFavorite = isDayFavorite;
  HL.toggleFavoriteDay = toggleFavoriteDay;
  HL.exportDays = exportDays;
  HL.downloadProgressBackup = downloadProgressBackup;
  HL.importProgress = importProgress;
  HL.reviewQueue = reviewQueue;
  HL.getLearnedAt = getLearnedAt;
  HL.getLicenseCode = getLicenseCode;
  HL.licensePanelHtml = licensePanelHtml;
  HL.copyLicenseCode = copyLicenseCode;
  HL.isPinyinOn = isPinyinOn;
  HL.savePinyinPref = savePinyinPref;
  HL.getCurrentStreak = getCurrentStreak;
  HL.updateStreakUI = updateStreakUI;
  HL.isFullUnlocked = isFullUnlocked;
  HL.track = track;
  HL.startCheckout = startCheckout;
  HL.isPatternReadable = isPatternReadable;
  HL.unlockWithCode = unlockWithCode;
  HL.FREE_DAYS = FREE_DAYS;
  HL.stageFor = stageFor;
  HL.dayLabel = dayLabel;
  HL.patternsInStage = patternsInStage;
  HL.patternForDay = patternForDay;
  HL.dayRowsHtml = dayRowsHtml;
  HL.mistakeParts = mistakeParts;
  HL.mistakeHtml = mistakeHtml;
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
    const isNowOff = card.classList.toggle("pinyin-off");
    button.classList.toggle("on", !isNowOff);
    button.textContent = isNowOff ? "Pinyin: OFF" : "Pinyin: ON";
    savePinyinPref(!isNowOff);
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
    const text = `HanLingo · Today's pattern\n${zhOf(item)}\n${item.patternPy}\n${item.patternEn}\n\n${item.usageZh}\n${item.usageEn}\n\n${examples}\n\nLearn with HanLingo: https://www.hanlingo.app`;
    try {
      await navigator.clipboard.writeText(text);
      const original = button.textContent;
      button.textContent = "Copied ✓";
      window.setTimeout(() => { button.textContent = original; }, 1800);
    } catch (error) {
      window.alert("Copy is unavailable in this browser. Please select and copy the pattern manually.");
    }
  };

  init();
})();
