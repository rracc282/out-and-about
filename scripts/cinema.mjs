/* Cinema collector (free, runs nightly on GitHub). Writes cine.js: window.CINE = { at, cinemas, films, links }.
   Kept (owner, 9 Dec): films in their original language, if that is English or if they are subtitled; dubbed
   screenings and local films without English subtitles (French in Geneva, German in Zurich) are left out.
   Each screening carries the spoken language ("en", "es", "ja"…, "ov" when only "original version" is known)
   and its subtitles ("fr,de"), so the app can filter by language.
   Sources: Pathé Balexert (API), Les Scala / Le City / Le Nord-Sud, Cinémas du Grütli (Geneva);
            Arena Sihlcity, Riffraff / Houdini (Zurich). Other cinemas are listed as links to their own programme. */
import fs from "node:fs";
const root = new URL("../", import.meta.url);
const UA = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "accept-language": "en,fr;q=0.8,de;q=0.7" };
export let get = async (u, json) => { try { const r = await fetch(u, { headers: UA, redirect: "follow" }); if (!r.ok) return null; return json ? await r.json() : await r.text(); } catch { return null; } };
export function setGet(f) { get = f; }
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const tz = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zurich" }));
/* 14 days (was 8): cinemas publish the new Wed–Tue week on Monday/Tuesday and some sell further ahead,
   so whatever is already out for next week is picked up too. */
const DAYS = [...Array(14)].map((_, i) => { const d = new Date(tz); d.setDate(d.getDate() + i); return iso(d); });
const ent = s => String(s || "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "’").replace(/&quot;/g, '"').replace(/&eacute;/g, "é").replace(/&egrave;/g, "è").replace(/&[a-z]+;/g, " ");
const txt = s => ent(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const EN_COUNTRY = /^(etats-unis|états-unis|usa|royaume-uni|grande-bretagne|grossbritannien|vereinigtes königreich|vereinigte staaten|irlande|irland|australie|australien|nouvelle-zélande|neuseeland|canada|kanada|uk|united states|united kingdom|ireland|australia|new zealand)$/i;
const GENRE = { "action": "Action", "aventure": "Adventure", "abenteuer": "Adventure", "animation": "Animation", "biographie": "Biopic", "biografie": "Biopic", "comédie": "Comedy", "komödie": "Comedy", "comédie dramatique": "Comedy drama", "tragikomödie": "Comedy drama", "documentaire": "Documentary", "dokumentation": "Documentary", "dokumentarfilm": "Documentary", "drame": "Drama", "drama": "Drama", "fantastique": "Fantasy", "fantasy": "Fantasy", "horreur": "Horror", "horror": "Horror", "policier": "Crime", "krimi": "Crime", "romance": "Romance", "liebesfilm": "Romance", "science-fiction": "Sci-fi", "sci-fi": "Sci-fi", "thriller": "Thriller", "famille": "Family", "familie": "Family", "familienfilm": "Family", "musical": "Musical", "musique": "Music film", "musik": "Music film", "historique": "Period drama", "historie": "Period drama", "guerre": "War", "kriegsfilm": "War", "western": "Western", "mystery": "Mystery", "court métrage": "Shorts", "kurzfilm": "Shorts", "opéra": "Opera", "oper": "Opera" };
/* the spoken language, from what a cinema writes: a language name (French or German), a Swiss code ("Sp/d/f"),
   or failing that the film's first country */
const LNAME = [[/^(anglais|englisch\w*|english|e|en|engl)$/, "en"], [/^(espagnol|spanisch\w*|spanish|sp|span|esp|castillan)$/, "es"], [/^(italien|italienisch\w*|italian|i|it|ital)$/, "it"],
  [/^(français|francais|französisch\w*|french|f|fr|franz)$/, "fr"], [/^(allemand|deutsch\w*|german|d|de|dt|schweizerdeutsch\w*|dial|schwdt|mundart)$/, "de"], [/^(japonais|japanisch\w*|japanese|jap|ja)$/, "ja"],
  [/^(coréen|koreen|koreanisch\w*|korean|kor|ko)$/, "ko"], [/^(portugais|portugiesisch\w*|portuguese|port|pt|brasilianisch\w*)$/, "pt"], [/^(chinois|mandarin|cantonais|chinesisch\w*|kantonesisch\w*|chinese|chin|mand|kant|zh)$/, "zh"],
  [/^(russe|russisch\w*|russian|russ|ru)$/, "ru"], [/^(arabe|arabisch\w*|arabic|arab|ar)$/, "ar"], [/^(persan|farsi|persisch\w*|persian|pers|fa)$/, "fa"], [/^(turc|türkisch\w*|turkish|türk|turk|tr)$/, "tr"],
  [/^(hindi|hi)$/, "hi"], [/^(tamoul|tamil)$/, "ta"], [/^(telugu)$/, "te"], [/^(polonais|polnisch\w*|polish|pol|pl)$/, "pl"], [/^(suédois|schwedisch\w*|swedish|schw|sv)$/, "sv"], [/^(danois|dänisch\w*|danish|dän|da)$/, "da"],
  [/^(norvégien|norwegisch\w*|norwegian|norw|no)$/, "no"], [/^(néerlandais|niederländisch\w*|holländisch\w*|dutch|holl|nl)$/, "nl"], [/^(grec|griechisch\w*|greek|griech|el)$/, "el"], [/^(hébreu|hebräisch\w*|hebrew|hebr|he)$/, "he"],
  [/^(ukrainien|ukrainisch\w*|ukrainian|ukr|uk)$/, "uk"], [/^(roumain|rumänisch\w*|romanian|rum|ro)$/, "ro"], [/^(hongrois|ungarisch\w*|hungarian|ung|hu)$/, "hu"], [/^(tchèque|tschechisch\w*|czech|tsch|cs)$/, "cs"],
  [/^(finnois|finnisch\w*|finnish|finn|fi)$/, "fi"], [/^(islandais|isländisch\w*|icelandic|isl|is)$/, "is"], [/^(catalan|katalanisch\w*)$/, "ca"], [/^(thaï|thai)$/, "th"], [/^(vietnamien|vietnamesisch\w*|vietnamese)$/, "vi"]];
const langOf = n => { n = String(n || "").toLowerCase().replace(/\.$/, "").trim(); for (const [re, c] of LNAME) if (re.test(n)) return c; return ""; };
const CTRY = [[/espagne|spanien|spain|argentin|mexi|chili|chile|colombi|kolumbien|pérou|peru|cuba|kuba|uruguay|venezuela|bolivi|ecuador|équateur/, "es"], [/italie|italien|italy/, "it"], [/japon|japan/, "ja"],
  [/corée|korea/, "ko"], [/brésil|brasilien|brazil|portugal/, "pt"], [/chine|china|taïwan|taiwan|hong kong|hongkong/, "zh"], [/^(allemagne|deutschland|germany|autriche|österreich|austria)/, "de"], [/^(france|frankreich)/, "fr"],
  [/iran/, "fa"], [/inde\b|indien|india/, "hi"], [/russie|russland|russia/, "ru"], [/turquie|türkei|turkey/, "tr"], [/pologne|polen|poland/, "pl"], [/suède|schweden|sweden/, "sv"], [/danemark|dänemark|denmark/, "da"],
  [/norvège|norwegen|norway/, "no"], [/pays-bas|niederlande|netherlands/, "nl"], [/grèce|griechenland|greece/, "el"], [/israël|israel/, "he"], [/ukraine/, "uk"], [/roumanie|rumänien|romania/, "ro"], [/hongrie|ungarn|hungary/, "hu"],
  [/tchéqu|tschechi|czech/, "cs"], [/finlande|finnland|finland/, "fi"], [/islande|island\b|iceland/, "is"], [/liban|libanon|lebanon|égypte|ägypten|egypt|maroc|marokko|morocco|tunisie|tunesien|tunisia|algérie|algerien|algeria|syrie|syrien|syria|palestin|jordan|irak|iraq|arabie|saudi/, "ar"]];
const langOfCountry = c => { c = String(c || "").toLowerCase().trim(); if (EN_COUNTRY.test(c)) return "en"; for (const [re, l] of CTRY) if (re.test(c)) return l; return ""; };
/* subtitles as codes: "FR, DE" / "deutschen und französischen" / ["de","fr"] → "fr,de" */
const subsOf = x => { const t = [].concat(x || []).join(" ").toLowerCase(); if (/pas de sous|aucun|keine|^\s*(non|none|nein|-)\s*$/.test(t)) return "";
  return [...new Set(t.replace(/\bangl\b\.?/g, "anglais").replace(/\ben (?=fran|angl|allem|ital|espa)/g, "").split(/[\s,/+;-]+/).filter(w => w && !/^(und|et|and|mit|avec|untertiteln?|sous-titres?|sous-titrée?s?|st)$/.test(w)).map(langOf).filter(Boolean))].sort().join(","); };
const genreEn = g => { const k = String(g || "").split(/[,/]/)[0].trim().toLowerCase(); return GENRE[k] || (k ? k[0].toUpperCase() + k.slice(1) : ""); };

const cinemas = {}, films = new Map(), report = {};
const C = (id, n, city, q, url, ll) => { cinemas[id] = { n, c: city, q, u: url, ll: ll || null }; };
C("pathe-balexert", "Pathé Balexert", "ge", "Avenue Louis-Casaï 27, Genève", "https://www.pathe.ch/fr/cinemas/cinema-pathe-balexert", [46.2196, 6.1104]);
C("scala", "Les Scala", "ge", "Rue des Eaux-Vives 23, Genève", "https://les-scala.ch/fr/a-l-affiche", [46.2027, 6.1563]);
C("city", "Le City", "ge", "Place des Eaux-Vives, Genève", "https://les-scala.ch/fr/a-l-affiche", [46.2035, 6.1585]);
C("nord-sud", "Le Nord-Sud", "ge", "Rue de la Servette 78, Genève", "https://les-scala.ch/fr/a-l-affiche", [46.2149, 6.1335]);
C("grutli", "Cinémas du Grütli", "ge", "Rue du Général-Dufour 16, Genève", "https://www.cinemas-du-grutli.ch/programme", [46.2006, 6.1427]);
C("arena-sihlcity", "Arena Sihlcity", "zh", "Kalanderplatz 1, Zürich", "https://www.arena.ch/de/sihlcity/programm", [47.3587, 8.5235]);
C("riffraff", "Riffraff", "zh", "Neugasse 57, Zürich", "https://www.riffraff-houdini.ch/de-ch/programm.html", [47.3828, 8.5293]);
C("houdini", "Houdini", "zh", "Badenerstrasse 173, Zürich", "https://www.riffraff-houdini.ch/de-ch/programm.html", [47.3746, 8.5203]);
C("filmpodium", "Filmpodium", "zh", "Nüschelerstrasse 11, Zürich", "https://www.filmpodium.ch/programm-nach-datum", [47.3736, 8.5340]);
const links = [
  { n: "Cinélux", c: "ge", u: "https://www.cinelux.ch/" },
  { n: "Cinéma Bio (Carouge)", c: "ge", u: "https://www.cinema-bio.ch/programme" },
  { n: "blue Cinema Abaton", c: "zh", u: "https://www.bluecinema.ch/en/cinemas/abaton-zuerich" },
  { n: "blue Cinema Corso", c: "zh", u: "https://www.bluecinema.ch/en/cinemas/corso-zuerich" },
  { n: "blue Cinema Capitol", c: "zh", u: "https://www.bluecinema.ch/en/cinemas/capitol-zuerich" },
  { n: "Arthouse (Le Paris, Movie, Piccadilly, Uto)", c: "zh", u: "https://www.arthouse.ch/" },
  { n: "Kosmos", c: "zh", u: "https://www.kosmos.ch/" },
  { n: "Xenix", c: "zh", u: "https://www.xenix.ch/" },
];

/* add one screening. lang: the spoken language code, "ov" = original version of unknown language,
   "vo?" = original version without subtitles (kept only if it turns out to be English); subs: "fr,de" */
const PAGE = {}; /* norm title -> a cinema's own page for the film, read for a synopsis when no listing gave one */
const LANG = {}; /* norm title -> spoken language code (or "other"): what a source says about the original language */
const know = (t, l) => { const k = norm(t); if (k && l && !LANG[k]) LANG[k] = l; };
function add(f, cin, day, time, lang, book, country, subs) {
  if (!lang || !DAYS.includes(day) || !/^\d\d:\d\d$/.test(time)) return;
  const key = norm(f.t); if (!key) return;
  let F = films.get(key);
  if (!F) { F = { t: f.t, k: "", m: 0, d: "", de: "", shows: [] }; films.set(key, F); }
  if (!F.k && f.k) F.k = f.k; if (!F.m && f.m) F.m = f.m;
  if (f.dEn && !F.d) F.d = f.dEn; if (f.d && !F.de) F.de = f.d;
  if (f.y && !F.y) F.y = f.y;
  if (!F.shows.some(s => s[0] === cin && s[1] === day && s[2] === time)) F.shows.push([cin, day, time, lang, book || cinemas[cin].u, country || "", subs || ""]);
  report[cin] = (report[cin] || 0) + 1;
}

/* ---- Pathé Balexert (JSON API) ---- */
async function pathe() {
  const cin = "pathe-balexert", base = "https://www.pathe.ch/api";
  const b = await get(`${base}/cinema/cinema-pathe-balexert/shows?language=en`, true); if (!b || !b.shows) { report[cin + "!"] = "no data"; return; }
  /* a showtime is { version: "sub-fr" | "it-sub-fr" | "en-sub-de-fr" | "fr" | "it", tags: ["Anglais"…] }: "…sub-xx" is
     spoken audio (or the tag's language) with those subtitles; a bare language is audio without subtitles */
  const tagLang = tags => { for (const t of tags || []) { const l = langOf(t); if (l) return l; } return ""; };
  const pick = (v, tags) => { const ol = tagLang(tags); const m = String(v || "").match(/^(?:([a-z]{2})-)?sub-(.+)$/); /* "sub-fr", "it-sub-fr", "en-sub-de-fr" */
    if (m) return { lang: m[1] || ol || "ov", sb: subsOf(m[2].split("-")) }; if (v === "en" || (ol === "en" && v === "vo")) return { lang: "en", sb: "" }; return null; };
  for (const [slug, s] of Object.entries(b.shows)) {
    const want = Object.entries(s.days || {}).filter(([d]) => DAYS.includes(d)).filter(([, x]) => (x.versions || []).some(v => pick(v, x.tags)));
    if (!want.length) continue;
    const info = await get(`${base}/show/${slug}?language=en`, true); if (!info || info.isMovie === false) continue;
    const f = { t: info.title, k: (info.genres || [])[0] || "", m: info.duration || 0, dEn: info.synopsis || "" };
    for (const [d, x] of want) {
      const st = await get(`${base}/show/${slug}/showtimes/cinema-pathe-balexert/${d}?language=en`, true) || [];
      for (const s2 of st) { const p = pick(s2.version, s2.tags); if (p) { if (p.lang !== "ov") know(f.t, p.lang); add(f, cin, s2.time.slice(0, 10), s2.time.slice(11, 16), p.lang, s2.refCmd, "", p.sb); } }
    }
  }
}

/* ---- Les Scala / Le City / Le Nord-Sud (one page per day) ---- */
const SCALA = { "les scala": "scala", "le city": "city", "le nord-sud": "nord-sud", "le nord sud": "nord-sud" };
async function scala() {
  for (const d of DAYS) {
    const h = await get(`https://les-scala.ch/fr/a-l-affiche?dDate=${d}`); if (!h) continue;
    for (const blk of h.split('<div class="container_liste"').slice(1)) {
      const t = txt((blk.match(/<h2><a[^>]*>([\s\S]*?)<\/a><\/h2>/) || [])[1]); if (!t) continue;
      const fl = (blk.match(/<h2><a[^>]*href="([^"]+)"/) || [])[1]; if (fl && !PAGE[norm(t)]) PAGE[norm(t)] = new URL(ent(fl), "https://les-scala.ch/").href;
      const du = txt((blk.match(/film_duree">([^<]*)/) || [])[1]).split("/").map(x => x.trim());
      const country = (du[2] || "").split(",")[0].trim();
      const hm = (du[1] || "").match(/(\d)h(\d\d)/); const f = { t, k: genreEn(du[0]), m: hm ? +hm[1] * 60 + +hm[2] : 0 };
      for (const cb of blk.split('class="tab_liste_film_titre"').slice(1)) {
        const cn = txt((cb.match(/class="liste_cinema_titre"[^>]*>([^<]*)/) || [])[1]).toLowerCase(); const cin = SCALA[cn]; if (!cin) continue;
        const part = (cb.split('class="tab_liste_film_date">')[1] || "").split("</div>")[0];
        let ver = "", subs = "";
        for (const m of part.matchAll(/bullet_version">([^<]*)<|alt="\s*Sous-titres\s*:\s*([^"]*)"|href="([^"]*ticketack[^"]*\/(\d{12})\d*)"[^>]*>(\d{1,2})h(\d\d)/g)) {
          if (m[1] != null) { ver = m[1].trim(); subs = ""; }
          else if (m[2] != null) subs = m[2];
          else {
            /* VF is French audio (a French film or a dub): only with English subtitles, and then it is French */
            const sb = subsOf(subs);
            const lang = ver === "VO" ? (sb ? "ov" : "vo?") : /\ben\b/.test(sb) ? "fr" : null;
            const day = m[4].slice(0, 4) + "-" + m[4].slice(4, 6) + "-" + m[4].slice(6, 8);
            add(f, cin, day, pad(m[5]) + ":" + m[6], lang, m[3], country, sb);
          }
        }
      }
    }
  }
}

/* ---- Cinémas du Grütli (programme + film pages for languages) ---- */
async function grutli() {
  const h = await get("https://www.cinemas-du-grutli.ch/programme"); if (!h) { report["grutli!"] = "no data"; return; }
  const meta = {};
  for (const w of h.split('class="views-rows-wrapper"').slice(1)) {
    const link = (w.match(/href="(https:\/\/www\.cinemas-du-grutli\.ch\/films\/[^"]+)"/) || [])[1]; if (!link) continue;
    const t = txt((w.match(/<h3 class="font1">([\s\S]*?)<\/h3>/) || [])[1]); if (!t) continue;
    if (!meta[link]) {
      const p = await get(link) || ""; const pt = txt(p.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ""));
      const fld = k => ((pt.match(new RegExp(k + "\\s+(.{1,80}?)\\s+(?:Version|Sous-titres|Support|Pays|Année|Genre|Durée|Scénario|Langue du film)\\b")) || [])[1] || "").trim();
      const syn = ((p.match(/Synopsis[\s\S]*?<p>([\s\S]*?)<\/p>\s*<p>([\s\S]*?)<\/p>/) || []).slice(1).map(txt).filter(x => !/séance spéciale/i.test(x) && x.length > 30 && !/^(t\s*)?\+?\d[\d\s.]{6,}$/i.test(x)).join(" ")).slice(0, 400);
      meta[link] = { lang: fld("Langue du film"), ver: fld("Version"), subs: fld("Sous-titres"), k: genreEn(fld("Genre")), m: +(fld("Durée").match(/\d+/) || [0])[0], d: syn };
    }
    const M = meta[link];
    const ol = langOf(String(M.lang).split(/[,/ ]/)[0]); if (ol) know(t, ol);
    const sb = subsOf(M.subs), vo = !M.ver || /^vo/i.test(M.ver);
    const lang = !vo ? (/\ben\b/.test(sb) ? "fr" : null) : sb ? (ol || "ov") : ol === "en" ? "en" : null;
    for (const s of w.matchAll(/href="([^"]*)"[^>]*>\s*<span class="date-display-single"[^>]*content="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/g)) add({ t, k: M.k, m: M.m, d: M.d }, "grutli", s[2], s[3], lang, s[1], "", sb);
  }
}

/* ---- Arena Sihlcity (one page per day) ---- */
async function arena() {
  for (const d of DAYS) {
    const h = await get(`https://www.arena.ch/de/sihlcity/programm/tickets-kaufen?StartDate=${d.replace(/-/g, "")}`); if (!h) continue;
    for (const blk of h.split('class="movie-block movie-day"').slice(1)) {
      const tm = blk.match(/class="movie-title"><a href="([^"]*)">([\s\S]*?)<\/a>/); if (!tm) continue;
      const ot = txt((blk.match(/Originaltitel:\s*<i>([\s\S]*?)<\/i>/) || [])[1]);
      const info = txt((blk.match(/class="movie-info">([\s\S]*?)<\/p>/) || [])[1]);
      const f = { t: ot || txt(tm[2]), k: genreEn((info.match(/\|\s*([A-Za-zÄÖÜäöü\- ,]+?)\s*\|/) || [])[1] || ""), m: +(info.match(/(\d+)\s*Min/) || [0, 0])[1], d: txt((blk.match(/class="movie-oneline">([\s\S]*?)<\/p>/) || [])[1]) };
      for (const sc of blk.split('class="schedule-container"').slice(1)) {
        const tip = (sc.match(/uk-tooltip="title:\s*([^;"]*)/) || [])[1] || "";
        /* "Spanische Version mit deutschen und französischen Untertiteln", "Englische Version", "Deutsche Version" */
        /* the German dub ("Deutsche Version") is usually listed first, so only subtitled or English versions say what the
           original language is; "Originalversion mit englischen Untertiteln" has no language name at all */
        const vm = tip.match(/^\s*(?:(\S+) )?(?:Original)?version(?: mit (.*?) Untertiteln)?/i);
        const ol = vm ? (vm[1] ? langOf(vm[1].replace(/^originale?/i, "")) : "") : ""; const sb = vm ? subsOf(vm[2]) : "";
        const lang = !vm ? null : ol === "en" ? "en" : sb ? (ol || "ov") : null;
        if (lang && lang !== "ov") know(f.t, lang);
        for (const t of sc.matchAll(/uk-text-large">(\d\d:\d\d)</g)) add(f, "arena-sihlcity", d, t[1], lang, tm[1], "", sb);
      }
    }
  }
}

/* ---- Riffraff / Houdini (film pages carry schema.org ScreeningEvents) ---- */
async function riffraff() {
  const h = await get("https://www.riffraff-houdini.ch/de-ch/programm.html"); if (!h) { report["riffraff!"] = "no data"; return; }
  const pages = [...new Set([...h.matchAll(/href="(\/de-ch\/film\/[^"#?]+\.html)"/g)].map(m => m[1]))];
  for (const p of pages) {
    const x = await get("https://www.riffraff-houdini.ch" + p); if (!x) continue;
    const lds = [...x.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
    const mv = lds.find(j => j["@type"] === "Movie"); if (!mv) continue;
    const dur = String(mv.duration || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?/) || [];
    const country = String((mv.countryOfOrigin || [])[0] || "");
    const f = { t: ent(mv.name), k: genreEn((mv.genre || [])[0]), m: (+dur[1] || 0) * 60 + (+dur[2] || 0), d: ent(mv.description || "") };
    for (const s of lds.filter(j => j["@type"] === "ScreeningEvent")) {
      const subs = [].concat(s.subtitleLanguage || []), il = String(s.inLanguage || "").toLowerCase();
      const ol = il === "ov" || /^(mul|und|zxx)$/.test(il) ? "" : il === "gsw" ? "de" : langOf(il) || (il && il.length <= 3 ? il : ""); const sb = subsOf(subs);
      if (ol && ol !== "de") know(f.t, ol);
      const lang = ol === "en" ? "en" : il === "ov" || (ol && ol !== "de") || /\ben\b/.test(sb) ? (sb ? (ol || "ov") : "vo?") : null;
      const loc = String((s.location || {}).name || ""); const cin = /houdini/i.test(loc) ? "houdini" : "riffraff";
      const sd = String(s.startDate || ""); add(f, cin, sd.slice(0, 10), sd.slice(11, 16), lang, s.url || s.offers?.url, country, sb);
    }
  }
}

/* ---- Filmpodium (the A–Z page carries the language, the by-date page the times) ----
   Language is in Swiss notation: what is spoken comes before the first slash, the subtitles after.
   "E/d" is spoken English with German subtitles, "Jap/d/e" is Japanese with German and English
   subtitles, "F/d" has no English at all and is skipped. */
const FP_EN = /^(e|en|engl|englisch|english)\.?$/i;
function fpLang(code) {
  /* subtitle lists appear both as "Jap/d/e" and as "Jap/d,e" */
  const p = String(code || "").split(/[/,]/).map(x => x.trim().replace(/\.$/, "")).filter(Boolean);
  if (!p.length) return null;
  const ol = langOf(p[0]) || "ov", sb = subsOf(p.slice(1));
  if (ol === "en") return { lang: "en", sb };
  return sb ? { lang: ol, sb } : null;
}
async function filmpodium() {
  const base = "https://www.filmpodium.ch", cin = "filmpodium";
  const az = await get(base + "/programm-a-bis-z"); if (!az) { report[cin + "!"] = "no a-z page"; return; }
  const meta = {};
  for (const blk of az.split('class="byMovie-filmtitle"').slice(1)) {
    const head = blk.slice(0, 1500);
    const m = head.match(/href="(\/film\/\d+\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!m) continue;
    /* language and running time are read separately: a missing or reformatted running time must
       not cost us the language, which is the only thing that decides whether we keep the film */
    const lm = head.match(/>\s*([A-Za-zÄÖÜäöüéè.]{1,8}(?:\s*[/,]\s*[A-Za-zÄÖÜäöüéè.]{1,8})+)\s*(?:[,.]|<|\d)/);
    const mm = head.match(/(\d{2,3})\s*min\b/i);
    const cy = head.match(/class="onlydesktop">\s*([^<]*?)\s*((?:19|20)\d\d)\s*</);
    meta[m[1]] = { t: txt(m[2]), lang: lm ? lm[1] : "", m: mm ? +mm[1] : 0,
      country: cy ? txt(cy[1]) : "", y: cy ? +cy[2] : 0 };
  }
  /* a zero-film parse means the markup moved, which otherwise looks exactly like "no English films" */
  report["filmpodium.listed"] = Object.keys(meta).length;
  if (!Object.keys(meta).length) { report["filmpodium!"] = "a-z page parsed 0 films — markup changed?"; return; }
  const day = await get(base + "/programm-nach-datum"); if (!day) { report[cin + "!"] = "no date page"; return; }
  const want = new Map();
  for (const f of day.split("<form action=").slice(1)) {
    const fu = (f.match(/^"(\/film\/\d+\/[^"]+)"/) || [])[1]; if (!fu) continue;
    const st = (f.match(/value="(\d{12})"\s+name="showtime"/) || [])[1]; if (!st) continue;
    const info = meta[fu]; if (!info) continue;
    const fl = fpLang(info.lang); if (!fl) continue; const lang = fl.lang;
    const d = st.slice(0, 4) + "-" + st.slice(4, 6) + "-" + st.slice(6, 8), tm = st.slice(8, 10) + ":" + st.slice(10, 12);
    if (!DAYS.includes(d)) continue;
    const book = (f.match(/href="(https:\/\/www\.advance-ticket\.ch\/[^"]+)"/) || [])[1] || "";
    want.set(fu + "|" + d + "|" + tm, { fu, info, lang, sb: fl.sb, d, tm, book });
  }
  /* one page per film we keep, for the synopsis */
  const desc = {};
  for (const fu of [...new Set([...want.values()].map(x => x.fu))].slice(0, 25)) {
    const p = await get(base + fu); if (!p) continue;
    const og = (p.match(/<meta[^>]+property="og:description"[^>]*content="([^"]*)"/) || [])[1]
      || (p.match(/<meta[^>]+name="description"[^>]*content="([^"]*)"/) || [])[1] || "";
    desc[fu] = txt(og).replace(/^[“”"'\s]+|[“”"'\s]+$/g, "").slice(0, 400);
    /* some film pages carry only the cinema's phone number ("T +41 22 …") as their description */
    if (desc[fu].length < 40 || /^(t\s*)?\+?\d[\d\s.]{6,}$/i.test(desc[fu])) desc[fu] = "";
  }
  for (const x of want.values()) {
    const f = { t: x.info.t, k: "", m: x.info.m, d: desc[x.fu] || "", y: x.info.y };
    add(f, cin, x.d, x.tm, x.lang, x.book || (base + x.fu), x.info.country, x.sb);
  }
}

/* ---- English descriptions: translate German/French ones (free MyMemory, cached) ---- */
let TR = {}; try { TR = JSON.parse(fs.readFileSync(new URL("data/cine-tr.json", root), "utf8")); } catch {}
async function toEn(t, lang) {
  t = String(t || "").trim().slice(0, 450); if (!t) return ""; const key = lang + ":" + t; if (key in TR) return TR[key];
  const j = await get(`https://api.mymemory.translated.net/get?langpair=${lang}|en&de=bot%40users.noreply.github.com&q=${encodeURIComponent(t)}`, true);
  const out = j && j.responseStatus == 200 && j.responseData && j.responseData.translatedText; if (out && !/MYMEMORY WARNING|QUERY LENGTH/i.test(out)) { TR[key] = ent(out); return TR[key]; }
  return "";
}


/* ---- IMDb rating (free): IMDb's public search suggestions find the title id, IMDb's daily ratings file gives the score ---- */
let IM = {}; try { IM = JSON.parse(fs.readFileSync(new URL("data/cine-imdb.json", root), "utf8")); } catch {}
async function imdbId(t) {
  const k = norm(t); if (k in IM) return IM[k];
  const q = k.replace(/ /g, "_").slice(0, 60); if (!q) return null;
  const j = await get(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`, true);
  const yr = +DAYS[0].slice(0, 4);
  const hit = ((j && j.d) || []).find(x => /^tt/.test(x.id) && (!x.qid || /movie|tvMovie|documentary|feature/i.test(x.qid)) && (!x.y || x.y >= yr - 3) && (norm(x.l) === k || norm(x.l).includes(k) || k.includes(norm(x.l))))
    || ((j && j.d) || []).find(x => /^tt/.test(x.id) && x.y && x.y >= yr - 2 && (!x.qid || /movie|feature/i.test(x.qid)));
  IM[k] = hit ? { id: hit.id, y: hit.y || 0 } : null; return IM[k];
}
async function imdbRatings(ids) {
  const want = new Set(ids), out = {}; if (!want.size) return out;
  try {
    const r = await fetch("https://datasets.imdbws.com/title.ratings.tsv.gz"); if (!r.ok) return out;
    const zlib = await import("node:zlib"); const buf = zlib.gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8");
    for (const line of buf.split("\n")) { const i = line.indexOf("\t"); if (i < 0) continue; const id = line.slice(0, i); if (want.has(id)) { const [, rt, votes] = line.split("\t"); if (+votes >= 50) out[id] = +rt; } }
  } catch (e) { report["imdb!"] = String(e).slice(0, 80); }
  return out;
}
/* a synopsis for a film no listing described: the cinema's page (og:description), then English Wikipedia's summary
   of "<title> (<year> film)" / "<title> (film)", kept only when Wikipedia says it is a film */
/* Wikimedia asks bots for a descriptive user agent */
async function wiki(u) { try { const r = await fetch(u, { headers: { "user-agent": "OutAndAboutBot/1.0 (cinema listings; https://github.com/rracc282/out-and-about)", accept: "application/json" } }); return r.ok ? await r.json() : null; } catch { return null; } }
async function findSynopsis(F) {
  const u = PAGE[norm(F.t)];
  if (u) { const p = await get(u); const og = p && ((p.match(/<meta[^>]+property="og:description"[^>]*content="([^"]*)"/) || [])[1] || (p.match(/<meta[^>]+name="description"[^>]*content="([^"]*)"/) || [])[1]);
    const t = txt(og || "").replace(/^[“”"'\s]+|[“”"'\s]+$/g, ""); if (t.length > 40 && !/^(les scala|cinémas? )|^(t\s*)?\+?\d[\d\s.]{6,}$/i.test(t)) return { fr: t.slice(0, 450) }; }
  /* without a year, only the full title: "Lydia - Récits d'asile" must not become the 1941 "Lydia" */
  const yr = F.y || "", base = yr ? String(F.t).replace(/\s*[-–:]\s.*$/, "").trim() : String(F.t).trim();
  for (const q of [yr && `${base} (${yr} film)`, `${base} (film)`, base].filter(Boolean)) {
    const j = await wiki("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(q.replace(/ /g, "_")));
    /* Wikipedia's short description ("2025 film by …"), not the article text: a novel "adapted into a film" must not pass */
    const about = (j && String(j.description || "")) || "";
    /* the right film: Wikipedia calls it a film, and when we know the year, it says that year */
    if (j && j.type === "standard" && /\bfilm\b|\bdocumentary\b|\bmovie\b/i.test(about) && (!yr || about.includes(String(yr)))) return { en: String(j.extract || "").slice(0, 450) };
  }
  return {};
}
export async function run(write = true) {
  for (const [n, fn] of Object.entries({ pathe, scala, grutli, arena, riffraff, filmpodium })) { try { await fn(); } catch (e) { report[n + "!"] = String(e).slice(0, 120); } }
  const out = [];
  for (const F of films.values()) {
    const L = LANG[norm(F.t)];
    /* resolve what we know: an unknown "original version" takes the language another cinema gave for the same film,
       or its country's; a subtitle-less original is kept only when it is English; local films need English subtitles */
    const known = L && L !== "other" ? L : "";
    F.shows = F.shows.map(x => { let [cin, day, tm, lang, book, country, sb] = x;
      if (lang === "vo?") { if (known === "en" || (!known && langOfCountry(country) === "en")) lang = "en"; else return null; }
      const city = (cinemas[cin] || {}).c;
      if (lang === "ov") lang = known || langOfCountry(country) || "ov";
      /* an unknown original that only carries the city's own subtitles ("fr" in Geneva, "de" in Zurich) is almost always a
         local film (a Swiss documentary in French, a Swiss-German comedy): treat it as local */
      const c1 = String(country || "").split(",")[0].trim();
      if (lang === "ov" && sb === (city === "ge" ? "fr" : "de") && (city === "ge" ? /^(suisse|schweiz|france|frankreich|belgique|belgien)$/i : /^(suisse|schweiz|allemagne|deutschland|autriche|österreich)$/i).test(c1)) lang = city === "ge" ? "fr" : "de";
      if ((city === "ge" && lang === "fr" || city === "zh" && lang === "de") && !/\ben\b/.test(sb)) return null;
      return [cin, day, tm, lang, book, lang === "en" ? "" : sb]; }).filter(Boolean);
    if (!F.shows.length) continue;
    F.shows.sort((a, b) => (a[1] + a[2]).localeCompare(b[1] + b[2]));
    /* owner, 10 Dec: "some movies are missing description" — read the cinema's own film page, then Wikipedia */
    if (!F.d && !F.de) { try { const x = await findSynopsis(F); if (x.en) F.d = x.en; else if (x.fr) F.de = x.fr; } catch {} }
    let d = F.d; if (!d && F.de) d = await toEn(F.de, /[äöüß]|\b(der|die|und|das|ein)\b/i.test(F.de) ? "de" : "fr");
    out.push({ id: norm(F.t).replace(/ /g, "-").slice(0, 40), t: F.t, k: F.k, m: F.m, d: (d || "").slice(0, 400), shows: F.shows });
  }
  const ids = {}; for (const f of out) { try { const h = await imdbId(f.t); if (h) ids[f.id] = h.id; } catch {} }
  const RT = await imdbRatings(Object.values(ids)); for (const f of out) { const r = RT[ids[f.id]]; if (r) { f.imdb = r; f.tt = ids[f.id]; } }
  report.imdb = Object.keys(RT).length + "/" + out.length;
  out.sort((a, b) => b.shows.length - a.shows.length);
  const CINE = { at: new Date().toISOString(), days: DAYS, cinemas, links, films: out, report };
  if (write) {
    fs.writeFileSync(new URL("cine.js", root), "window.CINE=" + JSON.stringify(CINE) + ";\n");
    fs.mkdirSync(new URL("data/", root), { recursive: true });
    fs.writeFileSync(new URL("data/cine-tr.json", root), JSON.stringify(TR));
    fs.writeFileSync(new URL("data/cine-imdb.json", root), JSON.stringify(IM));
  }
  console.log("films", out.length, JSON.stringify(report));
  return CINE;
}
if (process.argv[1] && process.argv[1].endsWith("cinema.mjs")) await run();
