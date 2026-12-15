/* Nightly, free: collects events for Geneva and Zurich, works out this week / next week, adds the weather,
   merges the weekly curation (data/curated.json) and writes auto.js (read by the app) + data/auto.json + data/report.json. */
import { venueRead } from "./venues.mjs";
import { rateActs } from "./fame.mjs";
import fs from "node:fs";
import { execFile } from "node:child_process";
const root = new URL("../", import.meta.url);
const rd = p => fs.readFileSync(new URL(p, root), "utf8");
const cfg = JSON.parse(rd("scripts/sources.json"));
const html = rd("index.html");
const report = { sources: [], kept: 0, dropped: {} };
const samples = {};
const drop = (why, x) => { report.dropped[why] = (report.dropped[why] || 0) + 1; if (x) { const a = samples[why] = samples[why] || []; if (a.length < 6) a.push([x.title, x.start, x.place, x.geo, x.src && x.src.url].map(v => String(v ?? "").slice(0, 70))); } };
/* age range mentioned by the organiser (mostly Meetup): "ages 25-40", "30s and 40s", "25 to 45 years", "30+ only" */
function ageOf(t) {
  t = clean(t || ""); const ok = (a, b) => a >= 16 && a <= 80 && (!b || (b > a && b <= 90)); let m;
  if ((m = t.match(/\b(?:ages?|aged|age group|age range|âge|alter|for people|between)\s*(?:of|from|:)?\s*(\d{2})\s*(?:-|–|to|and|bis|à|et)\s*(\d{2})/i)) && ok(+m[1], +m[2])) return m[1] + "–" + m[2];
  if ((m = t.match(/\b(\d{2})\s*(?:-|–|to|bis|à)\s*(\d{2})\s*(?:y\/?o\b|years?|yrs|ans|jahre|year-olds)/i)) && ok(+m[1], +m[2])) return m[1] + "–" + m[2];
  if ((m = t.match(/\b(\d)0s\s*(?:&|and|,|-|–|to|et|und)\s*(?:early\s*)?(\d)0s\b/i)) && ok(+m[1] * 10, +m[2] * 10 + 9)) return m[1] + "0s–" + m[2] + "0s";
  if ((m = t.match(/\b(?:ages?|aged|age|âge|alter)\s*:?\s*(\d{2})\s*\+|\b(\d{2})\s*\+\s*(?:only|years?|y\/?o|ans|jahre)\b/i))) { const a = +(m[1] || m[2]); if (ok(a) && a > 18) return a + "+"; }
  return "";
}

/* ---------- dates (Europe/Zurich) ---------- */
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
function local(d) { const p = Object.fromEntries(fmt.formatToParts(d).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` }; }
const TODAY = local(new Date()).day;
const addD = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dow = d => new Date(d + "T12:00:00Z").getUTCDay();
const DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = d => `${DN[dow(d)]} ${+d.slice(8)} ${MN[+d.slice(5, 7) - 1]}`;
const MON = addD(TODAY, -((dow(TODAY) + 6) % 7));
const range = (a, b) => a.slice(5, 7) === b.slice(5, 7) ? `${DN[dow(a)]} ${+a.slice(8)} – ${nice(b)}` : `${nice(a)} – ${nice(b)}`;
const periods = [
  { id: "wd1", kind: "weekday", title: "This week", from: MON, to: addD(MON, 3) },
  { id: "we1", kind: "weekend", title: "This weekend", from: addD(MON, 4), to: addD(MON, 6) },
  { id: "wd2", kind: "weekday", title: "Next week", from: addD(MON, 7), to: addD(MON, 10) },
  { id: "we2", kind: "weekend", title: "Next weekend", from: addD(MON, 11), to: addD(MON, 13) },
].map(p => ({ ...p, range: range(p.from, p.to), note: "" }));
const LAST = periods[3].to, BIG_UNTIL = addD(TODAY, 150);
/* concert halls marked "far" in sources.json are read a full year ahead: big names sell out months early */
const FAR_UNTIL = addD(TODAY, 366);
const periodOf = d => { const p = periods.find(q => d >= q.from && d <= q.to); return p ? p.id : null; }; /* weekends run Fri–Sun */

/* ---------- places ---------- */
const CITY = { ge: [46.2044, 6.1432], zh: [47.3769, 8.5417] };
const km = (a, b) => { const R = 6371, r = x => x * Math.PI / 180, dl = r(b[0] - a[0]), dn = r(b[1] - a[1]); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const LOCAL = { ge: /\b(gen[eè]v[ae]|geneva|genf|carouge|lancy|vernier|meyrin|plan-les-ouates|ch[eê]ne|th[oô]nex|onex|cologny|plainpalais|eaux-vives|p[aâ]quis|servette|champel|versoix|bernex|veyrier)\b/i,
  zh: /\b(z[uü]rich|zurich|oerlikon|altstetten|wiedikon|seebach|wollishofen|schwamendingen|affoltern|h[oö]ngg|enge|wipkingen|aussersihl|hottingen|dübendorf|wallisellen|schlieren|kilchberg|zollikon|adliswil)\b/i };
/* Towns an event can name in its title while carrying no venue of its own. Meetup events are the
   usual case: with no place text they used to inherit the search city, so a ski day in Andermatt
   or life drawing in Zug was filed as "Zurich". Ambiguous names need context — "Zug" is also the
   German for a train and "Baden" for bathing — so those only match after a preposition or comma. */
const TOWNS = [
  [/\b(?:in|nach|bei|near|@)\s+Zug\b/i, [47.1662, 8.5155]], [/\b(?:in|nach|bei|near|@)\s+Baden\b/i, [47.4733, 8.3064]],
  [/\bwinterthur\b/i, [47.4997, 8.7241]], [/\b(?:luzern|lucerne)\b/i, [47.0502, 8.3093]],
  [/\bst\.?\s?gallen\b/i, [47.4245, 9.3767]], [/\bschaffhausen\b/i, [47.6960, 8.6346]],
  [/\brapperswil\b/i, [47.2260, 8.8180]], [/\buster\b/i, [47.3470, 8.7210]],
  [/\baltdorf\b/i, [46.8803, 8.6444]], [/\bandermatt\b/i, [46.6364, 8.5944]],
  [/\bchur\b/i, [46.8508, 9.5320]], [/\bbasel\b/i, [47.5596, 7.5886]],
  [/\bbern\b/i, [46.9480, 7.4474]], [/\bthun\b/i, [46.7580, 7.6280]],
  [/\binterlaken\b/i, [46.6863, 7.8632]], [/\bdavos\b/i, [46.8027, 9.8360]],
  [/\barosa\b/i, [46.7833, 9.6800]], [/\bengelberg\b/i, [46.8208, 8.4017]],
  [/\baarau\b/i, [47.3909, 8.0455]], [/\bolten\b/i, [47.3500, 7.9030]],
  [/\blausanne\b/i, [46.5197, 6.6323]], [/\bmontreux\b/i, [46.4312, 6.9107]],
  [/\bvevey\b/i, [46.4628, 6.8419]], [/\bnyon\b/i, [46.3833, 6.2394]],
  [/\bmorges\b/i, [46.5113, 6.4981]], [/\byverdon\b/i, [46.7785, 6.6410]],
  [/\bfribourg\b/i, [46.8065, 7.1619]], [/\bneuch[âa]tel\b/i, [46.9900, 6.9293]],
  [/\bsion\b/i, [46.2331, 7.3606]], [/\bverbier\b/i, [46.0961, 7.2286]],
  [/\bzermatt\b/i, [46.0207, 7.7491]], [/\bannecy\b/i, [45.8992, 6.1294]],
  [/\bchamonix\b/i, [45.9237, 6.8694]], [/\bthonon\b/i, [46.3700, 6.4800]],
];
const townGeo = t => { for (const [re, g] of TOWNS) if (re.test(t)) return g; return null; };
/* the matched town, title-cased, so the list row can say "Andermatt" instead of "Zurich" */
const townName = t => { for (const [re] of TOWNS) { const m = t.match(re); if (m) { const w = m[0].replace(/^(?:in|nach|bei|near|@)\s+/i, "").trim(); return w.charAt(0).toUpperCase() + w.slice(1); } } return ""; };
function placeOf(geo, text, srcCity, title) {
  if (geo) {
    const d = { ge: km(geo, CITY.ge), zh: km(geo, CITY.zh) }; const city = d.ge < d.zh ? "ge" : "zh"; const k = d[city];
    /* Beyond 110 km this used to return null, which the caller records as "unknown place" and
       drops — about 580 events a night, including ski-resort days whose address was known
       exactly. They are labelled "far" instead: zoneOk() keeps that out of In town / Nearby /
       Day out, so they surface under "Any" alone rather than crowding the
       everyday lists. Past 400 km it stops being a day trip, so those are still dropped. */
    if (k > 400) return null;
    return { city, zone: k <= 9 ? city : k <= 50 ? "45" : k <= 110 ? "90" : "far", trip: k <= 9 ? (city === "ge" ? "Geneva" : "Zurich") : `≈ ${Math.round(k)} km away` };
  }
  for (const c of ["ge", "zh"]) if (LOCAL[c].test(text || "")) return { city: c, zone: c, trip: c === "ge" ? "Geneva" : "Zurich" };
  for (const [re, city, zone, trip] of NEAR) if (re.test(text || "")) return { city, zone, trip };
  /* A Swiss address we cannot place exactly — "Dorfblick, Mischistrasse 10, 3906 Saas-Fee" is a
     ski-resort day, not a mystery. Rather than dropping it as "unknown place", read the town off
     the postcode and label it with that. No distance is claimed, because none is known; "far"
     keeps it out of the everyday lists, so it shows under "Any". */
  /* The postcode must start an address segment — "…, 1204 Genève". Matching any four digits
     followed by a capitalised word turned "Salle 1000 Places" into the town "Places" and
     "Expo 2026 Palexpo" into the town "Palexpo". */
  const ch = String(text || "").match(/(?:^|,)\s*(\d{4})\s+([A-ZÄÖÜ][\wÄÖÜäöüéèàâ'’.\-]*(?:[ -][A-ZÄÖÜ][\wÄÖÜäöüéèàâ'’.\-]*){0,2})/);
  if (ch) {
    const town = ch[2].replace(/,.*$/, "").trim(), pc = +ch[1];
    /* Swiss postcodes are geographic, so the number itself says whether this is a city district,
       the surrounding canton, or genuinely far. 1227 Les Acacias is Geneva; 8152 Opfikon is a
       Zurich suburb; 3906 Saas-Fee is neither.
       The ranges are deliberately narrow at the edges. 1200-1299 is not all Geneva: 1260 Nyon,
       1295 Mies and 1296 Coppet are Vaud, 20-30 km out, so the in-town range stops at 1252 and
       the rest is "nearby". On the Zurich side 8200 Kreuzlingen, 8750 Glarus and 8880 Walenstadt
       are an hour or more away and must not be called a 30-minute hop. */
    const inGe = pc >= 1200 && pc <= 1252, inZh = pc >= 8000 && pc <= 8099;
    const nearGe = (pc >= 1000 && pc <= 1199) || (pc >= 1253 && pc <= 1349);
    const nearZh = (pc >= 8100 && pc <= 8199) || (pc >= 8300 && pc <= 8499) || (pc >= 8600 && pc <= 8646)
      || (pc >= 8700 && pc <= 8739) || (pc >= 8800 && pc <= 8859) || (pc >= 8900 && pc <= 8999);
    if (inGe || inZh) { const c = inGe ? "ge" : "zh"; return { city: c, zone: c, trip: c === "ge" ? "Geneva" : "Zurich", townName: town }; }
    if (nearGe || nearZh) { const c = nearGe ? "ge" : "zh"; return { city: c, zone: "45", trip: town, townName: town }; }
    return { city: srcCity || (pc < 3000 ? "ge" : "zh"), zone: "far", trip: town, townName: town };
  }
  /* An address we could not place, from a source that only ever covers one city, is almost
     certainly in that city: "Ruby Claire Hotel Bar, Rue du Rhône 46" is Geneva, and was being
     dropped nightly as "unknown place". The postcode and TOWNS checks above already catch the
     genuine out-of-town cases, so this falls back to the source's own city rather than deleting. */
  if (srcCity) {
    /* A town named in the title tells us how far away the event is, but NOT which city's list it
       belongs in: a Geneva group's day trip to Bern is still a Geneva group's outing, and Bern is
       nearer Zurich. So keep the source's city and use the distance only for the zone and label.
       Nor is a far town a reason to delete the event — above 110 km placeOf returns null, which
       the caller counts as "unknown place", so these are labelled rather than dropped. */
    const g = title && townGeo(title);
    if (g) {
      const k = km(g, CITY[srcCity]);
      return { city: srcCity, zone: k <= 9 ? srcCity : k <= 50 ? "45" : k <= 110 ? "90" : "far",
        trip: k <= 9 ? (srcCity === "ge" ? "Geneva" : "Zurich") : `≈ ${Math.round(k)} km away`,
        townName: townName(title) };
    }
    return { city: srcCity, zone: srcCity, trip: srcCity === "ge" ? "Geneva" : "Zurich" };
  }
  return null;
}

const NEAR = [
  /* "Usine à gaz" is Nyon and "Ville-la-Grand" is over the French border: both arrive as a bare
     venue name with no town, so without naming them here they fall through to the source's own
     city and get labelled Geneva, In town. */
  [/\b(nyon|ferney|divonne|gex|saint-julien|st-julien|annemasse|coppet|rolle|gland|thoiry|saint-genis|ville-la-grand)\b|\busine [àa] gaz\b/i, "ge", "45", "≈ 30 min from Geneva"],
  [/\b(lausanne|morges|annecy|thonon|[eé]vian|vevey|montreux|pully|renens)\b/i, "ge", "45", "≈ 45 min from Geneva"],
  [/\b(fribourg|neuch[aâ]tel|gruy[eè]res|bulle|yverdon|chamonix|sion)\b/i, "ge", "90", "≈ 1h30 from Geneva"],
  [/\b(winterthur|baden|zug|uster|w[aä]denswil|rapperswil|thalwil|horgen|k[uü]snacht|meilen|kloten|dietikon|bülach|wetzikon)\b/i, "zh", "45", "≈ 30 min from Zurich"],
  [/\b(luzern|lucerne|aarau|schaffhausen|st\.? ?gallen|frauenfeld|einsiedeln|konstanz|basel|olten)\b/i, "zh", "90", "≈ 1h from Zurich"],
];
/* ---------- categories ---------- */
const CATS = [
  ["rencontre", /meet ?up|social|language exchange|tandem|expat|networking|ap[eé]ro|afterwork|after-work|rencontre|stammtisch|treffen|kennenlernen|board ?game|jeux de soci|spieleabend|quiz|speed friend|circle|newcomer|internations|mixer|meet new|make friends|conversation|philosoph|book club|lesekreis|club de lecture|walk ?& ?talk|les amis/i],
  ["creatif", /workshop|atelier|drawing|dessin|zeichn|painting|peinture|malen|ceramic|c[eé]ramique|pottery|poterie|t[oö]pfer|craft|bastel|sketch|knit|tricot|strick|printmaking|gravure|linocut|collage|watercolou?r|aquarelle|calligraph|embroider|broderie|sticken|life drawing|croquis|creative writing|[eé]criture/i],
  ["culture", /concert|konzert|jazz|comedy|stand-?up|humou?r|th[eé][aâ]tre|theater|theatre|film|cin[eé]ma|kino|opera|op[eé]ra|oper\b|exhibition|exposition|ausstellung|vernissage|museum|mus[eé]e|lecture|conf[eé]rence|vortrag|lesung|reading|poetry|po[eé]sie|slam|ballet|recital|r[eé]cital|orchestr|choir|chorale|chor\b|live music|musique live|improv|cabaret|kabarett/i],
  ["fete", /festival|f[eê]te\b|fest\b|party|soir[eé]e|\bball\b|\bbal\b|carnival|carnaval|chilbi|kilbi|dance night|clubbing|\bdisco(?:s|th[eè]que)?\b|dj set|club night|karaoke|halloween|oktoberfest|street food|food festival|\bwine|vin\b|wein|gl[uü]hwein|punsch/i],
  ["marche", /market|march[eé]|markt|brocante|flea|vide-grenier|flohmarkt|brocki|bazaar|bazar|braderie|vintage sale|troc/i],
  ["corps", /yoga|\brun\b|running|hike|hiking|randonn|wander|salsa|bachata|kizomba|tango|swing|dance class|cours de danse|tanzkurs|climb|grimp|kletter|swim|pilates|meditation|m[eé]ditation|bike|\bv[eé]lo|sauna|walk\b|balade|spaziergang/i],
  ["chien", /\bdog|chien|hund/i],
];
const NICHE = /riftbound|swiss rounds|organized play|store tournament|kabooom|one piece store|pok[eé]mon|yu-?gi-?oh|magic:? the gathering|\bmtg\b|commander (event|night|league|game)|trading card|\btcg\b|\bccg\b|card game|kartenspiel|jeux? de cartes|flesh and blood|lorcana|one piece card|digimon|star wars unlimited|warhammer|kill team|age of sigmar|\b40k\b|wargam|miniature painting|tabletop wargame|\blarp\b|cosplay|anime|manga|furry|vtuber|e-?sports|lan party/i;
const BAD = /bourse (?:aux |d.)?(?:jouets|enfan|pu[ée]ricult)|pu[ée]riculture|vide[- ]maison|bourse enfance|webinar|online only|virtual|zoom|livestream|kids?\b|children|enfants?\b|kinder|family day|familien|baby|b[eé]b[eé]|crypto|forex|trading|investor|invest |mlm|real estate|immobilier|sales training|job fair|career fair|recruit|bootcamp|certification|hackathon|church service|messe\b|gottesdienst|culte\b|speed jeune public|d[eè]s \d+ ans|ab \d+ jahren|f[uü]r kinder|marionnette|puppentheater|conte pour|contes pour|bébés lecteurs|seniors?\b|retrait[eé]s|employer une|citizen committee|comité de quartier|citizen assembly|assemblée citoyenne|democracy week|semaine de la démocratie|urbansgemeinde|conseil municipal|gemeindeversammlung|adolescen/i;
/* When nothing in the title or description matches, fall back to what the SOURCE is rather than
   calling everything "Culture & shows". A blanket culture default put 224 of 745 events — 30% of
   the app — under a heading they had never been tested against: a DJ night, a mulled-wine stall
   and a city walk all arrived as "culture". A concert hall really does mean a concert, and a flea
   market site really does mean a market, so those defaults are honest; a general ticketing site
   means nothing in particular, and those events get no category at all instead of a wrong one. */
const SRC_CAT = [
  [/hallenstadion|kaufleuten|filmpodium|musee-reforme|theatre|th[eé][aâ]tre|opera|museum|mus[eé]e/i, "culture"],
  [/brocabrac|brocante/i, "marche"],
];
const catsOf = (t, d, srcKind, srcUrl) => {
  const s = t + " " + (d || "").slice(0, 300);
  let c = CATS.filter(([, re]) => re.test(s)).map(([k]) => k);
  /* "fête" / "soirée" alone don't make a show a festival: a play called "La fête du slip" is theatre.
     Keep "fete" only when a strong festival/party word is there too, or nothing cultural matched. */
  if (c.includes("fete") && c.includes("culture")) {
    const strong = /festival|fest\b|party|carnival|carnaval|chilbi|kilbi|dance night|clubbing|\bdisco|dj set|club night|karaoke|halloween|oktoberfest|street food|food festival|f[eê]te (de la musique|des vignerons|nationale|du 1er|de l.escalade|de quartier|en ville|de no[eë]l|foraine)/i;
    if (!strong.test(s)) c = c.filter(k => k !== "fete");
  }
  if (!c.length) {
    if (srcKind === "meetup") c.push("rencontre");
    else { const hit = SRC_CAT.find(([re]) => re.test(String(srcUrl || ""))); if (hit) c.push(hit[1]); }
  }
  return c.slice(0, 3);
};

/* ---------- parsing ---------- */
const clean = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim()
/* venue strings arrive with empty segments ("Rue du Rhône 46, , Switzerland") and a repeated
   first line ("Dorfblick, Dorfblick, …"); both show on the card */
const cleanPlace = s => { const p = clean(s).split(",").map(x => x.trim()).filter(Boolean)
    .filter(x => !/^(switzerland|suisse|schweiz|ch)$/i.test(x));
  return p.filter((x, i) => i === 0 || x.toLowerCase() !== p[i - 1].toLowerCase()).join(", "); };
const short = (s, n = 230) => { s = clean(s); if (s.length <= n) return s; const cut = s.slice(0, n); const i = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! ")); return (i > 80 ? cut.slice(0, i + 1) : cut.replace(/\s\S*$/, "") + "…"); };
function walk(o, f, seen = new Set()) { if (!o || typeof o !== "object" || seen.has(o)) return; seen.add(o); f(o); for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, f, seen); }
function blobs(page) {
  const out = [];
  for (const m of page.matchAll(/<script[^>]*type=["']application\/(?:ld\+)?json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { out.push(JSON.parse(m[1].trim())); } catch {} }
  const nd = page.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i); if (nd) { try { out.push(JSON.parse(nd[1])); } catch {} }
  return out;
}
const isEvType = t => [].concat(t || []).some(x => /Event$/.test(String(x)));
function fromLd(o) {
  if (!isEvType(o["@type"]) || !o.startDate || !o.name) return null;
  if (/Online/i.test(String(o.eventAttendanceMode || "")) && !/Mixed/i.test(String(o.eventAttendanceMode))) return null;
  const loc = [].concat(o.location || [])[0] || {}; const a = loc.address || {};
  const addr = typeof a === "string" ? a : [a.streetAddress, a.addressLocality].filter(Boolean).join(", ");
  const g = loc.geo || {}; const geo = g.latitude ? [+g.latitude, +g.longitude] : null;
  const off = [].concat(o.offers || [])[0] || {}; const pr = off.price ?? off.lowPrice;
  return { title: o.name, start: o.startDate, end: o.endDate, url: o.url || (off && off.url), place: [loc.name, addr].filter(Boolean).join(", "), geo, price: pr, cur: off.priceCurrency, isFree: o.isAccessibleForFree, desc: o.description, type: [].concat(o["@type"]).join(), organizer: ([].concat(o.organizer || [])[0] || {}).name };
}
function microdata(page) {
  const out = [];
  for (const m of page.matchAll(/itemtype=["']https?:\/\/schema\.org\/(\w*Event)["']([\s\S]{0,6000}?)(?=itemtype=["']https?:\/\/schema\.org\/\w*Event["']|$)/g)) {
    const b = m[2]; const prop = k => { const r = b.match(new RegExp(`itemprop=["']${k}["'][^>]*?(?:content|datetime|href)=["']([^"']+)`)) || b.match(new RegExp(`itemprop=["']${k}["'][^>]*>([^<]{2,200})<`)); return r ? clean(r[1]) : ""; };
    const name = prop("name"), start = prop("startDate"); if (name && start) out.push({ title: name, start, end: prop("endDate"), url: prop("url"), place: [prop("name\"[^>]*itemprop=\"location") , prop("streetAddress"), prop("addressLocality")].filter(Boolean).join(", "), desc: prop("description"), type: m[1] });
  }
  return out;
}
function fromTribe(j) { return (j.events || []).map(e => ({ title: clean(e.title), start: e.start_date.replace(" ", "T"), end: (e.end_date || "").replace(" ", "T"), url: e.url, place: e.venue ? [e.venue.venue, e.venue.address, e.venue.city].filter(Boolean).join(", ") : "", geo: e.venue && e.venue.geo_lat ? [+e.venue.geo_lat, +e.venue.geo_lng] : null, price: /free|gratuit/i.test(e.cost || "") ? 0 : (String(e.cost || "").match(/\d+/) || [])[0], desc: e.description })); }
let REFS = {};
const deref = v => (v && v.__ref ? REFS[v.__ref] || {} : v || {});
function fromApp(o) { /* Meetup-style app data */
  if (!o.title || !o.dateTime || !(o.eventUrl || o.link)) return null;
  const v = deref(o.venue); const la = v.lat ?? v.latitude, lo = v.lng ?? v.lon ?? v.longitude; const geo = la ? [+la, +lo] : null;
  if (/online/i.test(v.name || "") || o.eventType === "ONLINE") return null;
  const fs_ = deref(o.feeSettings); const grp = deref(o.group);
  return { title: o.title, start: o.dateTime, end: o.endTime, url: o.eventUrl || o.link, place: [v.name, v.address, v.city].filter(Boolean).join(", "), geo, price: fs_.amount || 0, cur: fs_.currency, desc: o.description, organizer: grp.name };
}
function fromIcs(txt) {
  const out = []; txt = txt.replace(/\r?\n[ \t]/g, "");
  for (const b of txt.split("BEGIN:VEVENT").slice(1)) {
    const g = k => { const m = b.match(new RegExp("^" + k + "(?:;[^:\\n]*)?:(.*)$", "m")); return m ? m[1].replace(/\\,/g, ",").replace(/\\n/g, " ").trim() : ""; };
    const iso = v => v ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` + (v.length > 8 ? `T${v.slice(9, 11)}:${v.slice(11, 13)}:00${v.endsWith("Z") ? "Z" : ""}` : "") : "";
    const geo = g("GEO").split(";").map(Number);
    out.push({ title: g("SUMMARY"), start: iso(g("DTSTART")), end: iso(g("DTEND")), url: g("URL"), place: g("LOCATION"), geo: geo.length === 2 && geo[0] ? geo : null, desc: g("DESCRIPTION") });
  }
  return out;
}
function when(s) { if (!s) return null; if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { day: s, time: null }; if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) && !/\+0[12]:?00$/.test(s)) return local(new Date(s)); return { day: s.slice(0, 10), time: s.slice(11, 16) || null }; }

/* ---------- fetch ---------- */
const UA = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36", "accept-language": "en,fr;q=0.8,de;q=0.7" };
async function get(url) { const c = new AbortController(); const t = setTimeout(() => c.abort(), 20000); try { const r = await fetch(url, { headers: UA, signal: c.signal, redirect: "follow" }); return { status: r.status, body: r.ok ? await r.text() : "" }; } catch (e) { return { status: String(e.name || e) , body: "" }; } finally { clearTimeout(t); } }


/* La Décadanse: Geneva's community agenda, one page per day, grouped by genre */
function fromDecadanse(body) {
  const out = []; const ent = t => t.replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const parts = body.split(/<h2 id="/);
  for (const part of parts.slice(1)) {
    const genre = part.slice(0, part.indexOf('"'));
    if (/^(cinema|cine|expos)/i.test(genre)) continue;
    for (const a of part.split(/<article id="event-/).slice(1)) {
      const id = (a.match(/^(\d+)/) || [])[1]; const title = ((a.match(/<h3[^>]*>\s*<a[^>]*>([^<]+)<\/a>/) || [])[1] || "").trim();
      if (!id || !title) continue;
      const venue = ((a.match(/<header class="titre">[\s\S]*?<span class="right">([\s\S]*?)<\/span>/) || [])[1] || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const prat = a.match(/<div class="pratique">\s*<span class="left">([^<]*)<\/span>\s*<span class="right">([^<]*)<\/span>/) || [];
      const dt = a.match(/dates=(\d{8})T(\d{4})\d\d(?:%2F|\/)(\d{8})T(\d{4})/) || a.match(/st=(\d{8})T(\d{4})\d\d&(?:amp;)?et=(\d{8})T(\d{4})/);
      if (!dt) continue;
      const iso = (d, h) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${h.slice(0, 2)}:${h.slice(2)}`;
      const info = ent(prat[2] || "").replace(/\s+/g, " ").trim(); const price = (info.split(/,\s*/).slice(1).join(", ") || "").trim();
      const desc = ent(((a.match(/js-description-clamp">([\s\S]*?)<\/p>/) || [])[1] || "").replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/\*\*/g, "")).replace(/\s+/g, " ").trim();
      const st0 = iso(dt[1], dt[2]); let en0 = iso(dt[3], dt[4]); if ((new Date(en0) - new Date(st0)) > 14 * 3600e3 || en0 <= st0) en0 = null;
      out.push({ title: ent(title), start: st0, end: en0, url: "https://www.ladecadanse.ch/event/evenement.php?idE=" + id,
        place: [ent(venue), ent(prat[1] || "").trim()].filter(Boolean).join(", "), price: /gratuit|libre|free/i.test(price) ? "Free" : price || null, desc, genre });
    }
  }
  return out;
}

/* OpenAgenda legacy JSON export (Musées de Genève and others) */
function fromOpenAgenda(d) {
  const out = []; const L = o => o ? (o.en || o.fr || o.de || Object.values(o)[0] || "") : "";
  for (const e of d.events || []) {
    const t = (e.timings || []).filter(x => x.end.slice(0, 10) >= TODAY).sort((a, b) => a.start < b.start ? -1 : 1); if (!t.length) continue;
    const loc = [e.locationName && !/autre lieu/i.test(e.locationName) ? e.locationName : (e.custom && e.custom.other_place) || "", e.address, e.city].filter(Boolean).join(", ");
    const base = { title: L(e.title), url: (e.registration || []).map(r => r.value).find(v => /^https?:/.test(v)) || e.canonicalUrl, place: loc,
      geo: e.latitude ? [e.latitude, e.longitude] : null, price: /CHF\s*0\b|gratuit|free|libre/i.test(L(e.conditions)) ? "Free" : L(e.conditions) || null,
      desc: [L(e.description), L(e.longDescription)].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 900) };
    if (t.length > 3) out.push({ ...base, start: t[0].start, end: t[t.length - 1].end });
    else t.forEach(x => out.push({ ...base, start: x.start, end: x.end }));
  }
  return out;
}
const raw = [];
/* numeric and named HTML entities: these venue pages print titles like "Let&#8217;s Dance" */
const cp = n => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
const unent = s => String(s || "").replace(/&#(\d+);/g, (_, n) => cp(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16)))
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const isoAddDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const isoAddDay = d => isoAddDays(d, 1);
async function harvest(src) {
  if (src.kind === "openagenda") { const items = []; let st = 0, bytes = 0;
    for (let off = 0; off < 400; off += 100) { const r = await get(src.url + (src.url.includes("?") ? "&" : "?") + "limit=100&offset=" + off); st = r.status; bytes += r.body.length; let d; try { d = JSON.parse(r.body); } catch { break; } items.push(...fromOpenAgenda(d)); if (!d.events || d.events.length < 100) break; }
    report.sources.push({ url: src.url, status: st, bytes, found: items.length, followed: 0, markers: "openagenda json" }); items.forEach(x => raw.push({ ...x, src })); return; }
  if (src.kind === "ladecadanse") { const seen = new Map(); let st = 0, bytes = 0;
    for (let i = 0; i < 14; i += 7) await Promise.all([...Array(7)].map(async (_, k) => { const d = new Date(TODAY + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i + k); const r = await get("https://www.ladecadanse.ch/index.php?courant=" + d.toISOString().slice(0, 10)); st = r.status; bytes += r.body.length; fromDecadanse(r.body).forEach(x => seen.set(x.url + x.start.slice(0, 10), x)); }));
    report.sources.push({ url: src.url, status: st, bytes, found: seen.size, followed: 14, markers: "day agenda" }); seen.forEach(x => raw.push({ ...x, src })); return; }
  /* Zürich unbezahlbar lists only free events, server-rendered, 24 to a page. No structured data
     at all, which is why the generic path saw nothing — but the title, date and times are right
     there in the markup. The <time datetime=…> attribute is unreliable (it reads 2026-11-11 for a
     12 November event), so the German date in the visible text is what we parse. */
  if (src.kind === "unbezahlbar") {
    const MON = { januar: 1, februar: 2, "märz": 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 };
    const base = "https://www.zuerichunbezahlbar.ch/events/";
    const seen = new Map(); let st = 0, bytes = 0, followed = 0;
    for (let p = 1; p <= 4; p++) {
      const r0 = await get(base + (p > 1 ? "?page=" + p : "")); st = r0.status; bytes += r0.body.length; followed++;
      const arts = r0.body.split('<article class="poster').slice(1);
      if (!arts.length) break;
      for (const a of arts) {
        const href = (a.match(/href="\s*([^"]+?)\s*"/) || [])[1];
        const title = unent((a.match(/data-js-poster-title[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "").replace(/\s+/g, " ").trim();
        const tt = unent((a.match(/<time[^>]*>([\s\S]*?)<\/time>/) || [])[1] || "").replace(/\s+/g, " ").trim();
        const dm = tt.match(/(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)/);
        const hh = tt.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/) || tt.match(/(\d{1,2}):(\d{2})/);
        if (!href || !title || !dm || !hh) continue;
        const mo = MON[dm[2].toLowerCase()]; if (!mo) continue;
        /* The listing prints no year. Roll forward only when the date is well behind us, i.e.
           genuinely next year's occurrence — a date that has merely just passed (yesterday, or a
           run that started earlier this month) must stay in this year and be dropped as past,
           not become an event twelve months away. */
        let day = `${+TODAY.slice(0, 4)}-${String(mo).padStart(2, "0")}-${String(+dm[1]).padStart(2, "0")}`;
        if (day < TODAY && (new Date(TODAY) - new Date(day)) > 60 * 864e5) day = `${+TODAY.slice(0, 4) + 1}` + day.slice(4);
        const s0 = hh[1].padStart(2, "0") + ":" + hh[2], e0 = hh[3] ? hh[3].padStart(2, "0") + ":" + hh[4] : "";
        /* permanently-open facilities (a bouldering cube, a parkour park) are listed with
           00:00–23:59 — they are places, not things happening tonight */
        if (/^00:0[01]$/.test(s0) && (!e0 || /^(23:59|00:00|23:5\d)$/.test(e0))) continue;
        let url; try { url = new URL(href, base).href; } catch { continue; }
        /* an end before the start means it runs past midnight */
        const end = e0 ? (e0 > s0 ? day + "T" + e0 : isoAddDay(day) + "T" + e0) : null;
        seen.set(url + day + s0, { title, start: day + "T" + s0, end, url, place: "", isFree: true, desc: "" });
      }
    }
    /* The listing gives no venue and no text. Both matter: "Zurich" as the venue is useless on a
       card and collides in the day+time+venue dedupe, and an empty description means the
       German-language filter has only the title to work with and lets German-only talks through.
       The detail pages carry a clean <address> and real copy, so read them. */
    /* Only the ones that can still be kept — the pipeline drops anything beyond about a fortnight.
       A flat "first 50" missed three near-term events that happened to sit on a later listing page,
       and they shipped with no venue and a page-dump description. Four at a time, because this is
       otherwise the slowest source in the run. */
    const horizon = isoAddDays(TODAY, 24);
    const soon = [...seen.values()].filter(x => x.start.slice(0, 10) <= horizon).slice(0, 70);
    const detail = async x => {
      const d = await get(x.url); if (!d.body) return; bytes += d.body.length; followed++;
      const ad = (d.body.match(/<address[^>]*detailpost__address[^>]*>([\s\S]*?)<\/address>/i) || [])[1];
      if (ad) {
        const parts = unent(ad).replace(/<br\s*\/?>/gi, "|").replace(/<[^>]+>/g, "").split("|").map(s => s.trim()).filter(Boolean);
        x.place = parts.filter((p, i) => parts.indexOf(p) === i).join(", ").replace(/\bCH-(\d{4})\b/, "$1").slice(0, 120);
      }
      let dd = unent((d.body.match(/<meta[^>]+(?:property|name)="(?:og:)?description"[^>]*content="([^"]*)"/i) || [])[1] || "").trim();
      if (dd.length < 60) {
        const ps = [...d.body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => unent(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()).filter(s => s.length >= 60);
        if (ps.length) dd = ps.sort((a, b) => b.length - a.length)[0];
      }
      if (dd) x.desc = dd.slice(0, 500);
    };
    for (let i = 0; i < soon.length; i += 4) await Promise.all(soon.slice(i, i + 4).map(detail));
    report["unbezahlbar.detailed"] = soon.length;
    seen.forEach(x => { if (!x.place) x.place = "Zurich"; });
    report.sources.push({ url: src.url, status: st, bytes, found: seen.size, followed, markers: "poster list" });
    seen.forEach(x => raw.push({ ...x, src })); return;
  }
  /* Hallenstadion's listing carries no event data and its JSON-LD is breadcrumbs only, which is
     why the generic path found nothing. Every event page does carry an AddEvent block with a
     clean start, so read the listing for links and the dates off the pages themselves. */
  if (src.kind === "hallenstadion") {
    const seen = new Map(); let st = 0, bytes = 0, followed = 0; const links = new Set();
    /* page 1, then the "load more" pages the site fetches from admin-ajax (data-max_pages says how many) */
    const LINK = /href="(https:\/\/hallenstadion\.ch\/events\/[a-z0-9-]+\?availability_id=\d+)"/g;
    const r1 = await get("https://hallenstadion.ch/events/"); st = r1.status; bytes += r1.body.length;
    for (const m of r1.body.matchAll(LINK)) links.add(m[1]);
    const maxP = Math.min(12, +((r1.body.match(/data-max_pages="(\d+)"/) || [])[1] || 1));
    for (let n = 2; n <= maxP; n++) {
      const r = await get("https://hallenstadion.ch/wp-admin/admin-ajax.php?action=events_filter&paged=" + n + "&is_account=false"); bytes += r.body.length;
      const before = links.size; for (const m of r.body.matchAll(LINK)) links.add(m[1]); if (links.size === before) break;
    }
    for (const u of [...links].slice(0, 120)) {
      const d = await get(u); bytes += d.body.length; followed++;
      const m = d.body.match(/<span class="start">\s*(\d{2})\.(\d{2})\.(\d{4})\s+(\d{1,2}):(\d{2})\s*<\/span>/);
      const t = (d.body.match(/<span class="title">\s*([^<]+?)\s*<\/span>/) || [])[1];
      if (!m || !t) continue;
      const desc = unent(((d.body.match(/<meta[^>]+(?:property|name)="og:description"[^>]*content="([^"]*)"/) || [])[1] || "")).trim();
      seen.set(u, { title: clean(unent(t)), start: `${m[3]}-${m[2]}-${m[1]}T${m[4].padStart(2, "0")}:${m[5]}`, end: null,
        url: u, place: "Hallenstadion, Wallisellenstrasse 45, Zürich", geo: [47.4114, 8.5516], price: null, desc });
    }
    report.sources.push({ url: src.url, status: st, bytes, found: seen.size, followed, markers: "addevent block" });
    seen.forEach(x => raw.push({ ...x, src })); return;
  }
  /* ---- step 4 (owner, 7 Dec): AMR's own programme, and home games of the four big clubs ---- */
  /* AMR / Sud des Alpes (the owner lives next door): month pages list every night; detail pages add venue and price */
  if (src.kind === "amr") {
    const seen = new Map(); let st = 0, bytes = 0, followed = 0;
    const months = [0, 1].map(k => { const d = new Date(TODAY + "T12:00:00Z"); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); });
    const tidy = t => { t = clean(unent(t.replace(/<[^>]+>/g, " "))); if (t === t.toUpperCase()) { t = t.toLowerCase().replace(/\bamr\b/g, "AMR"); t = t.charAt(0).toUpperCase() + t.slice(1); } return t; };
    for (const ym of months) {
      const r0 = await get("https://www.amr-geneve.ch/programme?date=" + ym); st = r0.status; bytes += r0.body.length; followed++;
      for (const m of r0.body.matchAll(/<li class="performance[^"]*"\s+onclick="window\.location = '([^']+)'">([\s\S]*?)<\/li>/g)) {
        const b = m[2]; const d = b.match(/performance-header-date-dow[^>]*>[^<]*<\/span><br \/>(\d{2})\.(\d{2})/);
        const tm = (b.match(/class="horaire">\s*(\d{1,2})[hH:](\d{2})?/) || []); if (tm[1] && !tm[2]) tm[2] = "00";
        const ti = (b.match(/class="value-band">([\s\S]*?)<\/span>/) || [])[1];
        if (!d || !ti) continue;
        const title = tidy(ti); if (/^stage\s*:/i.test(title)) continue; /* masterclasses for musicians */
        /* the year closest to the page's month (a January page can list late-December nights and vice versa) */
        const pm = +ym.slice(5, 7), dmn = +d[2]; const year = +ym.slice(0, 4) + (dmn - pm > 6 ? -1 : pm - dmn > 6 ? 1 : 0);
        const url = new URL(m[1], "https://www.amr-geneve.ch/").href;
        const desc = clean(unent(((b.match(/class="content-performance">([\s\S]*?)<\/div>/) || [])[1] || "").replace(/<[^>]+>/g, " "))).replace(/^[.,\s]+/, "").slice(0, 400);
        const jam = /\bjam\b/i.test(title), school = /ateliers?/i.test(title);
        seen.set(url + d[1] + d[2], { title, start: `${year}-${d[2]}-${d[1]}T${tm[1] ? tm[1].padStart(2, "0") + ":" + tm[2] : "20:00"}`, end: null, url,
          place: "AMR Sud des Alpes, Rue des Alpes 10, 1201 Genève", geo: [46.2109, 6.1435], price: null, isFree: jam || school, desc,
          kind: jam ? "Jam session" : school ? "Student concert" : /ethno|musique du monde|world/i.test(title) ? "Concert" : "Jazz concert" });
      }
    }
    /* venue and price from each concert page (a few nights are elsewhere, e.g. at a co-producer's hall) */
    for (const x of [...seen.values()].filter(x => /performance\?id=/.test(x.url) && !x.isFree).slice(0, 40)) {
      const d = await get(x.url); bytes += d.body.length; followed++; const t = d.body.replace(/<[^>]+>/g, "|").replace(/\s+/g, " ");
      const lieu = (t.match(/Lieu :[|\s]*([^|]+)/) || [])[1]; const prix = (t.match(/Prix :[|\s]*([^|]+)/) || [])[1] || "";
      if (lieu && !/sud des alpes/i.test(lieu)) { x.place = clean(unent(lieu)) + ", Genève"; delete x.geo; }
      if (/libre|gratuit|free/i.test(prix)) x.isFree = true; else { const n = prix.match(/(\d+)\s*\.?-/); if (n) x.price = +n[1]; }
    }
    report.sources.push({ url: src.url, status: st, bytes, found: seen.size, followed, markers: "amr programme" });
    seen.forEach(x => raw.push({ ...x, src })); return;
  }
  /* "Book ahead" (owner, 8 Dec): a concert hall's own programme, read up to a year out (venues.mjs) */
  if (src.kind === "venue") {
    /* a few halls answer Node's fetch with 403 but serve curl normally */
    const fetchHall = async () => src.curl ? await new Promise(res => execFile("curl", ["-fgsL", "-m", "30", "-A", UA["user-agent"], "-H", "Accept-Language: " + UA["accept-language"], src.url], { maxBuffer: 2e7 }, (err, out) => res({ status: err ? "curl failed" : 200, body: err ? "" : String(out) })))
      : await get(src.url);
    /* one retry: a hall's page that fails tonight would otherwise drop its whole year from the app */
    let r0 = await fetchHall(); if (!r0.body) { await new Promise(r => setTimeout(r, 5000)); r0 = await fetchHall(); }
    let got = venueRead(src.venue, r0.body, src.url), bytes = r0.body.length, followed = 1;
    /* paged programmes (Tonhalle): "pageUrl" with {n}, read until a page adds nothing */
    if (src.pageUrl) for (let n = 2; n <= (src.pages || 12); n++) {
      const r = await get(src.pageUrl.replace("{n}", n)); followed++; bytes += r.body.length;
      const more = venueRead(src.venue, r.body, src.url).filter(x => !got.some(g => g.url === x.url && g.start === x.start));
      if (!more.length) break; got = got.concat(more);
    }
    /* a reader that knows each event's own place (Social Circle, Comedy Kiss) keeps it; a hall's uses the hall's */
    for (const x of got) raw.push({ ...x, place: x.place || src.place, geo: x.place ? null : src.geo, price: x.price ?? null,
      desc: x.desc || [x.support && !/^&|special guests?$|support$/i.test(x.support) ? "With " + x.support + "." : "", x.room ? "At " + x.room + "." : ""].filter(Boolean).join(" "), src });
    report.sources.push({ url: src.url, status: r0.status, bytes, found: got.length, followed, markers: "venue:" + src.venue });
    return;
  }
  /* Ice hockey: the National League's own fixture list covers Genève-Servette (Les Vernets) and the ZSC Lions
     (Swiss Life Arena). Only their home games, regular season and play-offs, not pre-season friendlies. */
  if (src.kind === "nlhockey") {
    const HOME = { "Genève-Servette HC": ["Patinoire des Vernets, Rue Hans-Wilsdorf 4, 1227 Genève", [46.1966, 6.1361]], "ZSC Lions": ["Swiss Life Arena, Vulkanstrasse 130, 8048 Zürich", [47.3954, 8.4800]] };
    const seen = new Map(); let st = 0, bytes = 0;
    const y = +TODAY.slice(0, 4) + (+TODAY.slice(5, 7) >= 7 ? 1 : 0);
    const r0 = await get("https://www.nationalleague.ch/api/games?season=" + y); st = r0.status; bytes += r0.body.length;
    let L = []; try { L = JSON.parse(r0.body); } catch {}
    for (const g of Array.isArray(L) ? L : []) {
      const h = HOME[g.homeTeamName]; if (!h || g.isExhibition || g.status === "finished") continue;
      const loc = new Date(g.date).toLocaleString("sv-SE", { timeZone: "Europe/Zurich" }).replace(" ", "T").slice(0, 16);
      if (loc.slice(0, 10) < TODAY) continue;
      const url = g.homeTeamName === "ZSC Lions" ? "https://www.zsclions.ch/1-mannschaft/spielplan/" : "https://www.gshc.ch/game-center";
      seen.set(g.gameId, { title: `${g.homeTeamName} vs ${g.awayTeamName}`, start: loc, end: null, url, place: h[0], geo: h[1], price: null,
        desc: `National League ice hockey: ${g.homeTeamName} at home against ${g.awayTeamName}. Tickets on the club's site; the atmosphere is best in the standing sections.`, kind: "Ice hockey match" });
    }
    report.sources.push({ url: src.url, status: st, bytes, found: seen.size, followed: 1, markers: "national league api" });
    seen.forEach(x => raw.push({ ...x, src })); return;
  }
  /* Servette FC: the club's calendar page, home games at the Stade de Genève */
  if (src.kind === "servette") {
    const MON = { janvier: 1, "février": 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, "août": 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, "décembre": 12, decembre: 12 };
    const seen = new Map(); const r0 = await get(src.url);
    for (const blk of r0.body.split('class="ds-c-Match ').slice(1)) {
      if (/data-ended="true"/.test(blk.slice(0, 200))) continue;
      const t = unent(blk.slice(blk.indexOf(">") + 1, 4000).replace(/<[^>]+>/g, "|")).replace(/\s+/g, " ").split("|").map(s => s.trim()).filter(Boolean);
      const dm = (t[0] || "").match(/(\d{1,2})\s+([a-zéû]+)\s+(\d{4})(?:,\s*(\d{1,2})h(\d{2}))?/i); if (!dm || !MON[dm[2].toLowerCase()]) continue;
      const comp = t[1] || "", stadium = t[2] || "", home = t[3] || "";
      if (!/stade de gen[eè]ve/i.test(stadium) || !/servette/i.test(home)) continue;
      const time = dm[4] ? dm[4].padStart(2, "0") + ":" + dm[5] : ((t.find(s => /^\d{1,2}:\d{2}$/.test(s)) || "").padStart(5, "0") || "");
      const away = t.slice(4).find(s => !/^\d{1,2}:\d{2}$|^\d+$|billet|^-$/i.test(s)) || "";
      const day = `${dm[3]}-${String(MON[dm[2].toLowerCase()]).padStart(2, "0")}-${dm[1].padStart(2, "0")}`; if (day < TODAY) continue;
      seen.set(day, { title: `Servette FC vs ${away}`.trim(), start: day + (time ? "T" + time : ""), end: null, url: src.url,
        place: "Stade de Genève, Route des Jeunes 16, 1212 Lancy", geo: [46.1774, 6.1278], price: null,
        desc: `${comp || "Football"}: Servette FC at home against ${away}. Tickets on servettefc.ch.`, kind: "Football match" });
    }
    report.sources.push({ url: src.url, status: r0.status, bytes: r0.body.length, found: seen.size, followed: 1, markers: "ds-c-Match" });
    seen.forEach(x => raw.push({ ...x, src })); return;
  }
  const r = await get(src.url); let items = [];
  if (r.body) {
    if (src.kind === "ics" || /^BEGIN:VCALENDAR/.test(r.body)) items = fromIcs(r.body);
    else for (const b of blobs(r.body)) { REFS = {}; walk(b, o => { for (const [k, v] of Object.entries(o)) if (/^[A-Z]\w+:[\w-]+$/.test(k) && v && typeof v === "object") REFS[k] = v; if (o.__typename && o.id) REFS[o.__typename + ":" + o.id] = REFS[o.__typename + ":" + o.id] || o; });
      const got = []; walk(b, o => { const x = fromApp(o) || fromLd(o); if (x) got.push(x); });
      /* JSON-LD and app data often describe the same event: keep the richer one */
      const byKey = new Map(); for (const x of got) { const k = String(x.start).slice(0, 16) + clean(x.title).slice(0, 30); const old = byKey.get(k); if (!old || (!old.geo && x.geo) || (!old.place && x.place)) byKey.set(k, x); }
      items.push(...byKey.values()); }
  }
  if (r.body && src.kind !== "meetup" && items.length < 3) {
    items.push(...microdata(r.body));
    if (/tribe-events|wp-json/.test(r.body)) { const t = await get(new URL("/wp-json/tribe/events/v1/events?per_page=50&start_date=" + TODAY, src.url).href); try { items.push(...fromTribe(JSON.parse(t.body))); } catch {} }
  }
  let followed = 0;
  if (r.body && src.kind !== "meetup" && items.length < 3) { /* open the individual event pages */
    const base = new URL(src.url); const seen = new Set();
    const hrefs = [...r.body.matchAll(/href=["']([^"'#]+)["']/g)].sort((x, y) => (/\/p\/[^"']+\.html/.test(y[1]) ? 1 : 0) - (/\/p\/[^"']+\.html/.test(x[1]) ? 1 : 0));
    for (const m of hrefs) { let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), base); } catch { continue; }
      if (u.hostname !== base.hostname || u.href === base.href || seen.has(u.href)) continue;
      if (!/(event|evenement|[eé]v[eé]nement|veranstaltung|agenda|manifestation|spectacle|konzert|concert|show|ausstellung|exposition|exhibition|termin|programm|spielplan|kalender|\/e\/|\/p\/|idE=)/i.test(u.pathname + u.search)) continue;
      if (/\.(jpg|png|pdf|css|js)$/i.test(u.pathname) || u.pathname.split("/").filter(Boolean).length < 2 && !u.search) continue;
      seen.add(u.href); if (seen.size >= 40) break; }
    const list = [...seen];
    for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(async u => { const d = await get(u); if (!d.body) return; followed++;
      for (const b of blobs(d.body)) walk(b, o => { const x = fromLd(o) || fromApp(o); if (x) { x.url = x.url || u; items.push(x); } });
      microdata(d.body).forEach(x => { x.url = x.url || u; items.push(x); }); }));
  }
  const mk = r.body ? ["ld+json", "schema.org/Event", "__NEXT_DATA__", "__NUXT__", "tribe-events", ".ics", "wp-json"].filter(k => r.body.includes(k)).join(" ") : "";
  report.sources.push({ url: src.url, status: r.status, bytes: r.body.length, found: items.length, followed, markers: mk });
  /* a hall listed in sources.json with its own address: its events are there, whatever the feed says */
  items.forEach(x => raw.push({ ...x, ...(src.place ? { place: src.place, geo: src.geo } : {}), src: src }));
}
/* meetupSkip holds slugs meetup.com answers with its "Group not found" placeholder. They are
   fetched from the group links inside index.html, so removing them from meetupExtra isn't enough. */
const skipG = new Set(cfg.meetupSkip || []);
const groups = new Set([...html.matchAll(/meetup\.com\/([A-Za-z0-9_-]+)\/events/g)].map(m => m[1]).concat(cfg.meetupExtra || []).filter(g => !skipG.has(g)));
const jobs = [...[...groups].map(g => ({ url: `https://www.meetup.com/${g}/events/`, kind: "meetup" })), ...cfg.pages];
/* Eventfrog rate-limits parallel requests: run those one after another, alongside the rest */
const frog = jobs.filter(j => /eventfrog\./.test(j.url)), rest = jobs.filter(j => !/eventfrog\./.test(j.url));
/* One bad page must not cost us the whole night: an unhandled throw anywhere in here rejects the
   batch, the script exits non-zero, the workflow never reaches its Save step and the app quietly
   keeps yesterday's events. Record the failure against the source instead, as cinema.mjs does. */
const harvestSafe = async j => { try { await harvest(j); } catch (e) { report.sources.push({ url: j.url, status: 0, bytes: 0, found: 0, followed: 0, markers: "FAILED: " + String(e && e.message || e).slice(0, 120) }); } };
const frogRun = (async () => { for (const j of frog) { await harvestSafe(j); await new Promise(r => setTimeout(r, 4000)); } })();
for (let i = 0; i < rest.length; i += 6) await Promise.all(rest.slice(i, i + 6).map(harvestSafe));
await frogRun;

const DE = /\b(und|von|nach|einem|einer|drei|akten|vom|am|den|dem|des|sich|wird|sind|ist|zu|der|die|das|mit|für|ein|eine|im|zum|zur|auf|bei|wir|ihr|nicht|oder|auch|ab|uhr|eintritt|anmeldung|führung|abend|kinder|markt)\b/gi;
const FR = /\b(et|le|la|les|des|du|avec|pour|une|un|dans|sur|nous|vous|soirée|entrée|libre|atelier|inscription|marché|gratuit|au|aux)\b/gi;
const EN = /\b(the|and|with|for|of|is|are|you|your|this|our|join|free|night|event)\b/gi;
const langOf = t => { const d = (t.match(DE) || []).length, f = (t.match(FR) || []).length, e = (t.match(EN) || []).length; if (e >= d && e >= f) return "en"; return d > f ? "de" : f > d ? "fr" : (/[äöüß]/i.test(t) ? "de" : /[éèêàç]/i.test(t) ? "fr" : "en"); };
const DEONLY = /\b(auf|in) (deutsch|deutscher sprache|mundart|schweizerdeutsch|dialekt)\b|sprache:? ?deutsch|\bin german\b|german[- ]language|\bmundart\b|züritüütsch|schwiizerdütsch|schweizerdeutsch|in swiss german|german only/i;
const SPOKEN = /bühne|bühnenprogramm|programm\b|solo\b|satire|humor|witz|theater|theatre|schauspiel|kabarett|cabaret|komödie|comedy|stand-?up|lesung|vortrag|führung|poetry slam|slam|hörspiel|musical|improtheater|podium|diskussion|lecture|talk\b/i;
/* ---------- normalise ---------- */
const norm = t => clean(t).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "").slice(0, 28);
const existing = new Set([...html.matchAll(/"day": ?"(\d{4}-\d{2}-\d{2})"[^{}]*?"title": ?"([^"]+)"/g)].map(m => m[1] + "|" + norm(m[2])));
const urlKey = u => /\.php\?|[?&](id[A-Z]?|event|e)=/.test(u) ? u.replace(/#.*$/, "") : u.replace(/[?#].*$/, "");
/* 33 · nightly quality check helpers */
const NOTEVENT = /\b(post it here|welcome thread|house rules|test event)\b/i;
const dayWords = new Map();
const NOISEWORD = /^(free|gratis|gratuit|kostenlos|place|places|platz|plaetze|spot|spots|seat|seats|ticket|tickets|left|last|limited|extra|more|added|neu|news|update|updated|repeat|again|sold|full|waitlist|only|open|join|more|\d+)$/i;
/* The pipeline's norm() squashes out spaces and truncates to 28 chars, which is right for an
   exact key but useless for comparing word by word, so titles get their own normaliser here. */
const twords = t => new Set(clean(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(w => w.length > 3));
const existingUrl = new Set([...html.matchAll(/"url": ?"([^"]+)"/g)].map(m => urlKey(m[1])));
/* day + venue, for sources that cover a single big hall. A hand-written entry for the night is
   always the better one ("Nico Santos — live at Hallenstadion", with a description), and the
   title dedupe above misses it because the scraped title is just "Nico Santos". */
const existingVenueDay = new Set([...html.matchAll(/"day": ?"(\d{4}-\d{2}-\d{2})"[^{}]*?"place": ?"([^",]+)/g)].map(m => m[1] + "|" + norm(m[2])));
const slug = s => clean(s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const SRCNAME = { "meetup.com": "Meetup", "eventbrite.ch": "Eventbrite", "eventbrite.com": "Eventbrite", "eventfrog.ch": "Eventfrog", "songkick.com": "Songkick" };
/* a hand-written multi-night run ("Indochine", 15–17 Dec, often without a dayEnd) covers the hall's one-row-per-night listing */
const ZH_AT = html.indexOf("const EVENTS_ZH"); /* hand-written Zurich entries live in their own list */
const existingRun = [...html.matchAll(/\{[^{}]*?"day": ?"\d{4}-\d{2}-\d{2}"[^{}]*\}/g)].map(m => { const o = m[0], f = k => (o.match(new RegExp('"' + k + '": ?"([^"]+)"')) || [])[1];
  return [norm(f("title") || "").slice(0, 12), f("day"), f("dayEnd") || f("day"), m.index > ZH_AT ? "zh" : "ge"]; });
const inRun = (title, day, city) => { const t = norm(title).slice(0, 12); return t.length >= 4 && existingRun.some(([n, a, b, c]) => n === t && c === city && day >= a && day <= (b > addD(a, 3) ? b : addD(a, 3))); };
const out = new Map(), seenVenue = new Set();
/* a pinned source (AMR's own programme) wins any duplicate: it has the right venue and price */
/* then the halls' own listings (right venue, sold-out flag), so the same copy wins every night */
raw.sort((a, b) => (b.src.pin ? 2 : b.src.far ? 1 : 0) - (a.src.pin ? 2 : a.src.far ? 1 : 0));
for (const x of raw) {
  const s = when(x.start); if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)) { drop("no date"); continue; }
  const e = when(x.end); const title = clean(x.title).slice(0, 110);
  if (!title || BAD.test(title + " " + (x.organizer || ""))) { drop("not relevant"); continue; }
  if (NICHE.test(title + " " + (x.organizer || "") + " " + String(x.desc || "").slice(0, 300))) { drop("niche (card games, wargaming…)"); continue; }
  if (/suitable for children|for children aged|adapt[ée]e?s? aux enfants|pour les enfants|en famille|famili(?:e|en)sport|kindgerecht|für kinder|kinder ab|ab \d+ jahren|dès \d+ ans|pour enfants|jeune public|familienführung|for kids/i.test(String(x.desc || "").slice(0, 400))) { drop("children's event"); continue; }
  /* ends after midnight (e.g. 21:00–04:00) = still a one-night event on the day it starts */
  const overnight = e && e.day > s.day && addD(s.day, 1) === e.day && (!e.time || e.time <= "12:00");
  const multi = e && e.day > s.day && !overnight;
  const lastDay = multi ? e.day : s.day;
  if (lastDay < TODAY) { drop("past"); continue; }
  if (s.day > (x.src.far ? FAR_UNTIL : BIG_UNTIL)) { drop("far future"); continue; }
  const exhibit = /Exhibition/i.test(x.type || "") || (multi && (Date.parse(e.day) - Date.parse(s.day)) / 864e5 >= 6);
  const gc = x.src.kind === "meetup" ? (/z[uü]e?rich/i.test(x.src.url) ? "zh" : /lausanne/i.test(x.src.url) ? null : /gen[eè]v|geneva/i.test(x.src.url) ? "ge" : x.src.city) : x.src.city;
  const ptmp = placeOf(x.geo, x.place, gc, title);
  if (ptmp && ptmp.city === "zh") { const t = title + " " + clean(x.desc).slice(0, 400); if (DEONLY.test(t) || (SPOKEN.test(t) && langOf(t) === "de" && !/english|englisch|übertitel|surtit/i.test(t))) { drop("Zurich: German-only spoken event", x); continue; } }
  const pl = placeOf(x.geo, x.place, gc, title) || (gc && /^\s*$/.test(x.place || "") ? null : null); if (!pl) { drop(x.geo ? "too far" : "unknown place", x); continue; }
  let p, day = s.day < TODAY && multi ? TODAY : s.day;
  if (x.src.far && day > LAST) p = "big"; /* a year of concerts in "Book ahead"; the next two weeks stay in their week */
  else if (exhibit && !x.src.far) { p = "on"; }
  else if (day <= LAST) { p = periodOf(day); if (!p) { drop("outside weeks"); continue; } }
  else if (x.src.big && day <= BIG_UNTIL) p = "big";
  else { drop("later than 2 weeks"); continue; }
  if (dow(day) >= 1 && dow(day) <= 5 && s.time && s.time < "17:30" && !multi) { drop("weekday daytime"); continue; }
  const url = urlKey(x.url || x.src.url);
  const key = day + "|" + norm(title);
  if (existing.has(key) || existingUrl.has(url)) { drop("already in app"); continue; }
  if (x.src.far && inRun(title, day, pl.city)) { drop("already in app"); continue; }
  if ((x.src.kind === "hallenstadion" || x.src.far) && existingVenueDay.has(day + "|" + norm(String(x.place || "").split(",")[0]))) { drop("already in app"); continue; }
  if (out.has(key)) { drop("duplicate: same title and day", x); continue; }
  /* 33 · forum threads that Meetup lists as if they were events. */
  if (NOTEVENT.test(title)) { drop("a forum post, not an event", x); continue; }
  /* 33 · the same thing posted twice with slightly different wording, which the exact title key
     misses: "Ice Climbing beginner course" and "Ice climbing beginner course *2 Places". */
  /* Only a cross-post counts: one title is the other plus words that carry no meaning of their
     own ("*2 Places free*"). Anything else that distinguishes the two — "in English", "nocturne",
     "(2e représentation)", "Oerlikon" — means they are different events and both stay. A plain
     overlap threshold cannot make that distinction: a three-word title against the same title
     plus one word scores 0.75 either way, so a museum running one tour in French and one in
     English on the same day would lose the English one. Keyed by city as well as day, or a
     Geneva event would suppress the Zurich one with the same name. */
  const tw = twords(title);
  const vkey = day + "|" + (s.time || "") + "|" + norm(String(x.place || "").split(",")[0]);
  if (tw.size >= 3) {
    const dkey = pl.city + "|" + day;
    const prior = dayWords.get(dkey) || [];
    const hit = prior.find(p => {
      const shared = [...tw].filter(w => p.words.has(w)).length;
      if (shared < 3 || (shared !== tw.size && shared !== p.words.size)) return false;
      const extra = [...(tw.size > p.words.size ? tw : p.words)].filter(w => !(tw.size > p.words.size ? p.words : tw).has(w));
      /* identical word sets mean the titles differ only in words too short to compare —
         initials or a surname, as in two inaugural lectures — so treat them as different. */
      return extra.length > 0 && extra.every(w => NOISEWORD.test(w));
    });
    if (hit) {
      /* the cleaner title wins, not whichever happened to be parsed first */
      if (tw.size >= hit.words.size) { drop("near-duplicate title", x); continue; }
      /* The loser's venue key has to go with it. A cross-post from one site shares day, time and
         venue, so leaving it behind makes the venue check below drop the winner too and the pair
         disappears with no drop recorded. */
      out.delete(hit.key); seenVenue.delete(hit.vkey); drop("near-duplicate title");
      hit.words = tw; hit.key = key; hit.vkey = vkey;
    } else dayWords.set(dkey, prior.concat([{ words: tw, key, vkey }]));
  }
  if (s.time && x.place && seenVenue.has(vkey)) { drop("duplicate: same venue and time", x); continue; } seenVenue.add(vkey);
  const free = x.isFree === true || x.price === 0 || x.price === "0" || /\b(free|gratuit|gratis|kostenlos)\b/i.test(title);
  const price = free ? "Free" : x.price ? `${x.cur || "CHF"} ${Math.round(+x.price) || x.price}` : "Price to check";
  const cat = catsOf(title, x.desc, x.src.kind, x.src.url || x.url);
  const tE = e && e.time && !multi ? "–" + e.time : "";
  const whenTxt = p === "on" ? `Until ${nice(lastDay)}` : p === "big" ? `${nice(day)}${s.time ? " · " + s.time : ""}` : `${DN[dow(day)]} ${+day.slice(8)}${s.time && s.time !== "00:00" ? " · " + s.time + tE : ""}`;
  const _ag = ageOf(title + " " + (x.desc || ""));
  const ev = { id: `a-${pl.city}-${slug(title)}-${day.slice(5)}`, p, day, when: whenTxt, title, url, place: cleanPlace(x.place).replace(/^(autre lieu|other venue|divers lieux|lieu à définir)\s*,\s*/i, "").split(/,\s*/).filter((x, i, A) => !i || x.toLowerCase() !== A[i - 1].toLowerCase()).join(", ").slice(0, 120) || pl.townName || (pl.city === "ge" ? "Geneva" : "Zurich"), trip: pl.trip, price, cat, zone: pl.zone, city: pl.city, desc: (_ag ? "Age range: " + _ag + ". " : "") + (short(x.desc) || ""), auto: 1, src: SRCNAME[host(url)] || host(url) };
  if (x.geo) ev.geo = x.geo.map(v => Math.round(v * 1e4) / 1e4);
  if (multi) ev.dayEnd = e.day; if (free) ev.free = true; if (cat.includes("chien")) ev.dog = true;
  if (x.src.kind === "meetup" && x.organizer) ev.grp = clean(x.organizer);
  if (x.kind) { ev.kind = x.kind; ev.ks = 1; }
  if (x.soldOut || /\b(?:ausverkauft|sold ?out|complet)\b/i.test(title)) ev.so = 1;
  /* owner, 15 Dec: say when tickets are going, but only when the hall itself says so */
  else if (x.few) ev.few = 1;
  if (/\b(?:zusatz(?:show|konzert|vorstellung|termin)|date suppl[ée]mentaire|nouvelle date|extra (?:show|date|concert)|second show|new date added)\b/i.test(title + " " + String(x.desc || "").slice(0, 200))) ev.xtra = 1;
  /* a hall's concert is never a dog outing, whatever the support act is called ("Chien Bleu") */
  if (x.src.far) { delete ev.dog; if (Array.isArray(ev.cat)) ev.cat = ev.cat.filter(c => c !== "chien"); } /* a source that knows what it lists (AMR, club fixtures) says so */
  out.set(key, ev);
}
const FARH = new Set((cfg.pages || []).filter(p => p.far).map(p => host(p.url)).filter(Boolean));
let events = [...out.values()];
/* A hall's run of nights (Cirque du Soleil ×4, Disney sur Glace ×3) shares one page: one row with its nights listed */
{ const runs = new Map();
  for (const e of events) if (e.p === "big" && FARH.has(host(e.url))) { const k = e.url + "|" + norm(e.title); (runs.get(k) || runs.set(k, []).get(k)).push(e); }
  const gone = new Set();
  for (const L of runs.values()) { if (L.length < 2) continue; L.sort((a, b) => a.day.localeCompare(b.day));
    const days = [...new Set(L.map(e => e.day))]; if (Date.parse(days[days.length - 1]) - Date.parse(days[0]) > 14 * 864e5) continue;
    const a = L[0]; a.dayEnd = days[days.length - 1]; a.when = nice(a.day) + " – " + nice(a.dayEnd);
    a.desc = ("Nights: " + days.map(d => nice(d)).join(", ") + ". " + (a.desc || "")).trim(); if (L.some(e => !e.so)) delete a.so;
    L.slice(1).forEach(e => gone.add(e)); }
  if (gone.size) { events = events.filter(e => !gone.has(e)); report.mergedRuns = gone.size; } }
/* the same event listed by two sites (e.g. a Meetup group and lesgenevois): same city, day and start time, and their words overlap.
   Runs again after descriptions are enriched and translated. */
function dedupeSites() { const STOP = new Set("the and for with from your this that every each will des les une pour avec dans sur par aux est qui que vous nous gratuit gratuite free".split(" "));
  const words = e => new Set(String(e.title + " " + (e.titleEn || "") + " " + (e.desc || "").slice(0, 200)).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{4,}/g)?.filter(w => !STOP.has(w)) || []);
  const t0 = e => (String(e.when).match(/(\d{1,2}:\d{2})/) || [])[1] || "";
  const PINH = new Set((cfg.pages || []).filter(p => p.pin).map(p => host(p.url)));
  const rank = e => (PINH.has(host(e.url)) ? 5 : 0) + (e.src === "Meetup" ? 2 : 0) + ((e.desc || "").length > 120 ? 1 : 0) + (/^https?:\/\/[^/]*(lesgenevois|eventfrog)/.test(e.url) ? 0 : 0.5);
  const drop2 = new Set(); const by = {};
  for (const e of events) { const k = e.city + e.day + t0(e); (by[k] = by[k] || []).push(e); }
  for (const g of Object.values(by)) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i], b = g[j]; if (drop2.has(a.id) || drop2.has(b.id) || !t0(a)) continue;
    const wa = words(a), wb = words(b); let n = 0; wb.forEach(w => { if (wa.has(w)) n++; });
    const tws = e => new Set((String(e.title).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{4,}/g) || []).filter(w => !STOP.has(w)));
    const ta = tws(a), tb = tws(b); let nt = 0; tb.forEach(w => { if (ta.has(w)) nt++; });
    if (n >= 5 || (n >= 4 && n >= 0.35 * Math.min(wa.size, wb.size)) || nt >= 3) { const lose = rank(a) >= rank(b) ? b : a; drop2.add(lose.id); drop("same event on two sites", { title: lose.title, start: lose.day, place: lose.place, src: { url: lose.url } }); } }
  events = events.filter(e => !drop2.has(e.id)); }
dedupeSites();
/* pool limit per city per day (the 40-a-day cut now happens per person in the app); meeting people, creative, markets and Meetup first */
/* Ticketed halls score nothing on the rules below, so once a day fills up they are the first
   thing cut — which quietly undid the Kaufleuten and Hallenstadion coverage. Give them a lift. */
const BIGV = new Set((cfg.pages || []).filter(p => p.big).map(p => host(p.url)).filter(Boolean));
/* sources the owner wants never cut (AMR is next door) */
const PIN = new Set((cfg.pages || []).filter(p => p.pin).map(p => host(p.url)).filter(Boolean));
const pri = e => (PIN.has(host(e.url)) ? 6 : 0) + (e.src === "Meetup" ? 3 : 0) + ((e.cat || []).some(c => /rencontre|creatif|marche/.test(c)) ? 2 : 0) + (e.free ? 1 : 0) + (BIGV.has(host(e.url)) ? 2 : 0);
/* Fill each day by taking the best remaining event from every source in turn, rather than
   sorting the whole day by score and cutting at 40. A plain sort let one bulk listing take
   most of a full day: on a Saturday, 15 nightlife entries from a single site displaced the
   Grand Theatre rehearsal, the Concours de Geneve laureates and "L'ADC fete ses 40 ans",
   all of which scored exactly the same. The old tie was broken by harvest arrival order,
   which is non-deterministic (sources are fetched six at a time), so which listings
   survived changed from night to night for no reason the owner could see. */
const srcKey = e => host(e.url) || e.src || "?";
/* Events hidden by hand in curated.json still took up a slot in a full day, so a day could
   evict a Grand Theatre listing to make room for something the app then refused to show.
   They go to the back of their source's queue, so they are the first thing cut. */
let cur = {}; try { cur = JSON.parse(rd("data/curated.json")); } catch {}
const hiddenById = new Set(cur.drop || []);
/* Owner decision 18 Nov: the app still shows at most 40 per city per day, but the phone picks which 40
   from each person's interests (index.html, "Batch 11"). So this is now only a size limit on the shipped
   pool, set well above a busy Geneva day (~65), and the order below only matters past it. */
const CAP = 100, SOFT = 40;
const cells = new Map();
for (const e of events) { const k = e.city + e.day + e.p; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(e); }
const keep = new Set();
for (const list of cells.values()) {
  if (list[0].p === "on" || list[0].p === "big") { for (const e of list) keep.add(e); continue; }
  const sorted = list.slice().sort((a, b) => (hiddenById.has(a.id) ? 1 : 0) - (hiddenById.has(b.id) ? 1 : 0) || pri(b) - pri(a) || String(a.id).localeCompare(String(b.id)));
  /* First pass takes the best events but lets no single site hold more than SOFT of the day, so
     one bulk listing cannot own a Friday. Giving every site an equal share instead was worse:
     the curated agenda only publishes for the coming weekend, so on exactly the days it covers
     it was cut to an eighth of the day alongside sites that had nothing to say. The second pass
     hands any slots nobody else wanted back to whoever is left. */
  const used = new Map(); let n = 0;
  for (const e of sorted) {
    if (n >= CAP) break;
    const s = srcKey(e); if ((used.get(s) || 0) >= SOFT) continue;
    used.set(s, (used.get(s) || 0) + 1); keep.add(e); n++;
  }
  for (const e of sorted) { if (n >= CAP) break; if (!keep.has(e)) { keep.add(e); n++; } }
}
/* the cap used to discard silently, with no report entry, so a day quietly losing curated
   listings looked identical to a day where nothing was found */
for (const e of events) if (!keep.has(e)) drop("day full (" + CAP + " per city per day)", { title: e.title, start: e.day, place: e.place, src: { url: e.url } });
events = events.filter(e => keep.has(e));
report.kept = events.length;

/* ---------- how well known is each act (scripts/fame.mjs) ---------- */
/* Concerts and shows get a tier: 1 big name, 2 known, 3 smaller. A smaller gig months away is not
   something to book ahead, so it leaves "Book ahead"; it comes back as a normal event once it is
   within the next two weeks (this runs every night), and is then shown only to people it suits. */
{
  const SHOWK = /concert|comedy|musical|show|opera|op[ée]ra|ballet|konzert|kabarett/i;
  const isConcert = e => e.p === "big" || SHOWK.test(e.kind || "") || BIGV.has(host(e.url));
  await rateActs(events, { today: TODAY, report, isConcert });
  const before = events.length;
  events = events.filter(e => { if (e.p === "big" && e.tier === 3) { drop("smaller gig, months away (comes back within two weeks)", { title: e.title, start: e.day, place: e.place, src: { url: e.url } }); return false; } return true; });
  report.smallGigsLater = before - events.length;
}

/* ---------- weather (Open-Meteo, free) ---------- */
const wx = { ge: {}, zh: {} };
for (const c of ["ge", "zh"]) {
  const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${CITY[c][0]}&longitude=${CITY[c][1]}&daily=temperature_2m_max,precipitation_probability_max&timezone=Europe%2FZurich&forecast_days=14`);
  try { const j = JSON.parse(r.body).daily; j.time.forEach((d, i) => { wx[c][d] = [Math.round(j.temperature_2m_max[i]), j.precipitation_probability_max[i] ?? 0]; }); } catch { report.weather = "failed " + r.status; }
}
const wetNote = (c, p) => { const wet = []; for (let d = p.from; d <= p.to; d = addD(d, 1)) if ((wx[c][d] || [])[1] >= 50) wet.push(DN[dow(d)]); return wet.length ? `Rain likely ${wet.length > 2 ? "most days" : wet.join(" and ")}.` : ""; };

/* ---------- places on the map (free Photon geocoder, cached in data/geo.json) ---------- */
let GEO = {}; try { GEO = JSON.parse(rd("data/geo.json")); } catch {}
const want = new Set();
const TRIPMAP = {}; for (const m of html.matchAll(/\{"id": ?"((?:zh-)?[a-z0-9-]+)", ?"name": ?"[^"]*", ?"kind"[\s\S]{0,6000}?"map": ?"([^"]+)"/g)) { TRIPMAP[m[1]] = m[2]; want.add(m[2]); }
const mq = html.match(/const MAPQ\s*=\s*(\{[\s\S]*?\});/); try { Object.values(JSON.parse(mq[1])).forEach(v => want.add(v)); } catch {}
const mqz = html.match(/const MAPQ_ZH\s*=\s*(\{[\s\S]*?\});/); try { Object.values(JSON.parse(mqz[1])).forEach(v => want.add(v)); } catch {}
for (const m of html.matchAll(/"place": ?"([^"]{6,140})"/g)) want.add(m[1]);

let looked = 0;
for (const q of want) {
  if (q in GEO || looked >= 250) continue; looked++;
  const r = await get("https://photon.komoot.io/api/?limit=1&lat=46.8&lon=7.4&q=" + encodeURIComponent(q));
  try { const f = JSON.parse(r.body).features[0]; GEO[q] = f ? f.geometry.coordinates.slice().reverse().map(v => Math.round(v * 1e4) / 1e4) : null; } catch { GEO[q] = null; }
  await new Promise(z => setTimeout(z, 120));
}
report.geocoded = looked;
/* day-trip weather at the destination (Open-Meteo, 14 days) */
const twx = {}; const tids = Object.keys(TRIPMAP).filter(id => GEO[TRIPMAP[id]]);
for (let i = 0; i < tids.length; i += 25) {
  const b = tids.slice(i, i + 25), ll = b.map(id => GEO[TRIPMAP[id]]);
  const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${ll.map(x => x[0]).join(",")}&longitude=${ll.map(x => x[1]).join(",")}&daily=temperature_2m_max,precipitation_probability_max&timezone=Europe%2FZurich&forecast_days=14`);
  try { let j = JSON.parse(r.body); if (!Array.isArray(j)) j = [j]; j.forEach((x, k) => { const o = twx[b[k]] = {}; x.daily.time.forEach((d, n) => o[d] = [Math.round(x.daily.temperature_2m_max[n]), x.daily.precipitation_probability_max[n] ?? 0]); }); } catch { report.tripWeather = "failed " + r.status; }
}
const tgeo = {}; for (const id in TRIPMAP) if (GEO[TRIPMAP[id]]) tgeo[id] = GEO[TRIPMAP[id]];

/* Only single-stage halls, where one night means one event and a hand-written entry is certainly
   the same show as a scraped one. A square, a street or an arts centre can host several different
   things on one day, so day+venue must not be treated as proof of a duplicate there. */
const BIGHALL = /hallenstadion|kongresshaus|opernhaus|tonhalle|samsung hall|the hall\b/i;
/* ---------- weekly curation (written by the short Claude run) ---------- */
const fresh = cur.week === MON;
const notes = { ge: {}, zh: {} };
for (const p of periods) for (const c of ["ge", "zh"]) notes[c][p.id] = (fresh && cur.notes && cur.notes[c] && cur.notes[c][p.id]) || wetNote(c, p);
periods.forEach(p => { p.note = notes.ge[p.id]; });
const add = (cur.add || []).filter(e => (e.dayEnd || e.day) >= TODAY).map(e => ({ ...e, p: e.p === "big" || e.p === "on" ? e.p : periodOf(e.day < TODAY ? TODAY : e.day) || "later" }));
/* The weekly curation is merged after the harvest has already deduped, so a hand-written entry
   and a scraped one for the same night at the same hall both survive — the titles differ
   ("Nico Santos" vs "Nico Santos — live at Hallenstadion") so the title key never matches.
   The hand-written one is the better entry, so drop the scraped night it covers. */
{
  const curVenueDay = new Set(add.filter(e => e.place && BIGHALL.test(String(e.place))).map(e => e.day + "|" + norm(String(e.place).split(",")[0])));
  if (curVenueDay.size) {
    const before = events.length, gone = [];
    events = events.filter(e => {
      const hit = e.auto && e.place && BIGHALL.test(String(e.place)) && curVenueDay.has(e.day + "|" + norm(String(e.place).split(",")[0]));
      if (hit) gone.push(e.day + " " + e.title);
      return !hit;
    });
    if (before !== events.length) { report.curatedOverlap = before - events.length; report.curatedOverlapDropped = gone; }
  }
}

/* ---------- English: translate German/French titles and descriptions (free MyMemory API, cached in data/tr.json) ---------- */
let TR = {}; try { TR = JSON.parse(rd("data/tr.json")); } catch {}
let budget = 40000, trCount = 0;
async function toEn(t) {
  t = String(t || "").trim(); if (!t) return t;
  const l = langOf(t); if (l === "en") return null;
  const key = l + ":" + t; if (key in TR) return TR[key];
  if (budget - t.length < 0) return null; budget -= t.length;
  const r = await get(`https://api.mymemory.translated.net/get?langpair=${l}|en&de=bot%40users.noreply.github.com&q=${encodeURIComponent(t.slice(0, 480))}`);
  try { const j = JSON.parse(r.body); const out = j.responseData && j.responseData.translatedText; if (out && !/MYMEMORY WARNING|QUERY LENGTH/i.test(out) && j.responseStatus == 200) { TR[key] = clean(out); trCount++; return TR[key]; } } catch {}
  return null;
}
async function titleEn(t, city) {
  t = String(t || "").trim(); if (t.length < 4 || / @ /.test(t)) return null;
  if ((t.match(EN) || []).length) return null;
  const l = city === "zh" ? "de" : "fr";
  const key = l + ":" + t; if (key in TR) return TR[key];
  if (budget - t.length < 0) return null; budget -= t.length;
  const r = await get(`https://api.mymemory.translated.net/get?langpair=${l}|en&de=bot%40users.noreply.github.com&q=${encodeURIComponent(t)}`);
  try { const j = JSON.parse(r.body); const out = j.responseData && j.responseData.translatedText; if (out && j.responseStatus == 200 && !/MYMEMORY WARNING/i.test(out)) { TR[key] = clean(out); trCount++; return TR[key]; } } catch {}
  return null;
}
/* hand-picked events in the app: translate their names too */
const tEn = {};
for (const m of html.matchAll(/\{"id": ?"([a-z0-9@-]+)", ?"p": ?"[^"]*"[^{}]*?"title": ?"([^"]+)"/g)) {
  const city = m[1].startsWith("zh-") ? "zh" : "ge"; const t = await titleEn(m[2], city);
  if (t && norm(t) !== norm(m[2])) tEn[m[1]] = t.slice(0, 110);
}
/* weak descriptions ("Pièce de théâtre", "Feature film as part of …"): read the event's own page for a real synopsis (cached in data/desc.json) */
let DESC = {}; try { DESC = JSON.parse(rd("data/desc.json")); } catch {}
const WEAK = /dans le cadre du festival|^(pi[eè]ce de th[ée][aâ]tre|th[ée][aâ]tre|spectacle|concert|exposition|film|projection|ausstellung|konzert|theater)\.?$|\bfilm as part of|film session|short film|film (?:as part of|in the framework of)|as part of the .{0,40}festival\.?$/i;
const JUNK = /\\"|className|\$\d+[a-z]?\\?"|\]\}\]|\{\\?"\w+\\?":/;
const metaDesc = h => { const c = [];
  /* Next.js pages (lesgenevois.com etc.) keep the real text inside the page data as "text":"…" */
  const nx = [...h.matchAll(/\\"text\\":\\"([\s\S]{80,3000}?)\\"[,}]/g)].map(m => m[1].replace(/\\\\n/g, " ").replace(/\\\\"/g, '"').replace(/\\\\u[\da-f]{4}/gi, x => String.fromCharCode(parseInt(x.slice(3), 16))).replace(/\*\*/g, "").replace(/^\s*\d+\s*min\.?[^A-Za-zÀ-ÿ“"]*/, "").replace(/^[\s\S]{0,160}?\((?:[A-Z]{2}(?:,\s*)?)+\)\s*/, "")).filter(x => !/cookie|newsletter/i.test(x) && !JUNK.test(x));
  if (nx.length) return clean(nx.sort((a, b) => b.length - a.length)[0]); for (const m of h.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:description|description|twitter:description)["'][^>]*content=["']([^"']{40,})["']/gi)) c.push(m[1]);
  for (const m of h.matchAll(/<meta[^>]+content=["']([^"']{40,})["'][^>]*(?:property|name)=["'](?:og:description|description)["']/gi)) c.push(m[1]);
  for (const m of h.matchAll(/"description"\s*:\s*"((?:[^"\\]|\\.){60,1500})"/g)) { try { c.push(JSON.parse('"' + m[1] + '"')); } catch {} }
  const body = h.replace(/<(script|style|nav|footer|header|form)[\s\S]*?<\/\1>/gi, " "); const ps = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => clean(m[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#0?39;|&rsquo;/g, "'").replace(/&amp;/g, "&"))).filter(x => x.length >= 80 && !/cookie|newsletter|inbox|abonne|subscribe|javascript|copyright|©/i.test(x));
  if (ps.length) c.push(ps.slice(0, 2).join(" "));
  return c.map(x => clean(x.replace(/&#0?39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<[^>]+>/g, " "))).filter(x => x.length >= 40 && !JUNK.test(x) && !/cookie|javascript|newsletter|inbox|delivered to your|abonnez|subscribe/i.test(x)).sort((a, b) => b.length - a.length)[0] || ""; };
{ const todo = events.concat(add).filter(e => e.url && (!e.desc || e.desc.length < 70 || WEAK.test(e.desc.trim())) && !/songkick|meetup\.com|hallenstadion\.ch/.test(e.url)).slice(0, 140);
  for (let i = 0; i < todo.length; i += 6) await Promise.all(todo.slice(i, i + 6).map(async e => {
    let d = DESC[e.url]; if (d != null && (/inbox|newsletter|delivered to your|boîte|chaque lundi|meilleur de gen|dans le cadre du festival/i.test(d) || JUNK.test(d) || d.length < 100)) d = null; if (d == null) { const r = await get(e.url); d = r.body ? metaDesc(r.body) : ""; DESC[e.url] = d; }
    const fest = (String(e.desc || "").match(/(?:dans le cadre du|as part of the|im rahmen des?)\s+((?:festival\s+)?[^.,;]{3,60}?festival|festival\s+[^.,;]{3,50})/i) || [])[1];
    if (d && d.length > (e.desc || "").length) e.desc = (fest ? "Part of " + fest.replace(/^festival\s+(.*)$/i, "$1 Festival") + ". " : "") + short(d, 300); }));
  report.descEnriched = todo.length; fs.writeFileSync(new URL("data/desc.json", root), JSON.stringify(DESC)); }
events.concat(add).forEach(e => { if (JUNK.test(e.desc || "")) e.desc = ""; });
dedupeSites(); report.kept = events.length;
for (const e of events.concat(add)) {
  const tt = (e.src === "Songkick" || / @ /.test(e.title)) ? null : ((await toEn(e.title)) || (await titleEn(e.title, e.city))); if (tt && norm(tt) !== norm(e.title)) e.titleEn = tt.slice(0, 110);
  if (e.desc) { const dd = await toEn(e.desc); if (dd) e.desc = dd; }
}
report.translated = trCount;

/* first time each event was seen (for "new events" messages) */
let SEEN = {}; try { SEEN = JSON.parse(rd("data/seen.json")); } catch {}
const allNow = events.concat(add); allNow.forEach(e => { if (!SEEN[e.id]) SEEN[e.id] = TODAY; });
const liveIds = new Set(allNow.map(e => e.id)); for (const k in SEEN) if (!liveIds.has(k) && SEEN[k] < addD(TODAY, -30)) delete SEEN[k];
allNow.forEach(e => { e.seen = SEEN[e.id]; });
let dead = []; try { const L = JSON.parse(rd("data/links.json")); dead = Object.entries(L).filter(([, [st]]) => st === "ERR" || (st >= 400 && ![401, 403, 405, 406, 429].includes(st))).map(([u]) => u); } catch {}
/* ---------- festivals (scripts/festivals.json): hand-kept facts, plus "sold out" read off each site ---------- */
let FEST = []; try { const F = JSON.parse(rd("scripts/festivals.json")); FEST = (F.list || []).filter(f => f.to >= TODAY);
  for (const f of FEST) { const r = await get(f.url); const t = clean(String(r.body || "").replace(/<[^>]+>/g, " ")).slice(0, 60000);
    const y = String(F.year), otherYear = new RegExp("\\b20(?!" + y.slice(2) + ")\\d\\d\\b");
    /* only this year's edition: "Paléo 2026 is sold out!" must not mark 2027 sold out */
    /* "programme complet 2027" is not sold out: only phrases that say the tickets are gone */
    const near = [...t.matchAll(/[^.!?]{0,90}(?:\b(?:est|sont|affiche) complets?\b|\bcomplet\s*!|\bausverkauft\b|\bsold[- ]out\b)[^.!?]{0,90}/gi)].map(m => m[0]).filter(x => !/programme complet/i.test(x));
    if (near.some(x => x.includes(y) && !otherYear.test(x.split(y).join(" ")))) f.so = 1;
    f.st = r.status; }
  report.festivals = FEST.map(f => f.id + ":" + f.st + (f.so ? " sold out" : ""));
} catch (e) { report.festivals = "failed " + e.message; }
const AUTO = { fest: FEST, tEn, dead, generated: new Date().toISOString(), week: MON, periods, notesZh: notes.zh, wx, twx, tgeo, geo: Object.fromEntries(Object.entries(GEO).filter(([, v]) => v)), events: events.concat(add), edits: cur.edits || {}, drop: cur.drop || [], picks: fresh ? cur.picks || [] : [] };
fs.mkdirSync(new URL("data/", root), { recursive: true });
fs.writeFileSync(new URL("data/geo.json", root), JSON.stringify(GEO));
fs.writeFileSync(new URL("data/tr.json", root), JSON.stringify(TR));
fs.writeFileSync(new URL("data/seen.json", root), JSON.stringify(SEEN));
fs.writeFileSync(new URL("auto.js", root), "window.AUTO=" + JSON.stringify(AUTO) + ";\n");
fs.writeFileSync(new URL("data/auto.json", root), JSON.stringify({ week: MON, periods, events: AUTO.events.map(({ id, p, day, when, title, place, price, cat, city, zone, src, desc, url }) => ({ id, p, day, when, title, place, price, cat, city, zone, src, desc: desc.slice(0, 160), url })) }, null, 0).replace(/\},\{/g, "},\n{"));
report.byCity = { ge: events.filter(e => e.city === "ge").length, zh: events.filter(e => e.city === "zh").length };
report.samples = samples;
report.sources.sort((a, b) => b.found - a.found);
fs.writeFileSync(new URL("data/report.json", root), JSON.stringify(report, null, 1));
console.log(`kept ${events.length} (ge ${report.byCity.ge}, zh ${report.byCity.zh})`, JSON.stringify(report.dropped));
