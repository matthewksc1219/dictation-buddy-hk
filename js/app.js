/* Dictation Buddy HK app — local only, no network except same-origin version check. MIT. */
(function () {
  "use strict";
  var C = window.DictationCore, I18N = window.DictationI18n;
  var APP_VERSION = "1.1.0", KEY = "dictationBuddyHK.v1";
  var SAMPLE = "蘋果,生果\n學校,返學嘅地方\n朋友\n快樂\napple, a fruit\nfriend\nschool\nhappy";
  var state = load();
  var session = null;

  function defaults() {
    return { sets: [], progress: {}, stars: 0, sessions: {},
      settings: { lang: "zh-Hant", mode: "general", font: "std", contrast: false, reduceMotion: false, mood: "ok", pmode: "look" } };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var d = JSON.parse(raw), base = defaults();
      d.settings = Object.assign(base.settings, d.settings || {});
      return Object.assign(base, d);
    } catch (e) { return defaults(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function t(k) { return (I18N[state.settings.lang] || I18N["zh-Hant"])[k] || k; }
  function $(s) { return document.querySelector(s); }
  function $all(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return "id" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function today() { return C.dayKey(new Date()); }
  function allItems() {
    var out = [];
    state.sets.forEach(function (s) { s.items.forEach(function (it) { out.push({ set: s, item: it }); }); });
    return out;
  }
  function dueItems() {
    var td = today();
    return allItems().filter(function (x) { return C.isDue(state.progress[x.item.id], td); });
  }

  /* ---------- i18n / settings ---------- */
  function applyI18n() {
    document.documentElement.lang = state.settings.lang;
    $all("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $("#langSel").value = state.settings.lang;
    document.title = t("appName") === "Dictation Buddy HK" ? "Dictation Buddy HK 默書陪跑台" : t("appName") + " Dictation Buddy HK";
  }
  function applySettings() {
    document.body.classList.toggle("big", state.settings.font === "big");
    document.body.classList.toggle("huge", state.settings.font === "huge");
    document.body.classList.toggle("contrast", !!state.settings.contrast);
    document.body.classList.toggle("reduce-motion", !!state.settings.reduceMotion);
    document.body.classList.toggle("advanced", state.settings.mode === "advanced");
    $("#contrastBtn").setAttribute("aria-pressed", String(!!state.settings.contrast));
    $("#motionBtn").setAttribute("aria-pressed", String(!!state.settings.reduceMotion));
    $all("[data-mood]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mood === state.settings.mood)); });
    $all("[data-pmode]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.pmode === state.settings.pmode)); });
    $all("[data-font]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.font === state.settings.font)); });
    $("#modeGeneralBtn").setAttribute("aria-pressed", String(state.settings.mode === "general"));
    $("#modeAdvancedBtn").setAttribute("aria-pressed", String(state.settings.mode === "advanced"));
  }

  /* ---------- navigation ---------- */
  function show(page) {
    $all("[data-page]").forEach(function (s) { s.style.display = s.dataset.page === page ? "" : "none"; });
    $all("[data-nav]").forEach(function (b) {
      if (b.dataset.nav === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (page === "home") renderHome();
    if (page === "sets") renderSets();
    if (page === "parent") renderParent();
    window.scrollTo(0, 0);
  }

  /* ---------- home ---------- */
  function renderHome() {
    $("#dueCount").textContent = dueItems().length;
    $("#starCount").textContent = state.stars;
    $("#totalCount").textContent = allItems().length;
    $("#homeEmpty").style.display = state.sets.length ? "none" : "";
    renderTonight();
  }
  function renderTonight() {
    var plan = C.tonightPlan(state.sets, state.progress, today());
    var btn = $("#tonightBtn");
    if (!plan.set) { $("#tonightText").textContent = t("tonightNone"); btn.style.display = "none"; return; }
    var key = plan.kind === "today" ? "dictationToday" : plan.kind === "eve" ? "dictationTomorrow" : "dictationInDays";
    $("#tonightText").textContent = t(key).replace("{title}", plan.set.title)
      .replace("{date}", plan.set.date).replace("{n}", plan.days) + " " +
      t(plan.days <= 1 ? "tonightEveAdvice" : "tonightComingAdvice");
    btn.style.display = "";
    btn.onclick = function () {
      var ids = {}; plan.focusIds.forEach(function (id) { ids[id] = 1; });
      startPractice(plan.set.items.filter(function (it) { return ids[it.id]; })
        .map(function (it) { return { set: plan.set, item: it }; }));
    };
  }
  function addSet(title, subject, text, date) {
    var items = C.parseItems(text).map(function (x) { return { id: uid(), text: x.text, hint: x.hint }; });
    if (!items.length) return null;
    var set = { id: uid(), title: title, subject: subject, items: items, created: today(),
      date: C.validDateStr(date) ? date : "" };
    state.sets.push(set); save();
    return set;
  }

  /* ---------- practice ---------- */
  function startPractice(pool) {
    var limit = C.suggestedCount(state.settings.mood);
    var queue = pool.slice(0, Math.max(limit, 1));
    if (!queue.length) { alert(t("emptyPractice")); return; }
    session = { queue: queue, idx: 0, mode: state.settings.pmode, answered: false };
    show("practice");
    renderQuestion();
  }
  function current() { return session && session.queue[session.idx]; }
  function renderQuestion() {
    var cur = current();
    if (!cur) return finishPractice();
    session.answered = false;
    var mode = session.mode;
    $("#practiceMeta").textContent = cur.set.title + " · " + t("progressOf") + " " + (session.idx + 1) + " " + t("ofTotal") + " " + session.queue.length;
    $("#practiceHint").textContent = mode === "listen" ? t("listenHint") : mode === "fill" ? t("fillHint") : t("lookHint");
    var word = $("#practiceWord"), mask = $("#practiceMask");
    word.classList.remove("covered");
    if (mode === "fill") {
      word.style.display = "none"; mask.style.display = "";
      mask.textContent = C.maskText(cur.item.text, true);
    } else if (mode === "listen") {
      word.style.display = ""; word.textContent = "🎧"; mask.style.display = "none";
    } else {
      word.style.display = ""; word.textContent = cur.item.text; mask.style.display = "none";
    }
    $("#practiceHintText").textContent = cur.item.hint ? t("hintLabel") + "：" + cur.item.hint : "";
    $("#listenRow").style.display = mode === "listen" ? "" : "none";
    $("#lookRow").style.display = mode === "look" ? "" : "none";
    $("#coverBtn").textContent = t("cover");
    $("#answerInput").value = "";
    $("#feedback").style.display = "none";
    $("#nextBtn").style.display = "none";
    $("#checkBtn").style.display = ""; $("#gotBtn").style.display = ""; $("#againBtn").style.display = "";
  }
  function record(result) {
    var cur = current(); if (!cur || session.answered) return;
    session.answered = true;
    state.progress[cur.item.id] = C.schedule(state.progress[cur.item.id], result, today());
    if (result === "got") state.stars += 1; // stars only ever go up
    if (result !== "skip") state.sessions[today()] = (state.sessions[today()] || 0) + 1;
    save();
    $("#nextBtn").style.display = "";
    $("#checkBtn").style.display = "none"; $("#gotBtn").style.display = "none"; $("#againBtn").style.display = "none";
    $("#practiceWord").classList.remove("covered");
    if (session.mode !== "fill") { $("#practiceWord").style.display = ""; $("#practiceWord").textContent = cur.item.text; }
  }
  function feedback(good, extra) {
    var fb = $("#feedback");
    fb.style.display = ""; fb.className = "feedback" + (good ? " good" : "");
    var praise = [t("praise1"), t("praise2"), t("praise3")][Math.floor(Math.random() * 3)];
    fb.textContent = (good ? t("correctMsg") + " " + praise : t("gentleMsg")) + (extra ? " " + extra : "");
  }
  function finishPractice() {
    session = null;
    show("home");
    var fb = $("#homeEmpty");
    alert(t("doneTitle") + "\n" + t("doneMsg"));
    renderHome();
  }

  /* ---------- speech (device voices; unlock inside user gesture) ---------- */
  function pickVoice(lang) {
    if (!("speechSynthesis" in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    var prefs = lang === "yue" ? ["yue", "zh-hk", "zh_hk", "cantonese"] : ["en-hk", "en-gb", "en-us", "en"];
    for (var i = 0; i < prefs.length; i++) {
      var v = voices.filter(function (x) { return (x.lang + " " + x.name).toLowerCase().indexOf(prefs[i]) >= 0; })[0];
      if (v) return v;
    }
    return null;
  }
  function speak(text, slow) {
    if (!("speechSynthesis" in window)) { feedback(false, t("voiceMissing")); return; }
    var lang = C.detectLang(text);
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "yue" ? "yue-Hant-HK" : "en-GB";
    utter.rate = slow ? 0.65 : 0.9;
    var v = pickVoice(lang);
    if (v) utter.voice = v;
    // Cancel then speak on next tick so iOS does not swallow the new sentence.
    window.speechSynthesis.cancel();
    setTimeout(function () { window.speechSynthesis.speak(utter); }, 60);
  }
  function renderVoiceStatus() {
    var yue = pickVoice("yue"), en = pickVoice("en");
    $("#voiceStatus").textContent =
      "廣東話 Cantonese：" + (yue ? t("voiceFound") + "（" + yue.name + "）" : t("voiceMissing")) +
      " · English：" + (en ? t("voiceFound") + "（" + en.name + "）" : t("voiceMissing"));
  }
  if ("speechSynthesis" in window) window.speechSynthesis.onvoiceschanged = renderVoiceStatus;

  /* ---------- sets ---------- */
  function renderSets() {
    var box = $("#setList");
    if (!state.sets.length) { box.innerHTML = "<p class='muted'>" + esc(t("noSets")) + "</p>"; return; }
    box.innerHTML = state.sets.map(function (s) {
      return "<div class='setitem'><div class='grow'><b>" + esc(s.title) + "</b><div class='muted'>" +
        s.items.length + " " + esc(t("words")) + (s.date ? " · 📅 " + esc(s.date) : "") + " · " + esc(s.items.slice(0, 6).map(function (i) { return i.text; }).join("、")) +
        "</div></div><button class='btn' data-practice-set='" + s.id + "'>" + esc(t("practiceThis")) + "</button>" +
        "<button class='btn warn' data-delete-set='" + s.id + "'>" + esc(t("deleteSet")) + "</button></div>";
    }).join("");
    $all("[data-practice-set]").forEach(function (b) {
      b.onclick = function () {
        var s = state.sets.filter(function (x) { return x.id === b.dataset.practiceSet; })[0];
        startPractice(s.items.map(function (it) { return { set: s, item: it }; }));
      };
    });
    $all("[data-delete-set]").forEach(function (b) {
      b.onclick = function () {
        if (!confirm(t("confirmDelete"))) return;
        var s = state.sets.filter(function (x) { return x.id === b.dataset.deleteSet; })[0];
        if (s) s.items.forEach(function (it) { delete state.progress[it.id]; });
        state.sets = state.sets.filter(function (x) { return x.id !== b.dataset.deleteSet; });
        save(); renderSets(); renderHome();
      };
    });
  }

  /* ---------- parent ---------- */
  function trickyItems() {
    return allItems().filter(function (x) {
      var p = state.progress[x.item.id];
      return p && p.again > 0 && p.box < 3;
    }).sort(function (a, b) {
      return (state.progress[b.item.id].again - state.progress[a.item.id].again);
    });
  }
  function renderParent() {
    var items = allItems(), ids = items.map(function (x) { return x.item.id; });
    var practised = ids.filter(function (id) { return state.progress[id] && state.progress[id].seen > 0; }).length;
    var mastery = C.mastery(state.progress, ids);
    $("#pTotal").textContent = items.length;
    $("#pPractised").textContent = practised;
    $("#pMastery").textContent = mastery + "%";
    $("#pDue").textContent = dueItems().length;
    $("#masteryBar").style.width = mastery + "%";
    var days = [], max = 1;
    for (var i = 6; i >= 0; i--) {
      var d = C.addDays(today(), -i), n = state.sessions[d] || 0;
      days.push({ d: d.slice(5), n: n }); if (n > max) max = n;
    }
    $("#chart7").innerHTML = days.map(function (x) {
      return "<div style='height:" + Math.max(4, Math.round(x.n / max * 78)) + "px' title='" + x.d + ": " + x.n +
        "'><span>" + x.n + "</span></div>";
    }).join("");
    var tricky = trickyItems();
    $("#trickyList").innerHTML = tricky.length
      ? tricky.map(function (x) {
          var p = state.progress[x.item.id];
          return "<span class='chip'>" + esc(x.item.text) + " · " + esc(t("nextReview")) + " " + esc(p.due || "") + "</span>";
        }).join("")
      : "<p class='muted'>" + esc(t("noTricky")) + "</p>";
  }
  function printList(title, items, showAnswer) {
    $("#printArea").innerHTML = "<h1>" + esc(title) + "</h1>" + items.map(function (x, i) {
      return "<div class='prow'><span>" + (i + 1) + ". " + esc(showAnswer ? x.item.text : (x.item.hint || "🎧")) +
        "</span><span class='blank'></span></div>";
    }).join("");
    window.print();
  }

  /* ---------- backup / template ---------- */
  function download(name, content, type) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: type }));
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ---------- version check (gentle, daily, same-origin, silent offline) ---------- */
  function checkVersion() {
    try {
      var meta = JSON.parse(localStorage.getItem(KEY + ".update") || "{}");
      if (meta.snoozeUntil && meta.snoozeUntil > today()) return;
      if (meta.lastCheck === today()) return;
      meta.lastCheck = today();
      localStorage.setItem(KEY + ".update", JSON.stringify(meta));
      fetch("version.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (v) {
        if (v.version && v.version !== APP_VERSION && meta.skip !== v.version) {
          $("#updateBar").classList.add("show");
          $("#updNow").onclick = function () { location.reload(); };
          $("#updLater").onclick = function () {
            meta.snoozeUntil = C.addDays(today(), 7);
            localStorage.setItem(KEY + ".update", JSON.stringify(meta));
            $("#updateBar").classList.remove("show");
          };
          $("#updSkip").onclick = function () {
            meta.skip = v.version;
            localStorage.setItem(KEY + ".update", JSON.stringify(meta));
            $("#updateBar").classList.remove("show");
          };
        }
      }).catch(function () { /* offline: stay silent */ });
    } catch (e) {}
  }

  /* ---------- wiring ---------- */
  $all("[data-nav]").forEach(function (b) { b.onclick = function () { show(b.dataset.nav); }; });
  $("#langSel").onchange = function () { state.settings.lang = this.value; save(); applyI18n(); applySettings(); renderHome(); renderSets(); renderParent(); renderVoiceStatus(); };
  $all("[data-mood]").forEach(function (b) { b.onclick = function () { state.settings.mood = b.dataset.mood; save(); applySettings(); }; });
  $all("[data-pmode]").forEach(function (b) { b.onclick = function () { state.settings.pmode = b.dataset.pmode; save(); applySettings(); }; });
  $all("[data-font]").forEach(function (b) { b.onclick = function () { state.settings.font = b.dataset.font; save(); applySettings(); }; });
  $("#modeGeneralBtn").onclick = function () { state.settings.mode = "general"; save(); applySettings(); };
  $("#modeAdvancedBtn").onclick = function () { state.settings.mode = "advanced"; save(); applySettings(); };
  $("#contrastBtn").onclick = function () { state.settings.contrast = !state.settings.contrast; save(); applySettings(); };
  $("#motionBtn").onclick = function () { state.settings.reduceMotion = !state.settings.reduceMotion; save(); applySettings(); };
  $("#sampleBtn").onclick = function () { addSet(t("sampleTitle"), "other", SAMPLE); renderHome(); startPractice(dueItems()); };
  $("#startBtn").onclick = function () { startPractice(allItems()); };
  $("#reviewBtn").onclick = function () { session = null; state.settings.pmode = state.settings.pmode; startPractice(dueItems()); };
  $("#addSetBtn").onclick = function () {
    var title = $("#setTitle").value.trim(), msg = $("#setMsg");
    msg.style.display = "";
    if (!title) { msg.textContent = t("errNoTitle"); return; }
    var set = addSet(title, $("#setSubject").value, $("#setWords").value, $("#setDate").value);
    if (!set) { msg.textContent = t("errNoWords"); return; }
    msg.textContent = t("saved") + " " + set.items.length + " " + t("words");
    $("#setTitle").value = ""; $("#setWords").value = ""; $("#setDate").value = "";
    renderSets(); renderHome();
  };
  $("#importFile").onchange = function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (text) {
      $("#setWords").value = text;
      if (!$("#setTitle").value.trim()) $("#setTitle").value = f.name.replace(/\.(csv|txt)$/i, "");
    });
  };
  $("#templateBtn").onclick = function () {
    download("dictation-template.csv", "word,hint\n蘋果,生果\napple,a fruit\n", "text/csv;charset=utf-8");
  };
  $("#playBtn").onclick = function () { if (current()) speak(current().item.text, false); };
  $("#playSlowBtn").onclick = function () { if (current()) speak(current().item.text, true); };
  $("#coverBtn").onclick = function () {
    var w = $("#practiceWord");
    var covered = w.classList.toggle("covered");
    this.textContent = covered ? t("showAgain") : t("cover");
    if (covered) $("#answerInput").focus();
  };
  $("#checkBtn").onclick = function () {
    var cur = current(); if (!cur) return;
    if (C.checkAnswer($("#answerInput").value, cur.item.text)) { feedback(true); record("got"); }
    else feedback(false, t("answerIs") + "：" + cur.item.text);
  };
  $("#answerInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#checkBtn").click(); });
  $("#gotBtn").onclick = function () { feedback(true); record("got"); };
  $("#againBtn").onclick = function () {
    var cur = current();
    feedback(false, cur ? t("answerIs") + "：" + cur.item.text : "");
    record("again");
  };
  $("#skipBtn").onclick = function () {
    if (!session) return;
    if (current()) state.progress[current().item.id] = C.schedule(state.progress[current().item.id], "skip", today());
    save();
    session.idx += 1; renderQuestion();
  };
  $("#restBtn").onclick = function () { alert(t("restMsg")); show("home"); };
  $("#nextBtn").onclick = function () { if (!session) return; session.idx += 1; renderQuestion(); };
  $("#printSheetBtn").onclick = function () { printList(t("printSheet"), allItems(), false); };
  $("#printCardsBtn").onclick = function () { printList(t("printCards"), trickyItems(), true); };
  $("#printCorrectionBtn").onclick = function () {
    var items = trickyItems();
    $("#printArea").innerHTML = "<h1>" + esc(t("printCorrection")) + "</h1><p>" + esc(t("correctionNote")) + "</p>" +
      items.map(function (x) {
        return "<div class='crow'><b>" + esc(x.item.text) + "</b><br>" +
          C.correctionChars(x.item.text).map(function (ch) {
            return "<span>" + esc(ch) + "</span><span class='tian'><i></i><i></i><i></i></span>";
          }).join("") + "</div>";
      }).join("");
    window.print();
  };
  $("#testYueBtn").onclick = function () { speak(t("speakSampleYue"), false); renderVoiceStatus(); };
  $("#testEnBtn").onclick = function () { speak(t("speakSampleEn"), false); renderVoiceStatus(); };
  $("#exportBtn").onclick = function () {
    download("dictation-buddy-backup.json", JSON.stringify(C.sanitizeBackup(state), null, 2), "application/json");
  };
  $("#restoreFile").onchange = function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (text) {
      var msg = $("#backupMsg"); msg.style.display = "";
      try {
        var data = JSON.parse(text);
        if (!data || !Array.isArray(data.sets)) throw new Error("bad");
        var count = data.sets.reduce(function (n, s) { return n + (s.items ? s.items.length : 0); }, 0);
        if (!confirm(t("restoreConfirm") + " (" + data.sets.length + " / " + count + " " + t("words") + ")")) return;
        state = Object.assign(defaults(), C.sanitizeBackup(data));
        state.settings = Object.assign(defaults().settings, state.settings || {});
        save(); applyI18n(); applySettings(); renderHome(); renderSets(); renderParent();
        msg.textContent = t("saved");
      } catch (e) { msg.textContent = t("restoreBad"); }
    });
  };

  applyI18n(); applySettings(); renderHome(); renderVoiceStatus(); checkVersion();
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
