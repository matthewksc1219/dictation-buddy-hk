/* Node tests: node tests/run-tests.js */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const C = require(path.join(root, "js/core.js"));
const I18N = require(path.join(root, "js/i18n.js"));
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log("FAIL:", name); } }
function eq(name, a, b) { ok(name + " (" + JSON.stringify(a) + " vs " + JSON.stringify(b) + ")", a === b); }

// import parsing
let items = C.parseItems("蘋果,生果\n學校\napple, a fruit\n蘋果,重複\n# comment\n\nfriend");
eq("parse count dedup+comment", items.length, 4);
eq("parse hint zh", items[0].hint, "生果");
eq("parse hint en", items[2].hint, "a fruit");
eq("csv quoted", C.parseItems('"hello, world",greeting')[0].text, "hello, world");
eq("header skipped", C.parseItems("word,hint\napple,fruit").length, 1);
eq("tab sep", C.parseItems("香蕉\t生果")[0].hint, "生果");
eq("fullwidth comma", C.parseItems("香蕉，生果")[0].text, "香蕉");
eq("empty", C.parseItems("").length, 0);
eq("bom", C.parseItems("\uFEFF蘋果")[0].text, "蘋果");

// answer checking
ok("check exact zh", C.checkAnswer("蘋果", "蘋果"));
ok("check case/space en", C.checkAnswer(" Apple ", "apple"));
ok("check punct ignored", C.checkAnswer("我愛學校", "我愛學校。"));
ok("check wrong", !C.checkAnswer("香蕉", "蘋果"));
ok("check empty", !C.checkAnswer("", "蘋果"));

// masking
eq("mask zh keep first", C.maskText("蘋果樹", true), "蘋＿＿");
eq("mask en keep first", C.maskText("apple", true), "a＿＿＿＿");
eq("mask single", C.maskText("山", true), "山");
eq("mask sentence", C.maskText("I love school", true), "I l＿＿＿ s＿＿＿＿＿");

// SRS 1/3/7/14/30, gentle reset
let p = C.schedule(null, "got", "2026-12-21");
eq("srs first due +1", p.due, "2026-12-22"); eq("srs box1", p.box, 1);
p = C.schedule(p, "got", "2026-12-22"); eq("srs +3", p.due, "2026-12-25");
p = C.schedule(p, "got", "2026-12-25"); eq("srs +7", p.due, "2027-01-01");
p = C.schedule(p, "again", "2027-01-01");
eq("srs again tomorrow", p.due, "2027-01-02"); eq("srs again box0", p.box, 0);
let pSkip = C.schedule({ box: 2, due: "2026-12-21", seen: 3, got: 3, again: 0 }, "skip", "2026-12-21");
eq("skip no penalty box", pSkip.box, 2); eq("skip due today", pSkip.due, "2026-12-21");
ok("isDue new", C.isDue(null, "2026-12-21"));
ok("isDue future", !C.isDue({ due: "2026-12-25" }, "2026-12-21"));
eq("addDays month", C.addDays("2026-12-31", 1), "2027-01-01");
eq("mastery empty", C.mastery({}, []), 0);
eq("mastery half", C.mastery({ a: { box: 5 }, b: { box: 0 } }, ["a", "b"]), 50);
eq("mood tired", C.suggestedCount("tired"), 5);
eq("mood great", C.suggestedCount("great"), 15);
eq("detect yue", C.detectLang("蘋果"), "yue");
eq("detect en", C.detectLang("apple"), "en");

// backup scrub
let clean = C.sanitizeBackup({ sets: [], apiKey: "x", nested: { token: "y", keep: 1 } });
ok("backup scrubs key", !("apiKey" in clean) && !("token" in clean.nested) && clean.nested.keep === 1);
eq("backup bad", C.sanitizeBackup(null), null);

// dictation date / tonight plan / correction
ok("valid date", C.validDateStr("2026-12-26")); ok("invalid date", !C.validDateStr("2026-02-30"));
ok("invalid date text", !C.validDateStr("tomorrow"));
eq("daysBetween", C.daysBetween("2026-12-25", "2026-12-26"), 1);
eq("daysBetween past", C.daysBetween("2026-12-25", "2026-12-20"), -5);
let sets = [
  { id: "s1", title: "past", date: "2026-12-20", items: [{ id: "a", text: "蘋果" }] },
  { id: "s2", title: "eve", date: "2026-12-26", items: [{ id: "b", text: "學校" }, { id: "c", text: "朋友" }] },
  { id: "s3", title: "later", date: "2026-12-30", items: [{ id: "d", text: "happy" }] },
  { id: "s4", title: "nodate", date: "", items: [{ id: "e", text: "快樂" }] }];
let plan = C.tonightPlan(sets, { b: { box: 5, again: 0, due: "2027-01-20" }, c: { box: 0, again: 2, due: "2026-12-26" } }, "2026-12-25");
eq("tonight eve kind", plan.kind, "eve"); eq("tonight eve set", plan.set.id, "s2");
eq("tonight focus tricky only", plan.focusIds.join(","), "c");
eq("tonight today", C.tonightPlan(sets, {}, "2026-12-26").kind, "today");
eq("tonight none past only", C.tonightPlan([sets[0], sets[3]], {}, "2026-12-25").kind, "none");
eq("correction chars zh", C.correctionChars("蘋果。").join(""), "蘋果");
eq("correction chars en", C.correctionChars("hi there!").join(""), "hithere");

// i18n completeness
const langs = Object.keys(I18N);
eq("3 langs", langs.length, 3);
const keyCounts = langs.map(l => Object.keys(I18N[l]).length);
ok("i18n key counts equal " + keyCounts.join("/"), keyCounts[0] === keyCounts[1] && keyCounts[1] === keyCounts[2]);
ok("i18n >80 keys", keyCounts[0] > 80);
langs.forEach(l => Object.entries(I18N[l]).forEach(([k, v]) => ok("i18n non-empty " + l + "." + k, typeof v === "string" && v.length > 0)));

// zero-negative + no ads + no secrets scan over shipped text files
const shipped = ["index.html", "js/app.js", "js/core.js", "js/i18n.js", "sw.js", "manifest.webmanifest", "version.json"];
const banned = ["你失敗", "排行榜", "排名第", "扣你分", "不合格", "adsense", "googlesyndication", "ad-slot", "付費解鎖", "paywall"];
shipped.forEach(f => {
  const text = fs.readFileSync(path.join(root, f), "utf8");
  banned.forEach(b => ok("no banned '" + b + "' in " + f, !text.toLowerCase().includes(b.toLowerCase())));
  ok("no secret pattern in " + f, !/(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16})/.test(text));
  ok("no external http src in " + f, !/(src|href)\s*=\s*"https?:\/\/(?!github\.com)/.test(text));
});
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
["data-nav=\"home\"", "modeLook", "modeListen", "modeFill", "navParent", "voiceCheck", "updateBar"].forEach(s =>
  ok("index has " + s, index.includes(s)));
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
ok("stars only increase (no stars -=)", !/stars\s*-=/.test(app));
ok("localStorage only key", app.includes("dictationBuddyHK.v1"));
ok("version check same-origin", app.includes('fetch("version.json"'));
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
eq("version 1.1.0", version.version, "1.1.0");
ok("LICENSE MIT", fs.readFileSync(path.join(root, "LICENSE"), "utf8").includes("MIT License"));
["icons/icon-192.png", "icons/icon-512.png", "icon.svg"].forEach(f =>
  ok("icon exists " + f, fs.statSync(path.join(root, f)).size > 200));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
