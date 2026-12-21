/* Dictation Buddy HK core logic — pure, testable, no network. MIT. */
(function (root) {
  "use strict";
  var INTERVALS = [1, 3, 7, 14, 30]; // days after success at box 0..4
  function normalize(s) {
    return String(s == null ? "" : s).trim().toLowerCase()
      .replace(/[，。！？、；：「」『』（）,.!?;:'"()]/g, "")
      .replace(/\s+/g, " ");
  }
  function checkAnswer(input, expected) {
    var a = normalize(input), b = normalize(expected);
    return a.length > 0 && a === b;
  }
  function parseCsvLine(line) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) {
        if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === "," || c === "\t" || c === ";" || c === "；" || c === "，") { out.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  // Parse pasted text / txt / csv: one item per line, optional hint after , tab ; ，
  function parseItems(text) {
    var items = [], seen = {};
    String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line || line[0] === "#") return;
      var parts = parseCsvLine(line);
      var word = (parts[0] || "").trim();
      if (!word) return;
      if (/^(word|text|詞語|词语|生字|默書範圍|默书范围)$/i.test(word)) return; // header
      var key = normalize(word);
      if (seen[key]) return;
      seen[key] = 1;
      items.push({ text: word, hint: (parts[1] || "").trim() });
    });
    return items;
  }
  function detectLang(text) {
    return /[\u4e00-\u9fff]/.test(String(text || "")) ? "yue" : "en";
  }
  // Fill-in mask: keep first char (hint), mask the rest; sentences mask each word tail.
  function maskText(text, keepFirst) {
    return String(text || "").split(/(\s+)/).map(function (tok) {
      if (!tok.trim()) return tok;
      var chars = Array.from(tok);
      if (chars.length === 1) return keepFirst ? chars[0] : "＿";
      return chars.map(function (c, i) {
        if (/[，。！？,.!?]/.test(c)) return c;
        return (keepFirst && i === 0) ? c : "＿";
      }).join("");
    }).join("");
  }
  function dayKey(d) {
    d = d instanceof Date ? d : new Date(d);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(dateStr, n) {
    var d = new Date(dateStr + "T12:00:00");
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }
  // Gentle SRS: success climbs 1/3/7/14/30 days; "practise again" returns tomorrow.
  // No penalty, no score loss — box never drops below 0 and stars never decrease (handled in app).
  function schedule(progress, result, today) {
    var p = Object.assign({ box: 0, seen: 0, got: 0, again: 0 }, progress || {});
    p.seen += 1; p.last = today;
    if (result === "got") {
      p.got += 1;
      p.due = addDays(today, INTERVALS[Math.min(p.box, INTERVALS.length - 1)]);
      p.box = Math.min(p.box + 1, INTERVALS.length);
    } else if (result === "again") {
      p.again += 1;
      p.box = 0;
      p.due = addDays(today, 1);
    } else if (result === "skip") {
      p.due = today; // stays available, no penalty
    }
    return p;
  }
  function isDue(progress, today) {
    if (!progress || !progress.due) return true;
    return progress.due <= today;
  }
  function mastery(progressMap, itemIds) {
    if (!itemIds.length) return 0;
    var sum = 0;
    itemIds.forEach(function (id) {
      var p = progressMap[id];
      sum += p ? Math.min(p.box, INTERVALS.length) / INTERVALS.length : 0;
    });
    return Math.round((sum / itemIds.length) * 100);
  }
  function suggestedCount(mood) {
    return mood === "tired" ? 5 : mood === "great" ? 15 : 10;
  }
  function sanitizeBackup(obj) {
    if (!obj || typeof obj !== "object") return null;
    var copy = JSON.parse(JSON.stringify(obj));
    (function scrub(o) {
      if (!o || typeof o !== "object") return;
      Object.keys(o).forEach(function (k) {
        if (/key|token|password|secret/i.test(k)) delete o[k];
        else scrub(o[k]);
      });
    })(copy);
    return copy;
  }
  var api = { INTERVALS: INTERVALS, normalize: normalize, checkAnswer: checkAnswer,
    parseItems: parseItems, parseCsvLine: parseCsvLine, detectLang: detectLang,
    maskText: maskText, dayKey: dayKey, addDays: addDays, schedule: schedule,
    isDue: isDue, mastery: mastery, suggestedCount: suggestedCount, sanitizeBackup: sanitizeBackup };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DictationCore = api;
})(typeof window !== "undefined" ? window : globalThis);
