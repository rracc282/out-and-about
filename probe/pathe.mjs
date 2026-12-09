import fs from "node:fs";
const UA = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "accept-language": "en,fr;q=0.8,de;q=0.7" };
const g = async u => { try { const r = await fetch(u, { headers: UA }); return r.status + "\n" + await r.text(); } catch (e) { return "ERR " + e; } };
fs.mkdirSync("probe/out", { recursive: true });
fs.writeFileSync("probe/out/pathe_shows.txt", await g("https://www.pathe.ch/api/cinema/cinema-pathe-balexert/shows?language=en"));
fs.writeFileSync("probe/out/pathe_bola.txt", await g("https://www.pathe.ch/api/show/la-bola-negra-54506?language=en"));
const sh = JSON.parse(fs.readFileSync("probe/out/pathe_shows.txt", "utf8").split("\n").slice(1).join("\n") || "{}").shows || {};
let n = 0; for (const [slug, s] of Object.entries(sh)) { const d = Object.keys(s.days || {})[0]; if (!d || n > 5) continue; if (!(s.days[d].versions || []).some(v => /^sub|vo/.test(v))) continue; n++;
  fs.writeFileSync(`probe/out/pathe_st_${n}.txt`, slug + " " + d + "\n" + await g(`https://www.pathe.ch/api/show/${slug}/showtimes/cinema-pathe-balexert/${d}?language=en`)); }
