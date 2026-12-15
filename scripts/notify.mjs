/* Sends push notifications. KIND=daily → reminders for today's plans; weekly → "new this week"; test → a test to every device. */
import fs from "node:fs";
import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { JSDOM } from "jsdom";
const _ce = console.error; console.error = (...a) => _ce("::warning::" + a.map(x => x && x.message ? x.message : typeof x === "object" ? JSON.stringify(x) : String(x)).join(" ").slice(0, 900));
process.on("unhandledRejection", e => console.error("page warning:", e && e.message));
process.on("uncaughtException", e => { _ce("::error::" + (e && (e.stack || e.message))); process.exit(1); });

const KIND = process.env.KIND || "daily";
const { SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
if (!SUPABASE_SECRET_KEY || !VAPID_PRIVATE_KEY) { console.error("Missing SUPABASE_SECRET_KEY or VAPID_PRIVATE_KEY secret"); process.exit(1); }
webpush.setVapidDetails("mailto:noreply@out-and-about.app", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

/* run the app once to get the expanded event list exactly as the page shows it */
let html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
try { const auto = fs.readFileSync(new URL("../auto.js", import.meta.url), "utf8"); html = html.replace('<script src="auto.js"></script>', () => "<script>" + auto + "</script>"); } catch {}
const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.org/", beforeParse(w) { w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {}; } });
await new Promise(r => setTimeout(r, 1500));
const W = dom.window;
const ALL = W.eval("ALL_EVENTS");
const TRIPS = W.eval("TRIPS");
const TODAY = W.eval("TODAY");
const cityName = c => (c === "zh" ? "Zurich" : "Geneva");

const { data: subs, error: subErr } = await db.from("push_subscriptions").select("*");
if (subErr) throw subErr;
let sent = 0, dropped = 0;
async function send(sub, payload) {
  try { await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload)); sent++; }
  catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { await db.from("push_subscriptions").delete().eq("id", sub.id); dropped++; }
    else console.error("push failed", e.statusCode, e.body);
  }
}

if (KIND === "message" && process.env.MESSAGE) {
  for (const s of subs) await send(s, { title: "Out & About", body: process.env.MESSAGE, tag: "msg-" + Date.now() });
}

if (KIND === "test") {
  for (const s of subs) await send(s, { title: "Out & About", body: "Test: notifications work on this device.", tag: "test" });
}

const H = new Date().getHours(), DOW = new Date().getDay();
const AUTOK = KIND === "auto";
/* GitHub runs this "hourly" job only two or three times a day, at random hours, so waiting for 09:00 or 12:00
   exactly meant nothing was ever sent. Now each kind goes out on the first run inside its window, once a day
   (once a week for "New this week"), and data/notify-sent.json remembers what has gone out. */
const SENT_F = new URL("../data/notify-sent.json", import.meta.url);
let SENT = {}; try { SENT = JSON.parse(fs.readFileSync(SENT_F, "utf8")); } catch {}
const mark = k => { SENT[k] = TODAY; try { fs.writeFileSync(SENT_F, JSON.stringify(SENT, null, 1) + "\n"); } catch (e) { console.error("could not save notify-sent", e.message); } };
const monday = (() => { const x = new Date(TODAY + "T12:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); })();
const dueDaily = AUTOK && H >= 7 && H <= 19 && SENT.daily !== TODAY;
const dueWeekly = AUTOK && H >= 11 && H <= 20 && (SENT.weekly || "") < monday && DOW >= 1 && DOW <= 3;
const dueNudge = AUTOK && H >= 10 && H <= 20 && SENT.nudge !== TODAY && !(dueWeekly);
if (KIND === "daily" || dueDaily) {
  if (AUTOK) mark("daily");
  const { data: rows, error } = await db.from("state").select("user_id,data");
  if (error) throw error;
  for (const row of rows) {
    const mine = subs.filter(s => s.user_id === row.user_id && s.reminders);
    if (!mine.length) continue;
    const st = row.data || {}, going = new Set(st.going || []);
    const evs = ALL.filter(e => going.has(e.id) && e.day === TODAY);
    for (const e of evs) {
      const time = (e.when.split(" · ").slice(1).join(" · ") || e.when).trim();
      const start = (e.when.match(/(\d{1,2}):\d{2}/) || [])[1];
      const label = start && +start >= 17 ? "Tonight" : "Today";
      const place = (W.eval("MAPQ")[e.id] || e.place);
      const body = time + " · " + place + (e.price ? " · " + e.price : "");
      for (const s of mine) await send(s, { title: label + ": " + e.title, body, url: "./#ev-" + encodeURIComponent(e.id), tag: "ev-" + e.id });
    }
    /* the morning after: ask how it was (one per day, the first unrated plan) */
    const y = new Date(TODAY + "T12:00:00"); y.setDate(y.getDate() - 1); const YDAY = y.toISOString().slice(0, 10);
    const hist = st.hist || {};
    const past = ALL.find(e => going.has(e.id) && (e.dayEnd || e.day) === YDAY && !(hist[e.id] && hist[e.id].r));
    if (past) for (const s of mine) await send(s, { title: "How was " + past.title + "?", body: "Tap to rate it — the app learns what you like.", url: "./#rate", rate: past.id, tag: "rate-" + past.id });
    for (const [tid, d] of Object.entries(st.trips || {})) {
      if (!(Array.isArray(d) ? d.includes(TODAY) : d === TODAY)) continue;
      const t = TRIPS.find(x => x.id === tid); if (!t) continue;
      const first = (t.day || [])[0];
      const body = (first ? first.t + " " + first.do : t.hook) + " · " + t.train.route;
      for (const s of mine) await send(s, { title: "Today: " + (t.kind === "weekend" ? "weekend in " : "day trip to ") + t.name, body, url: "./#trip-" + encodeURIComponent(tid), tag: "trip-" + tid });
    }
  }
}

if (KIND === "weekly" || dueWeekly) {
  if (AUTOK) mark("weekly");
  const live = ALL.filter(e => ["wd1", "we1"].includes(e.p) && (e.dayEnd || e.day) >= TODAY);
  const n = c => live.filter(e => (e.city || "ge") === c).length;
  const picks = c => [...W.document.querySelectorAll('#picks .pick-block')].slice(0, 1).flatMap(b => [...b.querySelectorAll('.pick[data-city="' + c + '"] b')].map(x => x.textContent.trim())).slice(0, 2);
  const body = "Geneva: " + n("ge") + " things on · Zurich: " + n("zh") + ". Picks: " + [...picks("ge"), ...picks("zh")].join(" · ");
  for (const s of subs.filter(s => s.weekly)) await send(s, { title: "New this week", body, url: "./", tag: "weekly" });
}

/* one friendly message a day at a random hour (10:00–19:59): rain alert, new events, or a recommendation — per user */
const hash = t => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const nudgeHour = 10 + hash(TODAY) % 10;
if (KIND === "nudge" || dueNudge) {
  if (AUTOK) mark("nudge");
  const { data: rows } = await db.from("state").select("user_id,data");
  const byUser = new Map((rows || []).map(r => [r.user_id, r.data || {}]));
  const CN = { ge: "Geneva", zh: "Zurich" };
  const addDays = (d, k) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
  const sat = (() => { const x = new Date(TODAY + "T12:00:00"); x.setDate(x.getDate() + ((6 - x.getDay() + 7) % 7)); return x.toISOString().slice(0, 10); })();
  const users = [...new Set(subs.filter(s => s.weekly).map(s => s.user_id))];
  for (const uid of users) {
    const st = byUser.get(uid) || {}, city = st.home || "ge", likes = st.likes || [];
    const skip = new Set([...(st.hidden || []), ...(st.going || []), ...Object.keys(st.deleted || {})]);
    /* auto.js now carries a bigger pool and each phone keeps its own 40 a day, so only suggest what this person can see */
    let vis = null; try { vis = W.OA_visibleFor ? W.OA_visibleFor(st) : null; } catch {}
    const mine = ALL.filter(e => (e.city || "ge") === city && !skip.has(e.id) && (e.dayEnd || e.day) >= TODAY && e.p !== "later" && (!vis || vis.has(e.id)));
    let msg = null;
    // 1) Thu/Fri: rainy weekend at home
    const wx = d => { try { return W.wxOf(d, city); } catch { return null; } };
    const wet = [sat, addDays(sat, 1)].map(wx).filter(w => w && w[1] >= 60).length;
    if ((DOW === 4 || DOW === 5) && wet) msg = { title: "Rainy weekend ahead in " + CN[city] + " ☔", body: "Oh no, looks like rain " + (wet === 2 ? "all weekend" : "this weekend") + ". Fancy some rain-proof plans? Tap ☔ Rain-proof in the short list.", url: "./" };
    // 2) new events added in the last 2 days
    const fresh = mine.filter(e => e.seen && e.seen >= addDays(TODAY, -1) && e.p !== "on");
    if (!msg && fresh.length >= 3 && hash(TODAY + uid) % 2 === 0) {
      const sc = e => (e.cat || []).filter(c => likes.includes(c)).length;
      const top = fresh.sort((a, b) => sc(b) - sc(a)).slice(0, 2).map(e => e.titleEn || e.title);
      msg = { title: fresh.length + " new things on in " + CN[city], body: "Just added: " + top.join(" · ") + (fresh.length > 2 ? " and more." : ""), url: "./" };
    }
    // 3) a recommendation for the next 3 days
    if (!msg) {
      const soon = mine.filter(e => e.day >= TODAY && e.day <= addDays(TODAY, 3) && e.p !== "on" && e.p !== "big" && (e.zone === city || e.zone === "45"));
      const score = e => { let s = (e.cat || []).filter(c => likes.includes(c)).length * 3 + (e.free ? 1 : 0) + (e.zone === city ? 1 : 0); const w = wx(e.day); try { if (w && w[1] >= 60) s += W.isIndoor(e) ? 2 : -5; } catch {} return s + (hash(e.id + TODAY) % 100) / 100; };
      const e = soon.sort((a, b) => score(b) - score(a))[0];
      if (e) { const when = e.day === TODAY ? "Tonight" : e.day === addDays(TODAY, 1) ? "Tomorrow" : new Date(e.day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long" });
        const time = (e.when.match(/\d{1,2}:\d{2}/) || [""])[0];
        msg = { title: "Fancy this? " + when + (time ? " at " + time : ""), body: (e.titleEn || e.title) + " — " + ((e.desc || "").split(/(?<=[.!?])\s/)[0] || e.place).slice(0, 140), url: "./#ev-" + encodeURIComponent(e.id) }; }
    }
    if (msg) for (const s of subs.filter(s => s.user_id === uid && s.weekly)) await send(s, { ...msg, tag: "nudge-" + TODAY });
  }
}
/* Batch 25 (owner, 15 Dec): ticket alerts. Festivals' key dates (scripts/festivals.json "keys": tickets on sale,
   programme announced) get a heads-up the evening before and on the morning itself; and once a week, the big
   names (tier 1, scripts/fame.mjs) announced in the last seven days in each person's home city. */
{
  const plus = (d, k) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
  const TOMORROW = plus(TODAY, 1);
  const FEST = (() => { try { return W.eval("(window.AUTO&&window.AUTO.fest)||[]"); } catch { return []; } })();
  const wantKeys = AUTOK || KIND === "keys", wantBig = KIND === "bignames" || (AUTOK && H >= 17 && H <= 20 && (SENT.bignames || "") < monday && DOW >= 2 && DOW <= 4);
  let homes = null; const home = async () => { if (homes) return homes; const { data: rows } = await db.from("state").select("user_id,data"); homes = new Map((rows || []).map(r => { const d = r.data || {}; const h = d.home || d.city; return [r.user_id, h === "zh" || h === "ge" ? h : "ge"]; })); return homes; };
  if (wantKeys) for (const f of FEST) for (const k of f.keys || []) {
    const when = k.d === TOMORROW && H >= 17 ? "eve" : k.d === TODAY && H >= 8 && H <= 11 ? "day" : null; if (!when) continue;
    const id = "key-" + f.id + "-" + k.d + "-" + when; if (SENT[id]) continue; mark(id);
    const hm = await home();
    const title = (when === "eve" ? "Tomorrow: " : "Today: ") + f.name + " · " + k.what;
    const body = (f.note || "Tickets tend to go fast.") + " Tap for details.";
    for (const s of subs.filter(s => s.weekly && (f.near || []).includes(hm.get(s.user_id) || "ge"))) await send(s, { title, body, url: "./#culture", tag: id });
  }
  if (wantBig) {
    if (AUTOK) mark("bignames");
    const hm = await home(); const CN = { ge: "Geneva", zh: "Zurich" };
    for (const c of ["ge", "zh"]) {
      const seenT = new Set();
      /* "2026-12-18": the first nights after this batch see every act of the new sources as new; skip those */
      const fresh = ALL.filter(e => e.tier === 1 && (e.city || "ge") === c && e.day >= TODAY && (e.seen || "") >= plus(TODAY, -7) && (e.seen || "") >= "2026-12-18")
        .filter(e => { const k = String(e.act || e.title).toLowerCase(); if (seenT.has(k)) return false; seenT.add(k); return true; })
        .sort((a, b) => (b.fans || 0) - (a.fans || 0));
      if (!fresh.length) continue;
      const names = fresh.slice(0, 3).map(e => e.act || e.titleEn || e.title);
      const body = names.join(" · ") + (fresh.length > 3 ? " and " + (fresh.length - 3) + " more" : "") + ". Book before they sell out.";
      for (const s of subs.filter(s => s.weekly && (hm.get(s.user_id) || "ge") === c)) await send(s, { title: "New big names in " + CN[c], body, url: "./#culture", tag: "bignames-" + c });
    }
  }
}
if (KIND === "check") { /* privacy-safe status: only whether things are set, never the values */
  const { data: rows } = await db.from("state").select("user_id,data,updated_at");
  for (const r of rows || []) { const d = r.data || {}, a = d.addr || {};
    console.log("::notice::user " + String(r.user_id).slice(0, 6) + "… home=" + (d.home || "-") + " likes=" + (d.likes || []).length + " addrGeneva=" + (a.ge ? (a.ge.ll ? "saved+located" : "saved, NOT located") : "none") + " addrZurich=" + (a.zh ? (a.zh.ll ? "saved+located" : "saved, NOT located") : "none") + " going=" + (d.going || []).length + " subs=" + subs.filter(s => s.user_id === r.user_id).length); }
}
console.log(KIND, "sent", sent, "removed", dropped, "subscriptions", subs.length);
process.exit(0);
