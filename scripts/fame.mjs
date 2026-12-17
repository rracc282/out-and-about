/* How well known is the act? (owner, 15 Dec: "so much crap or average stuff, what I want to see is mainstream
   stuff for which I'd need to buy tickets in advance")

   Each concert or show gets a tier:
     1 = big name   (book ahead: these sell out)
     2 = known      (solid mid-size act)
     3 = smaller    (fine on the night; only shown once it is within the next two weeks)

   Signals, best first:
     - Deezer's public artist search: fans of the headliner. Accepted only on an exact name match.
     - Wikipedia readers per month (en, fr, de; the highest), for comedians, musicals and shows
       that are not on Deezer. Accepted only when the article title is the name.
     - The hall: an act nobody can look up still counts as big in an arena.
   Never a big name, whatever the hall: tributes and cover shows, film-with-orchestra nights,
   children's and ice shows, club nights, quizzes and talks.

   Lookups are cached in data/fame.json (found: 30 days; not found: 7 days) and capped per run. */
import fs from "node:fs";

const FAME_F = new URL("../data/fame.json", import.meta.url);
const UA = { "user-agent": "OutAndAbout/1.0 (https://github.com/rracc282/out-and-about; bot@users.noreply.github.com)", accept: "application/json" };
const T1_FANS = 250000, T2_FANS = 25000;     /* Deezer fans */
const T1_WIKI = 15000, T2_WIKI = 2500;       /* Wikipedia readers a month */
const MAX_LOOKUPS = 450;

export const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").trim();

/* not the real act, or not a concert at all */
const TRIBUTE = /\btribute\b|\bhommage\b|\ba night of\b|\bthe music of\b|\bplays? (?:the )?(?:music|songs|hits)\b|\bsongs? of\b|mania\b|artig\b|\bfactory\b|\bbest of\b|\bvoix pour\b|\bexperience\b|\bcelebrat|\bthe (?:story|legend) of\b|\bforever\b.*\b(?:queen|abba|beatles|elvis|michael)|\bcover ?band\b|\bby [A-Z][a-z]+ [A-Z]|\bstahlzeit\b|\brevival\b|\bdays in a life\b|\bcrazy diamond\b|\bdark side of the moon\b|\btrue collins\b/i;
/* acts that no longer tour: a show under their name is a tribute */
const GONE = /^(?:the )?(?:abba gold|g[ée]n[ée]ration c[ée]line|pink floyd|queen|abba|beatles|johnny hallyday|michael jackson|elvis(?: presley)?|nirvana|led zeppelin|dire straits|the doors|doors|whitney houston|prince|david bowie|amy winehouse|tina turner|freddie mercury|bob marley|frank sinatra|ennio morricone|daft punk|c[ée]line dion|zzz)\b/i;
const FRANCHISE = /\b(?:star wars|game of thrones|house of the dragon|harry potter|lord of the rings|hobbit|pirates of the caribbean|marvel|pixar|disney|jurassic|james bond|007|studio ghibli|ghibli|outlander|zelda|final fantasy|demon hunters)\b/i;
const FILMCONCERT = /\b(?:in|en|im) (?:concert|konzert)\b|\bfilm in concert\b|\blive in concert\b|\bsymphon(?:ic|y) (?:experience|tribute)\b/i;
const FAMILY = /\bdisney\b|\bon ice\b|\bsur glace\b|\bauf eis\b|\bpaw patrol\b|\bpeppa\b|\bkinder\b|\benfants\b|\bkids?\b|\bfamil(?:y|le|ie)\b|\bplanet(?:e)?\b|\bplanète\b|\bbbc\b|\bholiday on ice\b|\bart on ice\b|\bcirque\b|\bzirkus\b|\bmagic\b|\bmagie\b|\bmagier\b/i;
const CLUB = /\bnye\b|\bnew years?\b|\bsilvester\b|\bnouvel[- ]an\b|\bparty\b|\bparties\b|\bklub\b|\bclubbing\b|\brave\b|\bdj\b|\bdisco\b|\b(?:19)?[6-9]0'?s\b|\b(?:2000|00)'?s\b|\bann[ée]es (?:19)?[6-9]0\b|\bsensations\b|\bü ?30\b|\bkaraoke\b|\btanz\b|\bsoir[ée]e\b/i;
const TALK = /\bquiz\b|\bim gespräch\b|\blesung\b|\bconf[ée]rence\b|\btalk\b|\blecture\b|\bpodium\b|\bvortrag\b|\bworkshop\b|\bmasterclass\b/i;
const GALA = /\bgala\b|\bvolksmusik|\bschlager(?:nacht|parade)\b|\brevue\b|\bmusikantenstadl\b/i;

/* halls by size */
const ARENA = /hallenstadion|geneva-arena|arena de gen|vaudoisearena|vaudoise ar[eé]na|stjakobshalle|st\. ?jakobshalle|swiss life arena|bossard arena|postfinance arena/i;
/* rooms of a few hundred: a famous act there is rare, a same-name mix-up is not */
const SMALL = /romandie|l'usine|usine\.ch|bierh[uü]beli|moods|\bexil\b|bogen f|dynamo|rote fabrik|\bplaza\b|alhambra|chat noir|\bzoo\b|\brez\b|\bptr\b|undertown|bad bonn|mascotte|helsinki|kauz|el lokal|ziegel oh lac|sedel|treibhaus|amr|sud des alpes|caves? |cave12|le bourg|chauder/i;
const OPERA = /opernhaus|grand th[eé][aâ]tre|\bgtg\b|tonhalle|victoria hall|kkl|th[eé][aâ]tre du l[eé]man/i;

/* the headliner, as a list of names to try (the cleanest first) */
export function headliners(title) {
  let t = String(title || "")
    .replace(/\s*\((?:[A-Z]{2,3}(?:[\/-][A-Z]{2,3})*|support|live|sold out|ausverkauft|complet|zusatz\w*|neues datum|new date)\)/gi, "")
    .replace(/[«»"“”„]/g, "")
    .replace(/^\s*\[[^\]]*\]\s*/, "")
    .replace(/\s*[+&]\s*(?:support|guests?|friends|special guests?)\b.*$/i, "")
    .replace(/\s+(?:with|avec|mit)\s+(?:support|guests?|special guests?)\b.*$/i, "")
    .trim();
  const cut = s => s
    .replace(/\b(?:19|20)\d\d\b.*$/, "")
    .replace(/\b(?:world |europe(?:an)? |farewell |anniversary |final |abschieds|jubil[äa]ums|the |la |die )?(?:tour(?:n[ée]e)?|tournee)\b.*$/i, "")
    .replace(/\b(?:live|en concert|in concert|im konzert|unplugged|acoustic|solo)\s*$/i, "")
    .replace(/[\s:–—\-|·,]+$/, "").trim();
  const out = [];
  const add = s => { s = cut(s); if (s.length >= 2 && s.length <= 60 && !out.includes(s)) out.push(s); };
  add(t);
  const first = t.split(/\s+(?:[–—|·]|-|\+|x|vs\.?|feat\.?|ft\.?|featuring|w\/|presents|präsentiert|pr[ée]sente)\s+|:\s+|,\s+/i)[0];
  add(first);
  /* "Sonata Arctica · Rage": also the first of a double bill joined by "&" when the whole failed */
  const amp = first.split(/\s+(?:&|and|und|et)\s+/i)[0]; if (amp !== first && amp.length >= 4) add(amp);
  /* "Jimmy Carr Laughs funny": a person's name is usually the first two words */
  const w = first.split(/\s+/); if (w.length >= 3 && /^[A-ZÀ-Ý]/.test(w[0]) && /^[A-ZÀ-Ý]/.test(w[1])) add(w.slice(0, 2).join(" "));
  return out;
}

export function kindOf(e) {
  const t = String(e.title || "") + " " + String(e.titleEn || "");
  if (TALK.test(t)) return "talk";
  if (CLUB.test(t) || /party/i.test(e.kind || "")) return "club";
  if (FILMCONCERT.test(t) || FRANCHISE.test(t)) return "film";
  if (FAMILY.test(t)) return "family";
  if (TRIBUTE.test(t) || headliners(e.title).slice(0, 1).some(n => GONE.test(n) && GONE.exec(n)[0].length >= n.replace(/'s\b.*$/i, "").length - 1)) return "tribute";
  if (GALA.test(t)) return "gala";
  return "act";
}

async function getJson(url) {
  const c = new AbortController(); const tm = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(url, { headers: UA, signal: c.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(tm); }
}
const pause = ms => new Promise(z => setTimeout(z, ms));

async function deezer(name) {
  const j = await getJson("https://api.deezer.com/search/artist?limit=8&q=" + encodeURIComponent(name));
  if (!j || !Array.isArray(j.data)) return undefined;  /* failed: try again another night */
  const want = fold(name);
  const hits = j.data.filter(a => fold(a.name) === want).map(a => +a.nb_fan || 0).sort((a, b) => b - a);
  if (!hits.length) return null;
  /* two artists with the same name ("Airbag" the Argentine band and the Norwegian one): the bigger one
     may not be the one playing here, so say so */
  return { f: hits[0], amb: hits.length > 1 && hits[1] >= T2_FANS };
}

const ym = d => d.toISOString().slice(0, 7).replace("-", "") + "01";
async function wiki(name) {
  const want = fold(name); let best = null, failed = 0;
  const end = new Date(); end.setUTCDate(1); const start = new Date(end); start.setUTCMonth(start.getUTCMonth() - 3);
  for (const lang of ["en", "fr", "de"]) {
    const s = await getJson(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=${encodeURIComponent(name)}`);
    if (!s) { failed++; continue; }
    /* a one-word name ("Airbag", "Stress") also names a thing: only an article about a person or band counts */
    const PERSON = /band|singer|musician|rapper|comedian|group|duo|artist|groupe|chanteu|musicien|humoriste|rappeur|s[äa]nger|musiker|komiker|kabarettist|rapper/i;
    const one = !/\s/.test(want);
    const hit = ((s.query || {}).search || []).map(x => x.title).find(ti => { const par = (ti.match(/\(([^)]*)\)\s*$/) || [])[1];
      return fold(ti.replace(/\s*\([^)]*\)\s*$/, "")) === want && (!one || (par && PERSON.test(par))); });
    if (!hit) continue;
    const v = await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${lang}.wikipedia/all-access/user/${encodeURIComponent(hit.replace(/ /g, "_"))}/monthly/${ym(start)}/${ym(end)}`);
    const items = (v && v.items) || []; if (!items.length) continue;
    const avg = Math.round(items.reduce((a, x) => a + x.views, 0) / items.length);
    best = Math.max(best || 0, avg);
    await pause(100);
  }
  return failed === 3 ? undefined : best;
}

/* tier from the two numbers; null when nothing was found */
function tierOf(rec) {
  if (!rec) return null;
  /* an ambiguous name counts on Deezer only as far as Wikipedia backs it up */
  const d = rec.amb ? Math.min(rec.d || 0, (rec.w || 0) >= T1_WIKI ? Infinity : (rec.w || 0) >= T2_WIKI ? T1_FANS - 1 : T2_FANS - 1) : rec.d, w = rec.w;
  if ((d || 0) >= T1_FANS || (w || 0) >= T1_WIKI) return 1;
  if ((d || 0) >= T2_FANS || (w || 0) >= T2_WIKI) return 2;
  if (d != null || w != null) return 3;
  return null;
}

export async function rateActs(events, { today, report, isConcert }) {
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(FAME_F, "utf8")); } catch {}
  const age = d => (Date.parse(today) - Date.parse(d || "2000-01-01")) / 864e5;
  const fresh = r => r && r.at && age(r.at) < ((r.d != null || r.w != null) ? 30 : 7);
  let looked = 0; const stats = { 1: 0, 2: 0, 3: 0, byHall: 0, notFound: 0, excluded: 0 }; const sample = [];
  /* soonest first, so a busy night never leaves next week's gigs unrated */
  const list = events.filter(isConcert).sort((a, b) => String(a.day).localeCompare(String(b.day)));
  for (const e of list) {
    const k = kindOf(e);
    const place = String(e.place || "") + " " + String(e.url || "");
    if (k !== "act") {
      /* tributes, film concerts and family shows in an arena are still well attended, but they are not "big names" */
      e.tier = k === "film" || k === "family" || k === "gala" ? (ARENA.test(place) || OPERA.test(place) ? 2 : 3) : 3;
      e.tk = k; stats.excluded++; stats[e.tier]++; continue;
    }
    /* every name is tried and the best one counts ("Orden Ogan + Ensiferum" is as big as Ensiferum) */
    let rec = null, used = "", tried = false;
    for (const n of headliners(e.title)) {
      const key = fold(n); if (key.length < 2) continue;
      let r = cache[key];
      if (!fresh(r) && looked < MAX_LOOKUPS) {
        looked++;
        const d = await deezer(n); await pause(150);
        let w = null;
        if (d == null || d.f < T1_FANS || d.amb) { w = await wiki(n); } else w = undefined; /* keep the old reader count */
        if (d === undefined && w === undefined) { continue; } /* both services down: leave the old record */
        const dz = d === undefined ? (r ? { f: r.d, amb: r.amb } : null) : d;
        r = cache[key] = { n, d: dz ? dz.f ?? null : null, w: w === undefined ? (r && r.w) ?? null : w, at: today };
        if (dz && dz.amb) r.amb = 1;
      }
      if (r && fresh(r)) tried = true;
      if (r && tierOf(r) != null && (!rec || tierOf(r) < tierOf(rec))) { rec = r; used = n; tried = true; }
    }
    let t = tierOf(rec);
    /* not rated tonight (lookup cap reached, or both services down): never dropped for it; the hall decides
       if it can, otherwise the act waits as "unrated" (shown with the known acts) until a later night rates it */
    if (t == null && !tried) { stats.unrated = (stats.unrated || 0) + 1; e.tier = ARENA.test(place) || OPERA.test(place) ? 2 : null; if (e.tier) stats[e.tier]++; continue; }
    if (t == null) { stats.notFound++; t = ARENA.test(place) || OPERA.test(place) ? 2 : 3; if (t < 3) stats.byHall++; }
    /* filling an arena says more than the numbers; but an act almost nobody follows (a tribute under a pun name,
       "Goldmen") does not become known by booking a big room */
    /* owner, 15 Dec ("a lot of unknown crap" in Zurich): a big room alone never makes a big name; it can only lift
       a smaller act to "known" */
    else if (t === 3 && ARENA.test(place) && ((rec.d || 0) >= 1000 || (rec.w || 0) >= 500)) t = 2;
    else if (t === 1 && SMALL.test(place)) t = 2;
    e.tier = t; if (rec) { if (rec.d) e.fans = rec.d; if (rec.w) e.wiki = rec.w; e.act = used; }
    stats[t]++;
    if (sample.length < 60 && e.p === "big") sample.push(`${t} · ${e.title} → ${used || "?"} (${rec ? (rec.d ?? "-") + " fans / " + (rec.w ?? "-") + " wiki" : "no match"})`);
  }
  /* keep the cache small: forget acts not seen for 120 days */
  for (const k in cache) if (age(cache[k].at) > 120) delete cache[k];
  try { fs.writeFileSync(FAME_F, JSON.stringify(cache, null, 0) + "\n"); } catch {}
  if (report) report.fame = { lookups: looked, ...stats, sample };
  return events;
}
