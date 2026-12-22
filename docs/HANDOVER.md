# Out & About – handover for a new Claude session

Owner: not a developer. Wants short, clear, click-by-click steps. Changes go live only when she says so.
Live app: https://rracc282.github.io/out-and-about/ (repo rracc282/out-and-about, GitHub Pages from `main`).

## How we work (keep this)
1. Build each batch on a branch `batch-N` and push it (not live).
2. Test with Playwright (Chromium at /opt/pw-browsers/chromium; block network with `page.route`; `page.clock.install` to fake the date). Check iPhone sizes 393, 375 and 320 px, light and dark.
3. Independent review ("challenger"): a fresh agent does three passes: (a) the owner's phone walkthrough first, (b) a code read of the diff, (c) a data sweep, then the walkthrough again. Findings are tagged blocker / should-fix / nit; verdict Ship / Fix first. Then one short re-check after fixes. Only for batches that change looks or behaviour.
4. Merge to `main` and push = publish. Bump the cache name in `sw.js` (currently oa-v100) on every publish.
5. Never put secrets in the repo (Supabase secret key, database password). Event names stay in their original language; the interface is in English.

## Code map
- `index.html`: one big file. Later `<script>` blocks wrap earlier functions (render, gloss, openSetup, filterOk, persist, adopt…). Add new blocks at the end. The Batch 5 CSS block sits before `/* toasts: above the tab bar` in the last `<style>`.
- Plan tab: the IIFE "Plan tab: a ready-made weekend…" (slots, fits(), score(), build(), view(), sheets). `window.OA` exposes MOODS/NEVER/prof.
- Data: `auto.js` (nightly events, picks, weather), `cine.js` (cinema), `data/curated.json`, `data/hikes.json` + `hikes/*.gpx`.
- Workflows: harvest.yml (nightly events), weather.yml (hourly), hikes.yml, cinema.yml, notify.yml.
- Fonts are bundled in `fonts/`; icons are icon-192/512, icon-maskable-512, apple-touch-icon, favicon-32.

## Done
Batches 1–5 are live: plan basics, preferences, labels and data cleanup, inviting friends (invite links, Back button, OG image), looks (icons, dark mode, iPhone pass).

Batch 6 is built on branch `batch-6`, not live:
- **37** Zurich "beta": a note under the header whenever Zurich is in view (including "Both"); dismissing it collapses it to a permanent "Zurich beta" chip that reopens on tap. Deliberately *not* in the title row — that row is nowrap at 320 px and an extra chip there overlaps the settings button.
- **39** Cinema screenings and ticketed ("big") shows are now Plan candidates, in both cities. A screening is wrapped as an event-shaped object so `fits()`/`score()`/the cards work unchanged; keeping one writes to `S.films`, not `goingSet`. Both are pushed down unless "Film"/"Concerts" is on; films capped at 2 a weekend, 1 a week.
- **36** Only Kaufleuten added. 22 candidates were tested by running the real collector on a throwaway branch; see "What was tried for Zurich feeds" below.
- **38** Filmpodium added as a scraped cinema. Arthouse, blue Cinema, Xenix and Kosmos stay as links — see below.

Challenger review: two blockers and five should-fixes, all fixed and re-verified by driving the page; verdict **Ship**. Checked separately: with "Film" and "Concerts" off, `batch-6` produces plans identical to `main` on the same data, in both cities.

Three known residuals, none a regression and none loses data:
- `pricey` reads a figure out of the price string, so a ticketed show priced only as "Tickets" or "price to check" still passes. It carries a "Book ahead" chip but no price. Note the owner's saved profile has Concerts **on**, so the −7 penalty that would otherwise bury these does not apply to her.
- The Plan offers one showtime per film, so a later showing of the same film can only be chosen from the Culture tab. It does prefer whichever showtime is already in My plans, so it can't create a duplicate.
- The Filmpodium language regex caps each code at 8 characters and wants a comma before the running time; anything else shows up as a drop in `report["filmpodium.listed"]` (currently 10 listed → 4 English).

Note the branch also carries two bot commits ("Nightly events", "Cinema times") — pushing `scripts/sources.json` or `scripts/cinema.mjs` to any branch triggers those workflows, so they ran against `batch-6`. Harmless: the nightly job regenerates that data on `main` anyway.

## Batch 7, started — branch `batch-7`, not live
Part of item 33: the dead Zurich feeds. Each was diagnosed by fetching it from Actions, since the dev sandbox cannot reach these sites.
- **Hallenstadion** now has its own collector and yields ~10 events (was 0). Its listing has no event data and its JSON-LD is breadcrumbs only; every event page carries an AddEvent block (`<span class="start">11.11.2026 19:30</span>`), so links come from the listing and dates from the pages.
- **Nine of fifteen hand-added Meetup slugs do not exist** — meetup.com serves an identical ~59.6 KB placeholder for all of them. Removed, so the nightly run stops wasting nine fetches and the report shows real failures.
- Two general bugs this surfaced: numeric HTML entities were never decoded (`Let&#8217;s Dance`), and the weekly curation is merged *after* dedupe, so a hand-written entry and a scraped one for the same night both survived. Both fixed; `report.curatedOverlap` counts the second.

**Zürich unbezahlbar** also has its own collector (`kind: "unbezahlbar"`): a server-rendered poster list, 24 a page, everything on it free. Venue and description come from each event's detail page (`<address class="detailpost__address">`) — without them the venue reads "Zurich" on every card, the day+time+venue dedupe collides, and the German-language filter has only a title to judge by. Permanently-open facilities are listed 00:00–23:59 and skipped. The page's `<time datetime>` attribute is wrong, so the German visible date is parsed; the year only rolls forward when a date is >60 days behind, or a listing for yesterday becomes an event a year out.

Meetup is now searched **by activity** (nine keyword searches) as well as by group, and six real Zurich groups were found through Meetup's own group search. `meetupSkip` in sources.json holds slugs meetup.com answers with "Group not found" — they are also linked from index.html, so removing them from `meetupExtra` alone does not stop them being fetched.

Still zero, with the reason, so nobody re-probes them: **guidle**, **infomaniak.events** and **tonhalle-orchester** build their listings in the browser — their HTML is navigation and nothing else. **newinzurich** returned 502 on every attempt, so it is unknown rather than empty; worth retrying. **zuri.net** does server-render, but its own page says the agenda is "presented with the kind support of Eventfrog" and its ticket links are Eventfrog ids, so it is a reskin of a feed we already take. Note `microdata()` only matches `schema.org/*Event`; zuri.net uses the legacy `data-vocabulary.org` namespace.

**What this actually changed, stated carefully.** Zurich went from 251 to 263 kept events (like-for-like against the 11:37 run on batch-6 code). The count understates it: roughly 56 new English-accessible events came in, and roughly 45 German-only ones correctly went out, because fetching descriptions finally gave the German-language filter something to judge by — it had only titles before. Do not quote a bare before/after number for this batch; the composition changed more than the total. Geneva 279 → 276, ordinary listing churn.

Known and left for next time: three unbezahlbar detail pages (under `clubs-parties`, `bildende-kunst-performance`, `sport-freizeit/diverse`) use a second address markup the `detailpost__address` pattern misses, so those fall back to "Zurich" and also pick up a page-dump description; `BIGHALL` includes Kaufleuten and Volkshaus, which are multi-room, so a curated night there could still suppress a different event in another room (it is named in `report.curatedOverlapDropped` if it happens); all-day entries with a date and no time are still discarded by the unbezahlbar collector, which loses exactly the free markets this source is for; the detail fetching is sequential and is now the slowest source in the run.

### Batch 7c — LIVE (reviewed, verdict Ship)
Part of 33, "too-far events". `placeOf()` only ever read an event's `place` field, so anything with no venue of its own inherited the city its source searched. For Meetup that is most events and the town sits in the title, so a ski day in Andermatt, bouldering in Altdorf, life drawing in Zug and a bar evening in Winterthur were all filed as in-city Zurich. Titles are now matched against a `TOWNS` list and fed back through the existing distance logic, so they land as "≈ 24 km away" and the app's own distance filter applies. All out-of-town events in the live data are labelled correctly (4 of 4; an earlier note here claimed 7 of 8, which did not reproduce).

Ambiguous town names (`Zug`, `Baden`) only match after a preposition, because "Zug" is also the German for a train and "Baden" for bathing. A comma was tried as a third trigger and removed: it fired on ordinary German like "Entspannen, Baden und Sauna im Thermalbad". Note the earlier claim in this file that "Hike & Hot Springs Baden" was a deliberate trade-off was simply wrong — that event has a real venue, and `placeOf` consults the title only when the venue is empty, so no regex change could ever have affected it. 4 of 4 genuinely out-of-town events are now labelled correctly.

A town in the title sets the distance, never the city: a Geneva group's day trip to Bern stays in the Geneva list, even though Bern is nearer Zurich. Towns beyond 110 km are labelled "≈ 117 km away", not deleted — an earlier version dropped them as "unknown place", which would have silently removed Davos and Zermatt ski trips as the season starts.

Known and left: `townName` takes the matched phrase, so an unusual spelling could read oddly in the list row; there is no upper distance bound on the title path, so "Weekend in Annecy" from a Zurich source reads "≈ 247 km away" under zone 90, which the UI calls "Day out" — the curated data has a `zone:"far"` for this.

Still open in 33: wrong categories. Odd hours were tried and removed — online events are already filtered upstream, the rule could only fire at a weekend, and its whole yield was one junk post against the risk of deleting a sunrise hike.

### Batch 7d — LIVE (not independently reviewed; unit-tested and smoke-tested only)
**Item 54 was already done.** Accents have folded away on both sides for some time: `geneve` finds all 388 Genève events, `cafe` finds `café`, `musee` finds `musée`, `zurcher` finds `Zürcher`. Measured, not assumed — don't rebuild it.

The real gap was German, which goes the other way: `zuerich` returned **0** where `zurich` returned 538, because Swiss-German writes ü as "ue" (Zuerich, Muenstergasse). `qOk()` now folds ue→u, oe→o, ae→a and ß→ss as a *second* chance, after the normal test. Purely additive — a word that matched before still matches, so "Neue Musik" is unaffected (verified: still 19 hits). Live: `zuerich` now returns 563, the same as `zurich`.

Only `index.html` changed. Nothing else in Batch 7 is started: 53 "Updated X ago" (the data exists as `AUTO.generated`; the `.stamp` line that would show it is hidden by the Batch 5 CSS, so it needs a new home that doesn't crowd the title row), 52 speed, 51 sync merge, 50 "new version" prompt (note the service worker currently calls `skipWaiting()`, i.e. it already auto-updates — worth asking whether a prompt is wanted at all), 57 cleanup.

### Found while publishing 7c/7d — not yet acted on
**Far events with a real venue are deleted under a reason that says the place was unknown.** `placeOf()` returns null above 110 km, and the caller counts that as "unknown place": 582 rows on the 12 Nov 06:48 run, about 10% of everything harvested. The samples are things like "Season Start Saas-Fee" with a full address — the place was known exactly. This is pre-existing, not from 7c: the same ~582 appears in the 11:37 and 14:02 runs on 11 Nov, before `TOWNS` existed, and the count oscillates between ~95 and ~585 depending on which Eventfrog category pages answer that night. It is the same mistake 7c fixed for title-matched towns, still live for venue-matched ones. Fixing it would surface ski-resort and mountain events (Saas-Fee, Zermatt) labelled by distance rather than dropping them — worth asking her first, since it would add a lot of 2–4 hour-away events.

## Batch 8 — far events, running clubs, and what that did to the Geneva day

Two things she chose explicitly: show far-away events labelled by distance instead of deleting
them, and keep running clubs in the app but let them be filtered out.

**The first review of this batch came back "fix first", and was right: neither worked.**
- The "Further" chip was a duplicate of "Any". `zoneOk()` is a threshold test and `far` is the
  maximum, so selecting it admitted every zone — 605 of 605 events. The chip is gone; far events
  are kept, labelled, and show under "Any", which is what was asked for. Do not re-add a `far`
  chip without first making `zoneOk` treat it as its own bucket.
- The running filter tested the description, so it hid an English comedy night whose blurb said
  "running since 2022" and a "long-running" kizomba night — and hid no running clubs at all,
  because all six sat in `curated.json`'s `drop` list and were spliced out of `EVENTS` before
  `never()` ever saw them. Removed from `drop`; `running` now has a title-only branch in
  `never()`, films exempt so "Blade Runner" stays in the Culture tab. Verified: hides exactly
  the eight running items and nothing else, over 507 live titles.

**What actually recovered the events** was none of the above: it was widening the `srcCity`
fallback from `if (srcCity && !text)` to `if (srcCity)`. Measured against a *same-night* `main`
baseline (a branch off main, collector run minutes apart — do this, don't compare against an
older run, source variance is large): **Geneva 241 -> 408, Zurich 261 -> 276, "unknown place"
579 -> 0, "too far" 20 -> 0.** La Décadanse alone went 42 -> 234.

### The cost, and the open question for her
The 40-per-city-per-day cap never used to bite in Geneva. With three times the events it now
discards ~250 a night. It also discarded them **silently**, with no report entry, which is why
this took four runs to find — it now reports as `day full (40 per city per day)` with samples.

Two cap attempts, both measured, both wrong before the third:
1. Equal round-robin across sources — wrong shape. `lesgenevois.com` only publishes for the
   coming weekend, so on exactly the days it covers it was cut to an eighth of the day alongside
   sources that had nothing to say. It went 58 -> 31.
2. "Keep the better listing" at the venue check — a guess, and it made things worse (Geneva
   titles absent went 34 -> 43). Reverted. Only 5 of 43 losses were venue clashes at all, three
   of those the same Acroyoga session and one a correct French/English cross-post.
3. What shipped: a soft ceiling of 16 of the 40 per site, then a second pass handing unwanted
   slots back. `lesgenevois` 31 -> 42, and Kurtág, La Nuit du conte, HEKA and FILMAR returned.

**Still open, and hers to decide:** 33 Geneva titles that were on `main` are still not on the
branch, among them the Ballet du Grand Théâtre public rehearsal and "L'ADC fête ses 40 ans".
The curated theatre agenda and the bulk nightlife agenda are genuinely competing for the same
40 slots on a busy Friday. Raising the cap, or ranking curated venues above nightlife, changes
what she sees every day — ask, don't pick.

### Smaller fixes in the same batch
- The postcode path matched any four digits before a capitalised word: "Salle 1000 Places" became
  the town "Places". It now requires the postcode to start an address segment. 11 cases tested.
- Postcode ranges were wrong at the edges. 1200–1299 is not all Geneva (1260 Nyon, 1296 Coppet
  are Vaud, 20–30 km out) so in-town stops at 1252; 8600–8999 was swallowing Glarus and
  Walenstadt as a "30 min" hop. A dead `8700–8799` clause inside `8600–8999` was removed.
- "Usine à gaz" (Nyon) and Ville-la-Grand (France) arrive as bare venue names with no town, so
  they were being labelled Geneva, In town. Named in `NEAR`. **Unverified, worth a look when
  something has network: "La Turbine", "Espace Léman" and "Chant'Grange" may also be out of
  canton.** The sandbox cannot reach the web, so this was not checked.
- Events hidden by hand in `curated.json` were still taking a slot in a full day.

### Two process notes
- Don't trigger `Collect events` by hand right after pushing — the push already triggers it and
  the two runs race, the second dying on a rebase conflict in `data/*.json`. Harmless, but noisy.
- I quoted before-numbers three times from an intermediate commit rather than `main`, and was
  wrong three times. Always generate the baseline by running the collector on a branch off main
  the same night, then compare.

### Item 33 and item 52 — investigated, not started
Full notes were written up during this batch:
- **33 (wrong categories), two measured defects.** 224 of 745 events land in "Culture & shows"
  purely by the `catsOf()` fallback with no culture keyword — 30% of the app. And three regexes
  lack word boundaries: `disco` matches "discover"/"discussion" (**31 events** wrongly in Fairs &
  festivals), `velo` matches "develop" (5 in Sports), `wine` matches "intertwine" (2). The
  boundary fix is tiny and has no judgement calls; the fallback needs her decision on whether to
  add an "Other" chip to a row that is already five wide at 320px.
- **52 (speed).** ~1.37 MB at boot (index.html 735K + auto.js 564K + cine.js 74K); `data/*.json`
  are collector-only and not fetched. All three scripts are in `<head>` with no `defer`, one of
  them a third-party CDN. **Do not just add `defer`:** the main inline script at :1149 calls
  `applyAuto()` at :1847 at parse time, would find `window.AUTO` undefined, hit its
  `if(!A||!A.periods)return` guard and bring the app up empty with no error. Measure cold vs warm
  first.

## Batch 9 — item 33, wrong categories (done, live)

Two defects, both measured by extracting `catsOf` from the old and new `harvest.mjs` and running
BOTH over the same live events. Do it this way: comparing new rules against the categories already
stored in `auto.js` is not a like-for-like comparison, and it hid a bug for a while.

1. **Three patterns had no word boundary.** `disco` matched inside "discover" and "discussion"
   (31 events wrongly under Fairs & festivals), `velo` inside "development" (11 under Sports —
   every single one a false positive, confirmed: the word was develop/developed/development each
   time), `wine` inside "intertwine". Note the asymmetry: `velo` and `wine` need a LEADING
   boundary only, because a trailing one blocks plurals ("vélos"); `disco` needs the trailing one
   too, since it is a prefix of "discover", so discos/discothèque are spelled out.
2. **The fallback filed 30% of the app under "Culture & shows"** — 224 of 745 events under a
   heading they had never been tested against (a DJ night, a mulled-wine stall, a city walk). The
   fallback is now the SOURCE: `SRC_CAT` maps concert halls and museums to culture and
   flea-market sites to markets, Meetup still defaults to meet-ups, and a general ticketing site
   maps to nothing — its unmatched events get NO category rather than a wrong one, show under
   "All", and stay out of the category filters. **This is why there is no "Other" chip** — the
   row is already full at 320px. `index.html` reads `(e.cat||[]).includes(...)` in the two places
   that matter, so an empty list is safe.

Same inputs, old -> new: culture 370 -> 216, fete 88 -> 63, corps 52 -> 41, marche 35 -> 44,
rencontre 108 -> 112, none 0 -> 148. A real collector run agrees (culture 347 -> 200, none 143).
Full device matrix passes with the empty categories in place.

Still uncategorised and not fixable from text alone: Eventfrog theatre shows whose titles never
say "theatre" ("Harry P.Otter und die Zauberprüfung"). A venue list for Eventfrog would catch
them; not worth it yet.

### Note on running the collector from a branch
The workflow's Save step rebases its new data commit onto main, and generated JSON conflicts
whenever main has had a nightly run since the branch was cut. The run still HARVESTS and pushes
its data commit before that step fails, so the output is usable — rebase the branch onto its own
remote and carry on. Don't re-trigger; and don't dispatch by hand right after a push, since the
push already triggers it and the two race.

## Batch 10 — item 53 (updated-when) and item 52 (speed)

**53.** `AUTO.generated` was already a full ISO timestamp; the only reason nothing showed was the
Batch 5 rule `.top .stamp{display:none!important}`, added to declutter the title row. The row
lives in `.tl`, the LEFT column of the `.top` flex container, so a second line sits under the
title and cannot push into `#acctbtn`/`#themebtn` on the right — which is exactly what went wrong
with the Zurich beta label in batch 6. Measured at 393/375/320 in both themes: no overlap with
either button, no overflow, header 59-65px. Relative wording ("Updated 3 hours ago"), exact time
in the `title` attribute; the hours branch stops at 1320 minutes so it rolls to "yesterday"
instead of saying "24 hours ago". Also deleted a hardcoded "Geneva updated Mon 5 Oct" that had
been sitting `hidden` in the markup since October.

**Still hidden on purpose:** that same Batch 5 rule also hid `#sync` (the "On this device" status)
and the `?` icon legend, and neither has another home anywhere in the app — so three useful
things were switched off to fix one crowding problem. They are re-hidden by
`.top .stamp #sync,.top .stamp .legend-btn{display:none}` because showing all three wraps to a
second line at 320px and doubles the header. Her decision, offered and not yet taken. The sync
status matters for item 51, so revisit it then.

**52.** Measure first — and the earlier note's headline figure was WRONG, because the local test
server does not compress and GitHub Pages does. Raw vs gzipped: index.html 736KB/211KB, auto.js
527KB/121KB, cine.js 57KB/9KB. **Always test speed through a gzipping server**; there is one at
`scratchpad/gzserve.py <port> <dir>`.

Through that, at 1.6 Mbps / 150ms latency:

| | first paint |
|---|---|
| fast wifi, before | 580ms |
| 1.6 Mbps, before | 1768ms |
| 1.6 Mbps + CDN round trip, before | 2496ms |
| fast wifi, after | **132ms** |
| 1.6 Mbps + CDN, after | **1784ms** |

The whole win was taking the Supabase `<script>` out of `<head>`. It is third-party, so a cold
load needed a DNS lookup, TLS handshake and download before the first pixel, costing ~730ms for
a library no first screen uses. `loadSB()` now injects it on idle after `load`, and `initSync`
awaits it. **A bare `defer` would have broken sync silently** — `initSync` runs at parse time,
would have found no library and taken the "Saved on this device" branch on every cold start.
Tested with a stubbed CDN (library loads, auth listener wires up) and with the CDN unreachable
(clean fallback), one script tag injected, no page errors either way.

**Deliberately not done:** auto.js still costs ~1.5s of a cold load, but repeat loads measured
304ms and 316ms with the service worker active, so the boot sequence stays as it is. The empty-app
failure mode is not worth 1.5s on the first load of the day.

### Test fixtures — read this before touching scratchpad
`scratchpad/shot.py` is a SHARED FIXTURE holding `CHROME`, `FAKE` and `STATE`; `full.py` and
others import from it. I overwrote it with a screenshot script and broke the matrix run, then
recovered the constants from `__pycache__/shot.cpython-313.pyc`. Don't reuse that filename —
one-off screenshot scripts go in `shot_header.py` and friends.

## Still to do (from the six-reviewer feedback list)
- **Batch 7 · Under the hood:** the rest of 33 (duplicates and odd times; wrong categories and too-far events are done); 51 sync merge / magic-link sign-in; 53 "Updated X ago"; 52 speed; 54 search that ignores accents; 50 "new version" prompt; 57 code cleanup.
- **Batch 8 · Niche extras:** the owner decides do/skip for items 19–25, 43, 56, 66–68, 70–73.
- **Batch 9 · Big ideas:** items 74–79 (owner decides).
- Item 44 was skipped by the owner.

## What was tried for Zurich feeds and cinemas (Batch 6, so nobody repeats it)
Tested by running the real collector on a throwaway branch — the dev sandbox cannot reach these sites, only GitHub Actions can.

- **Worked:** `kaufleuten.ch/en/events/` (18 events). Filmpodium, via its A–Z page (Swiss language notation: `E/d` = spoken English, `Jap/d/e` = English subtitles, `F/d` = neither) joined to its by-date page for times and ticket links. About 4 English screenings a week, which is what a repertory cinema honestly yields under an English-only rule.
- **Same page we already fetch:** the three Eventfrog Zurich category URLs (`/en/events/ch/zuerich/{markets,comedy-cabaret,concert}.html`) each returned the identical 901 items as `eventfrog.ch/de/events/zuerich.html`. Eventfrog ignores the category in the path.
- **Refuses us:** Songkick metro page (406). Arthouse (403 on every user-agent tried, mobile and desktop).
- **Showtimes/events only rendered in the browser, so a Node fetch sees nothing:** blue Cinema (Next.js, the payload holds only UI labels), Xenix (AngularJS shell, every path returns the same 5 KB), Kosmos (WordPress, no showtimes in the HTML), moods.club, gessnerallee, dynamo, rotefabrik, zuri.net concerts.
- **404 on every guessed path:** exil.club, mascotte, xtra.ch, schauspielhaus, theaterneumarkt, photobastei, museum-gestaltung, kunsthaus, landesmuseum, karldergrosse, zuerich.com/en/visit/events. The venues exist; the URLs were guesses and the sandbox could not check them first.

**The bigger Zurich problem is not missing feeds.** Seven feeds already in `sources.json` return zero events: zuri.net, New in Zurich, Zürich Unbezahlbar, Hallenstadion, guidle, Tonhalle, Infomaniak Zurich. Repairing those is worth more than adding more sources and belongs with Batch 7's quality check.

## Known leftovers
- Data: duplicate listings (e.g. Bürkliplatz flea market ×3, Simultanés ×3); wrong categories (Hector Obalk "Painting workshop", Rousseau herbarium "Party", book discussion "Dog-friendly outing"); too-far events (JazzOnze+ Lausanne in Geneva big concerts, Libingen walk ~50 km); a private Klangmassage session in Zurich. These belong in Batch 7's quality check.
- In dark mode, one rain-warning text is about 3.3:1 contrast (not pinned down).
- No Zurich hikes yet. Multi-day past plans don't appear in the rating loop.
- The Plan's mood-chip row scrolls sideways and its last chip is clipped at every width. That is how it already was; worth a look some time.
- Not yet checked on a real iPhone: the top status bar of the installed app, and colours on iOS 15–16.1.


## Owner decisions, 18 Nov 2026 (binding)

1. **Per-day cap stays at 40 per city, but ranked by the user's preferences.** Do not raise it. When a day has more than 40,
   keep the events that best match the person's chosen interests, filters, city and saved plans; curated picks (theatre, museums,
   ballet, etc.) must never lose out to bulk nightlife listings. Add a **mandatory first-open check**: on first open of the new
   version, every user, new and existing, is shown the interests/preferences setup once (existing users get their current choices
   pre-filled and just confirm). Existing users' saved plans and settings must survive untouched. Needs tests for: new user,
   existing user with old saved data, both cities, 320/375 px, light and dark. Owner approves before it goes live.
2. **Header "Saved on this device / Synced" status and "?" legend stay hidden.**
3. **Item 50 ("new version" prompt): skipped.**
4. **Niche extras (19-25, 43, 56, 66-68, 70-73) and big ideas (74-79):** present each as a one-line do/skip choice
   (one AskUserQuestion, or a short numbered list); the owner answers once; then build only the "do" ones.

## Batch 11 — decision 1 (branch `batch-11`, NOT live until the owner says so)
- **Cap moved to the phone.** `harvest.mjs` now ships a pool (CAP 100, SOFT 40 per city per day). The last
  `<script>` in index.html ("Batch 11") overrides `applyDeleted()`: per city+day, collected events (`e.auto`,
  not on/big) above 40 are ranked per person (moods, liked categories, Never-show, dating, distance) and cut.
  Pinned = going, stars, `S.plan` slot ids, `S.goDay/goSlot`, `#ev-` deep link — always kept. Rule 3: a curated
  culture item (`isCur`) is never cut while a non-pinned nightlife item (`isNight`) is kept that day.
  `OA_CAP()` returns the last cut (cells, count, titles) for testing. Auto.js grows ~90 KB raw / ~20 KB gz.
- **One-time preferences check:** `PREFS_V`/`prefsDue()`/`markPrefs()` near `openSetup`; `S.prefsV` (synced, max
  of both sides in the adopt wrapper) plus `oa-prefs-v` in localStorage. Existing users get "Check your
  preferences" (pre-filled, no ×, Back doesn't close it). Confirm with no change writes only `prefsV`.
  Bump `PREFS_V` to ask everyone again.
- New interest **"Theatre & dance"** (`RX.theatre`). Legacy profiles (likes, no prof) now include it via `LIKE2MOOD.culture`.
- Fixed: decomposed accents (e + U+0302) made French titles look non-Latin, so "L’ADC fête ses 40 ans" showed
  in English. Titles are NFC-normalised; `isDel` compares normalised titles so old deletions still match.
- Before/after replay (12 Nov data, theatre lover): Ballet rehearsal and ADC 40 ans absent on main, present on branch.

## Owner answers on niche extras / big ideas (18 Nov)
19 setup question: which event languages you'll attend (language exchanges always count as English) · 20 setup
question · 21 skip · 22 do · 23 skip · 24 only better singles detection · 25 as before (set by setup) · 43 do
(with 76?) · 56 do: "Geneva" (not Genève), "Hide forever", merge "Tonight" with "Friday evening" only when that
Friday is today · 66/67/68/74 show a mockup first · 70 do · 71 remove all dog mentions unless setup says "I have a
dog"; then dog flag in all cities, no rules · 72 do · 73 trip cost per person · 75 do · 76 explained, awaiting
answer · 77 in English, as a notification: Thursday (weekend) and Sunday (week) · 78 do · 79 do.
- Review: first pass "Fix first" (a stale device could overwrite the account on Confirm; invites to cut events;
  legacy Never list; mood merging; loose patterns; notify.mjs). All fixed; re-check verdict **Ship**.
  Real 18 Nov pool: 1028 events kept (was ~780), auto.js 723 KB vs 594 KB; Sat 21 Nov Geneva 98 → 40 per person;
  re-cut takes 1–4 ms. Open question for the owner: rule 3 is absolute, so a Parties fan loses most club nights on
  a busy Saturday (2 of 5 kept). Known nits: check opens after 30 s even if sync is still pending; prefsV uploads
  only with the next save.
- **Owner, 1 Dec:** "up to 40", not "always 40": each day shows only collected events that match the person's
  interests (moods), best 40 if more; everything else is behind "+ N outside your interests" under the day
  (Explore). Search looks through everything. Party-vs-curated question parked (strict rule kept). Approved to go live 1 Dec.

## Owner decisions, 1 Dec 2026
- Batch 11 live (merged PR #1): "up to 40" matching events per day, "+ N outside your interests" link, search covers all.
- Decision 2: rule "culture beats nightlife" does not apply to people who ticked Parties (branch `batch-12`, not live yet).
- Decision 3: items 43 + 76 → **full version**: friend answers In / Maybe / Out on the invite page, answers show on
  the plan in My plans, and everyone In or Maybe gets a reminder the day before. Answers must be stored online (Supabase).
- Merging to main is done by the owner (PR + "Merge pull request"); this session's push to main is blocked.
- Mockups approved (canvas https://claude.ai/artifact/P4TGD3L6KryFNgYxn2z6PH): 66 empty-screen line drawings,
  67 one matching icon set (1.75 stroke, tinted 40 px tiles; EVERY setup interest gets one), 68 welcome screen +
  "I'm going" tick animation + subtle motion (tab slide, cards rising, bottom sheets sliding up), 74 weekend card as
  a full 9:16 phone screen (weather per day, category icon, time, place, price, one-line description; no logo).
- Event detail: add "12 min by tram · 25 min on foot" only when the person saved an address for that city.
- App icon: **A1** (red #d52b1e tile, white ticket, one simple red peak; no cross). Replaces the teal "&".
- Spacing: owner wants an 8-pt grid review of the WHOLE app (16 px edges, 24 px between sections, no empty gaps,
  everything aligned to one left edge).
- AMR (Sud des Alpes, Rue des Alpes 10): add its own programme as a direct source (owner lives next to it).

## Batch 13 (PR #3) · setup redesign, 1 Dec
- Three steps (You / Interests / Practical) with a tappable progress bar (not on first run).
- Interests in groups (MGROUPS): Culture (concerts; classical, ballet & opera; theatre; stand-up; cinema; exhibitions;
  talks), People (meeting people, networking, language exchanges, board games, dating), Going out (nightclubs &
  parties, food & drink, festivals, markets), Active & creative (playing sports, watching sports, outdoors, yoga &
  dance classes, arts & crafts). Explore type filters use the same words (tags-based).
- Never show me offers only Kids & family and Running clubs; older saved Never choices still apply and still show.
  An interest and a Never on the same thing cancel each other.
- Budget per event: Free only / Up to CHF 50 / Up to CHF 100 / Any price (hides clear over-limit prices; unknown stays).
- "few listings yet" on Networking and Watching sports → TODO sources: Servette FC, Genève-Servette HC, ZSC, FCZ
  fixtures; networking Meetup groups (step 4, with AMR).
- Old "Theatre & dance" users also get "Classical, ballet & opera" (prof.m13 migration). PREFS_V=3.
- Follow-up (same PR): Never show me = general things only (Kids & family, Late nights after 23:00, Far away 45+ min,
  Religious & spiritual, Politics & activism); old Never choices that are now interests are removed and that interest
  left unticked (prof.m14). Interests shown as 4 collapsible groups with a summary of what's picked. Dog question
  starts unanswered. Address: home city field, "+ Add an address in <other city>".

## Batch 14 (PR #4, branch `batch-14`) · step 3, the new look, 6 Dec
All in the last `<style>`+`<script>` pair at the end of index.html ("Batch 14"). It only DECORATES what the renderers
produce (a MutationObserver on `.wrap`, body and `#onb`), so no earlier wrapper changed. Idempotent via `data-oi-done`.
- **Icons (67):** `OA_ICON.I` holds one line set (24 box, 1.75 stroke), shown as tinted tiles (`.oi g-cul|g-ppl|g-out|g-act`,
  light+dark vars `--t-*`). Tiles on Explore/Culture rows (40 px; 32 px under 420 px with a 56 px date column), Plan cards,
  setup interests + Dating (hidden under 360 px, they overflowed), trip-type emoji. **Not** on cinema rows (`.cfilm`).
  `OA_ICON.iconFor(e)`: the event's kind label `_pk` first (call `OA.tags` first, it fills `_pk`), tags only as fallback,
  generic ticket when nothing matches. Sweep over 994 events: every kind label maps to one icon. Remaining wrong picks are
  wrong labels in the source data (Pickleball = "Dance night", "Vide appartement" = "Wellbeing session", "Mic Drop
  Thursday" = "Market / fair"). Tile colours are fixed per group and ignore the palette (Red/Forest…), on purpose.
- **Empty screens (66):** `p.empty`/`.mp-empty` are swapped for `.oe` cards: My plans (button → Plan tab), search no
  match (button → Both cities), hidden, filters ("Clear filters" only when `activeFilters()`), cinema, and "A quiet day"
  for a day/city column with nothing for your interests (its "+ N outside your interests" moves inside). Card titles are
  `p.oe-t`, never h3 — `.day h3` is a sticky day header. Known: a single-city day where everything is cut is not drawn
  at all (batch-11 renderer), so the quiet card only appears in Both mode or city columns. Accepted.
- **Welcome (68):** wraps `openSetup` (outermost). Shown once per page load only for brand-new users (no home, likes,
  prof, oa-home); never for the prefs check or during an invite (`__inviting`; invite first, welcome after). Back while it
  is up leaves the app, same as main's first-run setup.
- **Motion (68):** tick pop on "In My plans · undo" and a pulse on a kept Plan card (click recorded, applied after
  re-render), tab content slides toward the tapped tab, first 6 visible cards rise, sheets (`.pl-sheet`, filter sheet)
  slide up. All off under prefers-reduced-motion.
- **Spacing:** rules under "8-pt grid" in that style block. Measured with tests/space2.py: every top-level block at 16 px,
  card content at 32 px, 16 inside sections, 24 between sections. `.pl-chips` stays full-bleed (margin 0 -16px).
- Review: first pass "Fix first" (film rows got the mic, quiet-day title styled as a sticky header, ~45 wrong icons,
  squeezed titles at 320/375, setup overflow at 320). All fixed; re-check **Ship**. Saved state byte-identical after load.
- Owner follow-up (6 Dec): Plan's "⚙︎ What I like" is now a pill "My preferences" (46 px, same as the segment;
  "Preferences" under 370 px; the segment says "Evenings" under 420 px). Settings button renamed to match. Dog, weather
  (sun/cloud/rain/drop/umbrella) and 📍 emoji are swapped for line icons by `swapEmoji()` on text nodes (titles/attributes
  keep the emoji). Then also 👍👎 🔔 ⚠ ☰ 🎲 🎬 🥾 ⬇ 🚶 🚋 📅 — `swapEmoji` now walks the whole body (toasts and message
  cards live outside .wrap). WhatsApp share texts keep their emoji on purpose (they leave the app). Filter chips: no icons.
- Owner, 6 Dec: every "＋ My plans" action is now "I’m going" (typographic ’, no escaping); the undo state stays
  "✓ In My plans · undo"; toast "Added to My plans" unchanged. Short list (teal band) cards get white 32 px tiles
  (phones only). "Updated …" uses the body font. Parked for step 4: three mislabelled source events (Pickleball =
  "Dance night", "Vide appartement" = "Wellbeing session", "Mic Drop Thursday" = "Market / fair").

## Batch 15 (branch `batch-15`) · Explore chips + Plan swipe cards, 7 Dec
Owner, 7 Dec: "I miss options and want to use filters more; the short list duplicates Plan." Mockups approved on the
canvas (boards PlanSwipe / Explore / ExploreCrafts).
- **Explore (This week + Next week):** `#picks` (short list) hidden. `#exchips` + `#exstatus` inserted before `#agenda`.
  `OA_EX={mode:"mine"|"all"|"pick",picked:[]}`, in memory only, so every app open starts on My interests.
  - mine = batch-11 behaviour (cut to her interests, "+ N outside your interests"), but up to 5 per day before
    "+ N more" (was 2; `topPicks` wrapper) — tell the owner.
  - all / pick: nothing cut (applyDeleted wrapper; Never-show, hidden, deleted, dating still apply), OA_cutBtn → "".
  - pick matches the event's MAIN kind = `OA_ICON.iconFor(e)` (what its icon shows), tags only when no kind. So a
    Christmas market with craft stalls is Markets, not Arts & crafts.
  - Searching ignores the chips and hides them (`body.ex-q`); search still looks through everything.
  - Status line counts unique `.ev-sum` ids + "+N more"; day headers get `.dcount`. Sheet Type chips hidden except Dog.
  - The mode never leaks: `onEx()` gates every wrapper; Plan/Culture/OA_visibleFor see the normal cut.
- **Plan rails:** in card() (Plan IIFE): a slot that isn't kept/going and has >1 option renders `.pl-rs` with a
  `.pl-rail` of up to 10 `.pl-rc` cards (list[j]) + "See all N options". `window.OA_PLSWAPS` = swaps,
  `window.OA_PLPICK(key)` = current pick. Swiping sets swaps[key]=j silently, then redraws ~0.5 s after it settles
  (later slots avoid repeats, so their lists change). A tap on card j sets swaps[key]=j and checks OA_PLPICK(key)
  is that card's event; if the list moved it searches for it, else re-renders with a toast and does nothing.
  Redraw waits while a finger is down or a rail scrolled <300 ms ago; a rail left at "See all" stays there.
  "Next ›" scrolls one card. End of rail = "See all N".
- Review: first pass Fix first (later rail acting on the wrong event after a swipe; Next week had no chips; chips
  narrowed search; rail never reached "See all"). All fixed; re-check found the redraw undid "See all" and could
  rebuild a rail mid-swipe; both fixed.

## Batch 16 (branch `batch-16`) · step 4, 8 Dec
- **Sources** (scripts/harvest.mjs, kinds in sources.json). The sandbox can't reach these sites; a temporary probe
  workflow on the branch fetched the pages (removed before merge — re-create the same way if needed: a workflow on
  the branch that curls a URL list with `curl -g` and commits the files).
  - `amr` (pin:true): month pages `amr-geneve.ch/programme?date=YYYY-MM` (this + next month), `li.performance`;
    concert pages (`performance?id=`) add "Lieu :" and "Prix :". "STAGE :" (masterclasses) skipped. kind = Jam
    session / Concert (ateliers, free) / Jazz concert. `pin` = +6 in the day pool and wins duplicates (raw is sorted
    pinned-first; dedupeSites rank +5), so AMR's venue and price beat ladecadanse/lesgenevois copies.
  - `nlhockey`: `nationalleague.ch/api/games?season=<Y+1 from July>` JSON; home games of Genève-Servette HC and
    ZSC Lions only, no exhibitions; UTC → Europe/Zurich. kind "Ice hockey match".
  - `servette`: `servettefc.ch/equipe-premiere/calendrier/`, `.ds-c-Match` blocks; home = "Stade de Genève".
  - FC Zürich: NOT added. fcz.ch renders the schedule from app.aico.swiss, which now redirects to a login page.
    Thesportsdb (free key) answers 403 from Actions. Revisit with another source.
  - New `ev.kind` passthrough (`x.kind`) so a source can say what it lists.
  - Networking Meetup groups added: geneva-networking, geneva-entrepreneurs, Geneva-FinTech-Community,
    zurich-growth-network, marketers-in-zurich, in-around-zurich-professionals-meetup-group. They list mostly
    monthly events, so the 2-week window holds few; "few listings yet" stays on Networking only (THIN).
- **Kinds** (GLs, top): Networking; Sport (pickleball, padel, badminton, volleyball…; after Singles so "Padel and
  speed friending" stays social); Second-hand market (vide appartement…); Circus (added to TK_TYPES, icon theatre);
  Karaoke (incl. "Mic Drop"). PK map: ice hockey/football match → sportswatch, networking → networking.
- **Travel line** `travelHTML(e)` in event details (replaces the "from home" text when it applies): only local
  events with a saved address in that city and coordinates. "≈ N min by tram/bus" → SBB von/nach (from her address),
  shown when ≥1.2 km; "≈ N min on foot" → Google Maps walking, shown up to 45 min. Straight line ×1.3.
- **Hikes** `hikeMapLinks(t)`: "Start in Google Maps" (transit directions to hike.start, from her Geneva address
  if saved) and "SwitzerlandMobility map" (LV95 from WGS84, swisstopo approximation; skipped when area says France).
- Known, not new: an older rule reads "escalade" as climbing, so Escalade chocolate workshops / escape game show as Sport.
- **Owner, 8 Dec — Plan lighter, new icons.** Plan hides its top clutter (`.pl-who`, `.pl-chips`, `.pl-usual`, first
  `.pl-hint`): choosing types belongs to Explore; Plan is the fast, catered swipe. "Don't miss · on now" moves under
  the plan. Party icon = cocktail glass with a note; new `dance` icon (dancer) via `vis(e)` for dance nights/classes,
  salsa, tango, swing, bachata, kizomba, ceilidh, folk dance.

## Book ahead (branch `batch-16`, owner 8 Dec) · every relevant concert, a year out
- Owner: "include absolutely every concert that is relevant, famous ones sell out in advance". Regions she chose:
  Geneva, Zurich, Lausanne/Montreux, Basel/Bern. Favourite-artist following: "not now".
- **Collector.** `sources.json` entries with `far:true` are concert halls read up to 366 days ahead (`FAR_UNTIL`);
  their events always go to `p:"big"`, tonight included. `kind:"venue"` + `venue:<reader>` uses a reader in
  `scripts/venues.mjs` (one per hall: docks, romandie, metropole, vaudoise, usine, thehall, sjh, z7, bierhuebeli,
  kursaal); each returns `{title,start,url,kind?,soldOut?}` and never throws. `place`/`geo` in sources.json are the
  hall's address, used for all its events (also for the Geneva Arena ICS feed). `curl:true` = fetch with curl
  (Z7, St. Jakobshalle, Kursaal answer Node's fetch with 403 / a stub page). One retry per hall page.
  Raw items sort pin > far > rest, so the hall's copy wins duplicates every night. Far events in the next two weeks
  go to their week period like everything else; later ones to "big" (`exhibit` never applies to far sources).
  Same-URL nights within 14 days become one row with `dayEnd` and "Nights: …" in the description (`mergedRuns`
  in the report). `inRun` only matches hand-written entries in the same city (Zurich ones sit after `const EVENTS_ZH`).
  Hallenstadion reads `page/N/` until no new links (≤12 pages, 120 links) — but the live run still finds only ~12
  events to late January; its later dates probably load another way. Worth a probe.
  `ev.so = 1` when the hall says sold out ("Complet", "Ausverkauft"). Hall concerts never get the dog tag.
  A hall night within 3 days of a hand-written entry with the same title (e.g. "Indochine", 15–17 Dec) is dropped
  (`inRun`); venue+day duplicates too.
- Not used: Dachstock (its JSON-LD names tours, not bands), PTR/BFM/Alhambra/2m2c/Volkshaus/X-tra/Komplex (404 or
  JS-only), Songkick (terms). Montreux Jazz posts its line-up in spring; add it then. St. Jakobshalle is mostly
  sport/fairs, filtered by title words.
- **App** (index.html, "Batch 17" block). The big period is now "Book ahead · next 12 months". `book()` runs after
  render on Culture → Concerts & theatre: regroups the rows by month ("January 2027"), 6 per month + "Show N more",
  region by postcode, then map position, then the address's last part; rows open via focusEvent are never hidden; region chips (ge → Geneva / Lausanne & Montreux; zh → Zurich / Basel & Bern; both → all four; remembered in
  `oa-bkreg`), town after the type ("Concert · Lausanne"), "Sold out" tag. `isBigName` (highlighted rows) also
  covers St. Jakobshalle and Vaudoise aréna. Cache oa-v101.

## Batch 17 (branch `batch-17`, owner 9 Dec) · subtitled films, language filter, social quiz nights
- **Cinema** (`scripts/cinema.mjs`). Owner: "add foreign films with subtitles only and a filter by language" (she
  wanted La bola negra: Spanish, FR/DE subs). Kept now: original version in English, or any original with subtitles.
  Dropped: dubbed screenings, and local films without English subtitles (French in Geneva, German in Zurich; an
  unknown original whose only subtitles are the city's own language counts as local). Show tuple is now
  `[cinema, day, time, lang, bookUrl, subs]`: `lang` = spoken language code ("en", "es", "ja"…, "ov" if unknown),
  `subs` = "fr,de". Language comes from: Pathé tags ("Anglais", "Coréen") + version ("it-sub-fr", "sub-fr", bare
  "fr" = French audio, skipped); Scala VO/VF + "Sous-titres" + country; Grütli "Langue du film"; Arena tooltips
  ("Spanische Version mit deutschen … Untertiteln"); Riffraff inLanguage/subtitleLanguage/country; Filmpodium codes
  ("Sp/d/f"). Helpers: `langOf`, `subsOf`, `langOfCountry`.
- **App**: cinema rows say "Spanish", times say "Spanish · FR/DE subs"; language chips (All, English first, then by
  number of screenings; remembered in `oa-cinelang`). Old data with "sub" still reads as "Original version".
- **Dating filter**: `softSingles(e)`: a quiz / games / social hour / padel night "with optional singles tables" or
  "x Tinder" is a social night and shows for everyone; speed dating and singles parties stay behind "Dating & singles".
  Both `isDating` and its later wrapper check it first. Cache oa-v104.
- **My plans (owner, 9 Dec: "both show in the same page, a bit repetitive")**: the list under the "Next up" card skips
  the plan already in the card (`rest = it.slice(1)`); with nothing else, one line "Nothing else planned yet" + a link
  to Explore (`data-mpexplore`). The card got a quiet "Remove from my plans" link (`.mp-unplan`, events and films;
  trips already had Remove in their body) and films got "Invite a friend" there too. Cache oa-v105.

## Batch 18 (branch `batch-19`, owner 10 Dec)
- **No films in the Plan**: `filmCands` returns nothing, and film screenings from the events feed are filtered out of
  Plan candidates (festivals stay; anything already in My plans stays). Films live in Culture → Cinema.
- **Film synopses**: `cinema.mjs` keeps each Scala film's page (`PAGE`) and, for films no listing described, reads its
  og:description, then English Wikipedia's summary of "<title> (<year> film)" / "(film)", kept only if it's a film.
- **Custom colours removed** ("Your own" palette, `applyCustom`, `--c1/--c2`). A saved custom look falls back to
  Classic at load. Presets (Classic, Atelier, Red, Forest) and Auto/Light/Dark stay.
  Careful: the palette CSS has multi-line selectors; an earlier regex removal swallowed `html:root{--p…}` and broke
  every dark-mode accent. Restored; check `--p`/`--lake` in dark after any CSS clean-up.
- **Batch 18 block** (end of index.html): slim header (26px title on one line, no "Updated…" line, 22px under
  375px); Plan hides "Your week" + date line; ⋯ actions row and the ⋯ panel are an even grid; Plan detail sheet:
  2×2 buttons (I'm going, Invite, More info, Map) and left-aligned option rows; Plan card buttons stay on one row and
  "I'm going" is visible in dark mode.
- **Hikes**: one-line route under each hike (`ROUTE`, e.g. "One way: Lutry station → … → Cully station") and, when
  opened, an SVG map: OpenStreetMap tiles + the GPX track, start (green) and finish (dark) dots.
- **Skiing** (`SKI`, Trips & hikes, both cities): resorts within ~90 min by public transport, France included, with
  adult day-pass price, Beginner/Intermediate/Advanced, how to get there, season and links. Geneva: La Dôle & Les
  Tuffes, Saint-Cergue, Monts Jura (Lélex-Crozet), Chamonix. Zurich: Flumserberg, Hoch-Ybrig, Stoos,
  Sattel-Hochstuckli. Prices researched 10 Dec 2026 (some are 2025/26 list prices; dynamic pricing) — refresh each
  autumn. Cache oa-v106.
- Review fixes: the Explore actions row sizes buttons by content (the ⋯ is a fixed 44px square); a film already in
  My plans still holds its Plan slot (`filmCands` keeps only `filmIn` showtimes); Plan card buttons wrap under 375px;
  "Film in concert" / ciné-concerts stay in the Plan; "Your week" heading is visually hidden (screen readers keep it);
  map legend and "© OpenStreetMap contributors" are HTML under the map; offline the map says it needs a connection.
  Wikipedia fallback uses Wikipedia's short description only, a bot user agent, and the full title when no year.
  Cache oa-v107.

## Batch 20 (branch `batch-20`, owner 15 Dec) · Trips & hikes bar, more skiing
- **Bar on Trips & hikes** like Culture's: `Day trips / Hikes / Skiing` (Zurich: `Day trips / Skiing`). Last "Batch 20" script block wraps `renderTrips` (outermost layer) and adds `.seg3.tseg` as the first child of `#trips`; every other child gets `.tsoff` unless it belongs to `ui.tsub` (`#hikes` → hikes, `#skiing` → ski, everything else → trips). Choice saved in localStorage `oa-tsub`. When `ui.tripOpen` changes to a hike/trip (e.g. My plans deep link), the bar switches to that group. Ski-row clicks re-add `#skiing`, so the block re-applies after them.
- **Sticky bar**: `html,body{overflow-x:hidden}` (line ~692) makes body a scroll container and silently disables `position:sticky` everywhere (that's also why `.day h3` never stuck). Batch 20 switches to `overflow-x:clip` **only while `#trips` is visible** (`html:has(#trips:not([hidden]))`), so other tabs are unchanged. `scroll-margin-top:72px` on trip/hike/ski cards keeps opened cards below the bar.
- **Six more ski areas** (SKI data): Geneva: Les Gets–Morzine (€50, coach from GVA 1h15–1h30), Les Carroz / Grand Massif (€57 Villages, €61 full; weekend Eurobus €35 return), Les Paccots (CHF 45). Zurich: Amden (CHF 41, free bus from Ziegelbrücke), Pizol (CHF 68), Atzmännig (CHF 35, last season). Rejected as > 90 min: Megève (~2h, change at Sallanches), Saint-Gervais (~1h45), Flaine itself (~1h45; Les Carroz is on the way). Zurich subtitle no longer says "France included".
- sw.js cache `oa-v108`. Tests: tests/b20.py, b20b.py.
- **Review fixes**: group visibility is now pure CSS from `#trips[data-tsub]` (another layer replaces `p.empty` via outerHTML after render, so per-child classes leaked). A `[data-mptrip]` capture listener sets the group even when the trip was already open; switching groups closes a hidden open trip; bar buttons are reused so keyboard focus stays.
- **Equipment rental line** (owner 15 Dec, "cheapest shop"): each SKI entry has `rent`, shown as "Equipment rental:". Almost no shop publishes a one-day price, so most lines name the shop nearest the lifts and say the price isn't published; only Flumserberg (Intersport, ~CHF 77 economy set, 24/25 list) and Sattel ("one, two, ski" package ~CHF 122) have figures. Saint-Cergue, Les Paccots and Atzmännig list no shop at the slopes → suggest Decathlon rental the day before (pick up 16:00 day before, return 11:00 day after). Revisit when shops publish 26/27 prices.
- **Season dates (owner 15 Dec)**: every ski area now has real 2026/27 dates (resort/skiinfo/onthesnow); only Pizol and Atzmännig say 'not announced yet' with last season's dates. The per-card 'check before you go' price note is gone; the section subtitle mentions date-based pricing once.

## Batch 22 (branch `batch-22`, owner 15 Dec) · fresh start, tutorial, dog question
- **Fresh start**: `PREFS_V` 3 → 4, so every user (new device or account) gets the "Check your preferences" window once, pre-filled, with a "Fresh start…" line; saved plans stay.
- **Tutorial** (last "Batch 22" block): 4 screens right after the setup is confirmed/saved (wraps `markPrefs`, starts when `#onb` disappears): Plan · Explore & Culture · Trips & hikes · My plans & settings. Switches the tab behind, rings the nav item(s) and ⚙. Once per device (`oa-tour-v`=1); `OA_TOUR.start()` replays it. Skip/Back/Next/Done, Esc closes.
- **Dog question** reworded to "Are you interested in dog-friendly events?" (+ note that you can have a dog and say no). Same `dogOwn` flag underneath.
- **Notifications** stopped because GitHub's scheduler only starts notify.yml at ~22:00–00:30 Zurich now, after every sending window (daily 7–19, weekly 11–20, nudge 10–20). Last nudge 9 Dec. A manual `workflow_dispatch` with kind=auto works. Proposed fix: an outside daily trigger at 08:23 / 12:23 / 19:23 Zurich (needs owner approval).
- Tour text rewritten (owner 15 Dec): each screen = one intro line + 3 bullets on what the tab does (Plan: matched to preferences, Weekend/Weekday evenings, swipe, I'm going/Not for me, My preferences; Explore: everything, topic chips like Board games & quizzes / Meeting people, More filters, Culture; Trips: day trips, hikes map+GPX, skiing; My plans: Add to calendar, Share, Remove, Paste a friend's invite, ⚙). Zurich beta note gets margin-bottom 12px on every tab (was touching the next box).

## Batch 23 (branch `batch-23`, owner 15 Dec) · spotlight tour + Topics chip
- **Tour v2** replaces the 4-card tour: 13 steps over 5 sections (Plan 4, Explore 3, Culture 2, Trips 2, My plans 2). Each step opens its tab (My plans via `openPlans(true)`), scrolls to top, lights ONE element (`.tspot` box-shadow cutout) and puts the card where it doesn't cover it (scrolls the target up / trims tall targets to the room left). `TOUR_V="2"`, key `oa-tour-v`. Settings → "Take the tour again" (`#tourbtn`, after `#prefsbtn`). Still auto-starts after the setup (wrapped `markPrefs`).
- **Explore topics**: the sideways-scrolling category chips are hidden (`#exchips>[data-excat]{display:none}`) and replaced by one `Topics ▾` chip (`.ex-topics`) that opens a bottom sheet (`#extopics`) with the same `[data-excat]` buttons grouped Culture / People / Going out / Active & creative, so the existing EX click handler does the filtering. Chip shows "Topics", the one topic's name (ellipsis), or "Topics · n". "Back to my interests" in the sheet clicks the My interests mode. Divider hidden < 375 px.
- Tests: tests/b23.py (tour 393 + 320 dark, Topics sheet).
- Review fixes: the tour resets each tab to its default view before lighting (Plan → Weekend, Culture → Concerts & theatre, Trips → Day trips, closes an open trip) and restores the person's Cinema/Skiing/Evenings choice afterwards; if a target is missing it lights the tab's nav button instead. Step 10 text drops "Hikes" in Zurich. Tab key stays inside the tour card. Topics chip: no leading icon and no divider; under 375 px the mode chips read "Interests" / "All"; one topic shows a short name ("Board games"); sheet footer (Back to my interests / Done) is sticky; focus returns to the tapped topic.

## Batch 24 (owner 15 Dec) · theatre vs "fête", 14 days of cinema, morning updates
- `gloss()`: a title-only "Festival" match (from "fête") becomes "Theatre play" when the venue is a theatre/salle/scène; `tags()` then drops festivals/party for such plays. harvest.mjs `catsOf`: "fete" is dropped when "culture" also matched and no strong festival/party word is present (the venue isn't known there, so the card-side rule does the real work).
- cinema.mjs collects 14 days (was 8). Days in range with no screenings at all show "Times for this day aren't out yet. Cinemas publish the new week (Wednesday to Tuesday) on Monday or Tuesday." Branch test 15 Dec: next week covered to Tue 22 everywhere, Arena to Wed 23.
- Scheduled task "Out & About: notifications + morning data update" (08:23 / 12:23 / 19:23 Zurich): every run dispatches notify.yml kind=auto; the 08:23 run also dispatches cinema.yml and harvest.yml, because GitHub starts their crons ~15 h late.

## Batch 25 (branch `batch-25`, owner 15 Dec) · PR opened
Done on the branch (pushed; nightly collector runs on it):
- **Concert tiers** (`scripts/fame.mjs`, called from harvest.mjs after the day cap): headliner from the title → Deezer
  public search (`nb_fan`, exact name only; two same-name artists = ambiguous, needs Wikipedia backing) and Wikipedia
  monthly readers (en/fr/de; one-word names need a person/band article). Tier 1 ≥250k fans or ≥15k readers; tier 2
  ≥25k / ≥2.5k; else 3. Never tier 1: tributes (incl. acts that no longer tour, GONE list), film-with-orchestra and
  franchise shows, family/ice shows, club nights, quizzes/talks, galas. Arena bumps a tier; small rooms cap at 2;
  unknown act in an arena = 1. Cache `data/fame.json` (30 d found / 7 d not found, 350 lookups a night).
  `p:"big"` + tier 3 is dropped ("smaller gig, months away"); it comes back as a normal event within two weeks.
  Events carry `tier`, `fans`, `wiki`, `act`, `few` (few tickets, Docks/Bierhübeli), `xtra` (extra date, from title).
- **Culture › Concerts & theatre** (Batch 17 block edited): "Big names · book ahead" shows tier 1 (and hand-written
  ones), adds tier-1 events of the next two weeks at the top, hides tier 2 behind "+ N more concerts by known acts";
  badges Sold out / Few tickets left / Extra date. New "Festivals 2027" section from `scripts/festivals.json`
  (hand-kept facts; harvest marks `so` only if the site says this year's edition is sold out) → `AUTO.fest`.
- **Alerts** (notify.mjs, kind auto): festival `keys` dates the evening before (≥17:00) and that morning (≤11:00);
  weekly "New big names in <city>" (tier 1 first seen in the last 7 days) Tue–Thu 17–20h. Both to `weekly` subscribers
  by their home city. URL `./#culture` — NOT YET handled by the app (add a hash handler that opens Culture › live).
- **Zurich sources**: new readers in venues.mjs `socialcircle` (noscript list, CH only, pin), `comedykiss`
  (shows.comedykiss.ch Tickettailor), `volkshaus` (concerts/musicals/shows/dance + anything in English),
  `tonhalle` (paged via `pageUrl`/`pages`); venue readers may now return their own `place`/`price`/`desc`.
  Removed dead feeds zuri.net, newinzurich, guidle, comedykiss.ch, old Tonhalle URL. Added Eventfrog Winterthur and
  8 Meetup groups. Research: circle.eu = Social Circle; Les Amis' Meetup group was deleted (no other source).
- Search: query words are folded in qOk too (they already were on input; harmless).
- sw.js oa-v117.

Also in this batch (after the first notes above):
- Review fixes: an act not rated tonight (cap of 450 lookups, or both services down) is kept as `tier:null`
  (shown with the known acts) instead of dropped; every headliner name is tried and the best tier wins; festival
  "sold out" needs real sold-out wording ("programme complet" is not); alerts: festival morning push 08–11 only,
  home city falls back to `data.city`; weekly big-names push ignores acts first seen before 2026-12-18 (the new
  sources made everything "new" that week). Nostalgia tours ("Forever 90's", "Les Années 80") count as club nights.
- Explore: multi-day Christmas markets fold into one "Christmas markets" line per period block (deep green, tree
  icon, red ›) that opens a sheet built from the data (not only the visible rows); "Show in Explore" opens the row.
  Single-day rows repeating a multi-day item (same title start, same place, day inside its run) are removed.
- ☂ removed from the search row ("Rainy-day picks" under More filters › Show does the same); 🎲 is now
  "Pick one for me" in a "Quick" row at the top of More filters and closes the sheet.
- Plan: the mood-chip row is already hidden since an earlier batch (interests live in My preferences), so no
  Topics sheet was added there.
- Trips › Day trips: "Wine season" line (wine red, glass icon) Apr–Oct or 45 days before a dated item, opening a
  sheet: Caves Ouvertes Genève Sat 22 May 2027, Caves Ouvertes Vaudoises (2027 dates not out; 2026 was 23–24 May),
  Lavaux, Mandement, Neuchâtel Fête des Vendanges, Goldküste vineyard walk, Zürichsee-Rundweg Stäfa–Meilen.
  Data: WINE array in the Batch 25 block (update yearly).
- `#culture` hash (used by the ticket alerts) opens Culture › Concerts & theatre.
- Tiers (owner 15 Dec, "unknown crap" in Zurich): an arena alone never makes a big name — unknown act in an arena = known (2); arena lifts only tier 3 → 2. "X by Firstname Lastname" and Stahlzeit count as tributes.
- Map view: mockup rejected (drawn map); owner wants a real map (OpenStreetMap preferred) or none. Next session.
- First branch run: Social Circle 35, Comedy Kiss 24, Volkshaus 79, Tonhalle 103 (12 pages), Eventfrog Winterthur 536,
  new Meetup groups 8–20 each (zuri-expats 0). zurich-openair site fetch fails (network) — harmless.

## Batch 27 (22 Dec)
- Skiing (Geneva): added Les Contamines–Hauteluce at the owner's request although it is about 2 h by public transport (about 1h15 by car); its card says so. €55.80 day pass 2026-27. sw.js oa-v119.
