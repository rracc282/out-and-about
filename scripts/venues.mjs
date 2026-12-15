/* "Book ahead" (owner, 8 Dec): the concert halls' own programmes, up to a year out, so the big
   names that sell out months early are in the app before they do. One small reader per hall:
   each takes the page's HTML and returns [{ title, start, url, kind?, soldOut? }]. The hall's
   address and coordinates come from sources.json, so a reader only has to find names and dates.
   Readers never throw on a changed page: they return fewer items, and the nightly report shows
   the count dropping. */

const cp = n => n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
const ent = s => String(s || "").replace(/&#(\d+);/g, (_, n) => cp(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => cp(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;|&rsquo;/g, "'").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—")
  .replace(/&nbsp;|&shy;/g, " ").replace(/&uuml;/g, "ü").replace(/&ouml;/g, "ö").replace(/&auml;/g, "ä").replace(/&eacute;/g, "é").replace(/&egrave;/g, "è");
const txt = s => ent(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/* SHOUTED TITLES → Title Case, but short ones (MIKA, AC/DC, PLK) stay as the band writes them */
/* little words that are never band initials, so "THE BEST OF" becomes "The Best Of" */
const COMMON = new Set("the of and a an to in on up at by les la le de du des et un une au aux die der das und im am mit von vor zum for with ein".split(" "));
const tidy = t => { t = txt(t); if (t.length > 6 && t === t.toUpperCase() && /[A-Z]{3}/.test(t) && t.split(" ").length > 1)
  t = t.split(" ").map(w => (x => /^[\p{Lu}&.!-]{2,3}$|^\p{Lu}+\/\p{Lu}+$|\d/u.test(x) && !COMMON.has(x.toLowerCase()))(w.replace(/[()\[\],:]/g, "")) ? w : w.toLowerCase().replace(/(^|[(\-–+&])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())).join(" ").replace(/\((\p{L}{2})([,)])/gu, (m, c, e) => "(" + c.toUpperCase() + e).replace(/, (\p{L}{2})\)/gu, (m, c) => ", " + c.toUpperCase() + ")"); return t; };
const MON = { jan: 1, janv: 1, janvier: 1, january: 1, januar: 1, "jän": 1, feb: 2, "fév": 2, "févr": 2, fevr: 2, "février": 2, fevrier: 2, february: 2, februar: 2,
  mar: 3, mars: 3, march: 3, "märz": 3, maerz: 3, "mär": 3, mrz: 3, apr: 4, avr: 4, avril: 4, april: 4, mai: 5, may: 5, jun: 6, juin: 6, june: 6, juni: 6,
  jul: 7, juil: 7, juillet: 7, july: 7, juli: 7, aug: 8, "août": 8, aout: 8, august: 8, sep: 9, sept: 9, septembre: 9, september: 9,
  oct: 10, okt: 10, octobre: 10, october: 10, oktober: 10, nov: 11, novembre: 11, november: 11, dec: 12, "déc": 12, dez: 12, "décembre": 12, decembre: 12, december: 12, dezember: 12 };
const p2 = n => String(n).padStart(2, "0");
/* "12 décembre 2026", "26. November 2027", "December 11th, 2027", "06 févr. 2027" → 2026-12-12 */
const wordDate = s => {
  s = String(s || "").toLowerCase();
  let m = s.match(/(\d{1,2})(?:st|nd|rd|th|er)?\.?\s+([a-zéûä]+)\.?,?\s+(\d{4}|\d{2})\b/);
  if (m && MON[m[2]]) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${p2(MON[m[2]])}-${p2(m[1])}`;
  m = s.match(/([a-zéûä]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && MON[m[1]]) return `${m[3]}-${p2(MON[m[1]])}-${p2(m[2])}`;
  return "";
};
/* "12.03.2027", "12/03/27" */
const numDate = s => { const m = String(s || "").match(/(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})\b/); if (!m) return ""; const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${p2(m[2])}-${p2(m[1])}`; };
/* "| 19h50", "21H00", "7:30 pm" */
const timeOf = s => { s = String(s || "").toLowerCase(); let m = s.match(/\b(\d{1,2})\s*[hH:.]\s*(\d{2})?\s*(am|pm)?\b/); if (!m) return ""; let h = +m[1]; if (m[3] === "pm" && h < 12) h += 12; if (m[3] === "am" && h === 12) h = 0; if (h > 23) return ""; return p2(h) + ":" + (m[2] || "00"); };
const at = (day, time) => day + (time ? "T" + time : "");
const abs = (u, base) => { try { return new URL(ent(u), base).href; } catch { return base; } };

const READ = {
  /* Les Docks, Lausanne: programme cards, the date in the link and "Complet" when sold out */
  docks(h, base) {
    const out = [];
    for (const b of h.split('<div class="mix ').slice(1)) {
      const u = (b.match(/<a href="([^"]+)"/) || [])[1], ti = (b.match(/programme-item-title">([\s\S]*?)<\/div>/) || [])[1];
      const sub = txt((b.match(/programme-item-subtitle">([\s\S]*?)<\/div>/) || [])[1]), dt = txt((b.match(/programme-item-date">([\s\S]*?)<\/div>/) || [])[1]);
      const day = numDate(dt); if (!u || !ti || !day || /exposition|\/expositions\//i.test(ti + u)) continue;
      const cls = (b.match(/^[^"]*/) || [""])[0];
      out.push({ title: tidy(ti), start: day, url: abs(u, base), soldOut: /complet/i.test(dt), few: /derni[eè]res? (?:places|billets)|presque complet|few tickets/i.test(b.slice(0, 3000)), kind: /concert/.test(cls) || !/club|soir/.test(cls) ? "Concert" : "Party", support: sub.replace(/^\+\s*/, "") });
    }
    return out;
  },
  /* Le Romandie, Lausanne: <article> cards with "06 févr. 2027 · 21H00" */
  romandie(h, base) {
    const out = [];
    for (const b of h.split("<article").slice(1)) {
      const sp = [...b.matchAll(/<span class="leading-none">([^<]+)<\/span>/g)].map(m => m[1]);
      const u = (b.match(/href="(https:\/\/www\.leromandie\.ch\/event\/[^"]+)"/) || [])[1], ti = (b.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1];
      const day = wordDate(sp[0]); if (!u || !ti || !day) continue;
      const club = /\b(club|party|dj|nuit|night|soirée)\b/i.test(txt(ti)) && !/\+/.test(txt(ti));
      out.push({ title: tidy(ti), start: at(day, timeOf(sp[1])), url: u, kind: club ? "Party" : "Concert" });
    }
    return out;
  },
  /* Salle Métropole, Lausanne: event blocks with a list of dates */
  metropole(h, base) {
    const out = [];
    /* the programme page: cards with a linked title and the dates under it */
    for (const b of h.split("card-event__details").slice(1)) {
      const a = b.match(/<h3[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); const ds = [...b.slice(0, 1500).matchAll(/<li>(\d{2}\.\d{2}\.\d{4})<\/li>/g)].map(m => numDate(m[1]));
      if (!a || !ds.length) continue;
      /* one row per performance: "12.01 · 20.03" are two nights, not a run from January to March */
      for (const d of new Set(ds)) out.push({ title: tidy(a[2]), start: d, url: a[1] });
    }
    if (out.length) return out;
    for (const b of h.split('<h2 class="wp-block-post-title">').slice(1)) {
      const ti = b.slice(0, b.indexOf("</h2>")); const ds = [...b.slice(0, 1500).matchAll(/<li>(\d{2}\.\d{2}\.\d{4})<\/li>/g)].map(m => numDate(m[1]));
      const u = (b.slice(0, 3000).match(/href="(https:\/\/(?:www\.)?sallemetropole\.ch\/evenements\/[^"]+)"/) || [])[1] || base;
      if (!ti || !ds.length) continue;
      for (const d of new Set(ds)) out.push({ title: tidy(ti), start: d, url: u });
    }
    return out;
  },
  /* Vaudoise aréna, Lausanne: "12 juin 2027", "6 et 7 novembre 2027", "Du 11 au 13 février 2028" */
  vaudoise(h, base) {
    const out = [];
    for (const m of h.matchAll(/<a href="(\/events\/[^"]+)">([\s\S]*?)<\/a>/g)) {
      const ti = (m[2].match(/<h4>([\s\S]*?)<\/h4>/) || [])[1], dt = txt((m[2].match(/<h4 class="lead">([\s\S]*?)<\/h4>/) || [])[1]);
      if (!ti || /championnat|patinage|hockey|\blhc\b|tennis|escrime|natation/i.test(ti)) continue;
      /* "12 juin 2027", "6 et 7 novembre 2027", "10, 11 et 12 juin 2027", "Du 30 avril au 2 mai 2027" */
      const L = dt.toLowerCase(), last = [...L.matchAll(/(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/g)].pop(); if (!last || !MON[last[2]]) continue;
      const y = last[3], mo = MON[last[2]], end = `${y}-${p2(mo)}-${p2(last[1])}`;
      const fm = L.match(/(\d{1,2})\s+([a-zéû]+)\s+au\s+\d/), first = L.slice(0, last.index).match(/^\D*(\d{1,2})\D/) || L.match(/^\D*(\d{1,2})/);
      let day = end;
      if (fm && MON[fm[2]]) day = `${MON[fm[2]] > mo ? +y - 1 : y}-${p2(MON[fm[2]])}-${p2(fm[1])}`;
      else if (first) day = `${y}-${p2(mo)}-${p2(first[1])}`;
      out.push({ title: tidy(ti), start: day, end: end > day ? end : null, url: abs(m[1], base) });
    }
    return out;
  },
  /* L'Usine, Geneva (PTR, Le Rez, Le Zoo…): concerts only, not the DJ nights */
  usine(h, base) {
    const out = [];
    for (const b of h.split('class="agenda_item').slice(1)) {
      const u = (b.match(/href="([^"]+)"/) || [])[1], day = numDate((b.match(/agenda_date">([^<]+)</) || [])[1]);
      const ti = (b.match(/agenda_h3">([\s\S]*?)<\/h2>/) || [])[1], sp = txt((b.match(/agenda_espace">([\s\S]*?)<\/p>/) || [])[1]);
      const cats = [...b.matchAll(/fs-cmsfilter-field="categorie" class="category">([^<]+)</g)].map(m => m[1].toLowerCase()).join(" ");
      if (!u || !ti || !day) continue;
      if (!/concert|rock|jazz|rap|hip.?hop|metal|punk|indie|folk|chanson|world|noise|hardcore/.test(cats) || /dj set|clubbing|foire|fête|party/.test(cats + " " + txt(ti).toLowerCase()) && !/concert/.test(cats)) continue;
      out.push({ title: tidy(ti), start: day, url: abs(u, base), kind: "Concert", room: sp });
    }
    return out;
  },
  /* The Hall, Dübendorf: the event calendar's tiles (date, name, type in the tile's classes) */
  thehall(h, base) {
    const out = [];
    for (const b of h.split('class="g-col-12 g-col-md-6 g-col-xl-4 c-tile c-tile--events').slice(1)) {
      const cls = b.slice(0, b.indexOf('"')), u = (b.match(/href="(\/de\/eventkalender\/[^"]+)"/) || [])[1];
      const day = wordDate(txt((b.match(/c-tile__text">([\s\S]*?)<\/span>/) || [])[1])), ti = (b.match(/c-tile__title">([\s\S]*?)<\/h5>/) || [])[1];
      if (!u || !day || !ti) continue;
      out.push({ title: tidy(ti), start: day, url: abs(u, base), kind: /comedy/.test(cls) ? "Comedy show" : /musical/.test(cls) ? "Musical" : /show|dinner/.test(cls) ? "Show" : /theater|theatre|ballett|ballet|tanz|dance/.test(cls) ? undefined : "Concert" });
    }
    if (out.length) return out;
    for (const b of h.split('c-keyvisual__title').slice(1)) {
      const ti = b.slice(b.indexOf(">") + 1, b.indexOf("</h2>")), day = wordDate(txt(b.slice(0, 600)));
      const u = (b.match(/href="(https:\/\/www\.thehall\.ch\/[^"]+)"/) || [])[1];
      if (!ti || !day || !u) continue;
      out.push({ title: tidy(ti), start: day, url: u });
    }
    return out;
  },
  /* St. Jakobshalle, Basel: WordPress JSON; the date is written in the text ("📅 Saturday, 13 May 2028") */
  sjh(h, base) {
    let L = []; try { L = JSON.parse(h); } catch { return []; }
    const out = [];
    for (const e of Array.isArray(L) ? L : []) {
      const cls = (e.class_list || []).join(" "); if (/event_type-(sport|messe|fair|kongress)/.test(cls)) continue;
      const ti = tidy(e.title && e.title.rendered); if (!ti || /\b(fair|messe|cup|championship|meisterschaft|turnier|tournament|jumps|swiss indoors|kongress|congress|economy|wirtschaft|forum|summit|award|gala|expo|ausstellung|graduation|ceremony|longines|chi|horse|pferd\w*|reit\w*|springreiten|diplom\w*|abschluss\w*|generalversammlung|assembly)\b/i.test(ti)) continue;
      const c = txt(e.content && e.content.rendered); const dm = c.match(/📅\s*([^|📍]{6,60})/u); const day = dm && wordDate(dm[1]); if (!day) continue;
      const tm = c.match(/(?:show|concert|event|programme|beginn?|start)\w*\s*(?:begins|starts|:)?\s*:?\s*(\d{1,2}[:.]\d{2}\s*(?:am|pm)?)/i);
      out.push({ title: ti, start: at(day, tm ? timeOf(tm[1]) : ""), url: e.link || base });
    }
    return out;
  },
  /* Z7 Konzertfabrik, Pratteln: the full list is <article> rows with a <time datetime> */
  z7(h, base) {
    const out = [];
    for (const b of h.split("<article").slice(1)) {
      const day = (b.match(/<time datetime="(\d{4}-\d{2}-\d{2})/) || [])[1], u = (b.match(/href="(https:\/\/z-7\.ch\/event\/[^"]+)"/) || [])[1];
      const ti = (b.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1];
      if (!day || !u || !ti) continue;
      out.push({ title: tidy(ti), start: day, url: u, kind: "Concert" });
    }
    return out;
  },
  /* Bierhübeli, Bern: "Samstag, 16.01.2027" + the act's name; "Ausverkauft" when sold out */
  bierhuebeli(h, base) {
    const out = [];
    for (const b of h.split('class="datumlink"').slice(1)) {
      const u = (b.match(/href="([^"]+)"/) || [])[1], day = numDate((b.match(/ed-mobile"\s*>\s*<font[^>]*>([^<]+)</) || [])[1]);
      const ti = (b.match(/class="eventtitel"\s*>([\s\S]*?)<\/div>/) || [])[1];
      if (!u || !day || !ti) continue;
      /* shows it promotes at other halls ("… (im Kursaal Bern)") are left to those halls */
      if (/\((?:im|in der|in|at)\s+(?!bierh)[^)]+\)\s*$/i.test(txt(ti))) continue;
      const tags = [...b.slice(0, 4000).matchAll(/stiltag24">([^<]*)/g)].map(m => m[1]).join(" ");
      if (/silvester|party|disco|tanz|ü30|ue30|90s|80s|90ies|80ies|00s|femmetastique|clubbing/i.test(ti + " " + tags)) continue;
      out.push({ title: tidy(ti), start: day, url: abs(u, base), kind: "Concert", soldOut: /ausverkauft/i.test(b.slice(0, 4000)), few: /wenige tickets|letzte tickets|fast ausverkauft|restkarten/i.test(b.slice(0, 4000)) });
    }
    return out;
  },
  /* Kursaal Bern: <time datetime="2027-03-02 22:00"> rows with categories; concerts, comedy and shows */
  kursaal(h, base) {
    const out = [];
    for (const b of h.split('class="tx_eventcalendar__event ').slice(1)) {
      const dt = (b.match(/datetime="(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?"/) || []); const a = b.match(/<h2 class="event_title">\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
      const cats = [...b.matchAll(/class="event_category">([^<]+)</g)].map(m => m[1]).join(" ");
      if (!dt[1] || !a) continue;
      if (!/concert|konzert|comedy|show|musical|kabarett/i.test(cats)) continue;
      out.push({ title: tidy(a[2]), start: at(dt[1], dt[2] && dt[2] !== "00:00" ? dt[2] : ""), url: abs(a[1], base), kind: /comedy|kabarett/i.test(cats) ? "Comedy show" : /musical/i.test(cats) ? "Musical" : /show/i.test(cats) ? "Show" : "Concert" });
    }
    return out;
  },
};
export const venueRead = (name, html, base) => { const f = READ[name]; if (!f || !html) return []; try { return f(html, base); } catch { return []; } };
export const venueNames = Object.keys(READ);
