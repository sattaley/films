// Va chercher sur TMDB l'affiche, l'image et la bande-annonce de chaque film de films.json,
// puis les écrit dans images.json. La clé vient du secret TMDB_KEY et n'est jamais affichée.
import { readFile, writeFile } from 'node:fs/promises';

const CLE = (process.env.TMDB_KEY || '').trim();
const BASE = process.env.TMDB_URL || 'https://api.themoviedb.org/3/';
if (!CLE) { console.log('::notice::Pas encore de secret TMDB_KEY : rien à faire.'); process.exit(0); }

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plat = s => norm(s).replace(/[^a-z0-9]/g, '');
// Même identifiant que dans index.html
const key = f => (norm(f.t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + f.y).slice(0, 120);
const pause = ms => new Promise(r => setTimeout(r, ms));

async function tmdb(chemin, q, essai = 0) {
  const u = new URL(BASE + chemin), jeton = CLE.length > 40;
  for (const x in q) u.searchParams.set(x, q[x]);
  if (!jeton) u.searchParams.set('api_key', CLE);
  let r;
  try { r = await fetch(u, jeton ? { headers: { Authorization: 'Bearer ' + CLE } } : {}); }
  catch { r = { ok: false, status: 0 }; }
  if (r.ok) return r.json();
  if (r.status === 401) { console.log('::error::TMDB refuse la clé. Vérifie le secret TMDB_KEY.'); process.exit(1); }
  if (essai < 4 && (r.status === 0 || r.status === 429 || r.status >= 500)) { await pause(1500 * (essai + 1)); return tmdb(chemin, q, essai + 1); }
  throw new Error('réponse ' + r.status);
}

async function trouve(f) {
  if (f.id) return tmdb('movie/' + f.id, { language: 'fr-FR' });
  const an = x => Math.abs((x.release_date || '').slice(0, 4) - f.y), c = plat(f.t);
  const pts = x => (plat(x.title) === c || plat(x.original_title) === c ? 100 : 0) - an(x) * 5 + Math.log1p(x.popularity || 0);
  for (const t of new Set([f.t, f.t.split(' : ')[0]])) {
    const q = { query: t, language: 'fr-FR', include_adult: 'false' };
    let a = await tmdb('search/movie', { ...q, year: f.y });
    if (!a.results?.length) a = await tmdb('search/movie', q);
    const m = (a.results || []).filter(x => x.release_date && an(x) <= 1).sort((x, y) => pts(y) - pts(x))[0];
    if (m) return m;
  }
}

function video(q) {
  const pts = x => (x.type === 'Trailer' ? 4 : 0) + (x.iso_639_1 === 'fr' ? 8 : 0) + (x.official ? 1 : 0);
  return (q.results || []).filter(x => x.site === 'YouTube' && /^(Trailer|Teaser)$/.test(x.type) && /^[\w-]{6,20}$/.test(x.key))
    .sort((a, b) => pts(b) - pts(a))[0];
}

// Une même plateforme a plusieurs offres (avec pub, etc.) ; les chaînes en option d'Amazon ou d'Apple sont ignorées.
function plateforme(n) {
  if (/^cin[eé]\+ ocs/i.test(n)) return 'Ciné+ OCS';
  if (/channel/i.test(n)) return null;
  return n.replace(/\s+(basic |standard )?with ads$/i, '').replace(/\s+premium$/i, '').replace(/\s+plus$/i, '+').replace(/^Amazon Prime Video$/, 'Prime Video').trim();
}

const films = JSON.parse(await readFile('films.json', 'utf8'));
let avant = {};
try { avant = JSON.parse(await readFile('images.json', 'utf8')); } catch {}
let ouAvant = {};
try { ouAvant = JSON.parse(await readFile('plateformes.json', 'utf8')).films; } catch {}
const apres = {}, sans = [], rates = [], doutes = [], ou = {}, compte = {}, brut = {};
const file = [...films];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let f; (f = file.shift());) {
    const k = key(f);
    try {
      const m = await trouve(f);
      if (!m) { sans.push(f.t); continue; }
      const d = await tmdb('movie/' + m.id, { language: 'fr-FR', append_to_response: 'videos,credits,watch/providers', include_video_language: 'fr,en' });
      const v = video(d.videos || {});
      const fr = d['watch/providers']?.results?.FR || {}, noms = new Set();
      for (const x of [...(fr.flatrate || []), ...(fr.free || []), ...(fr.ads || [])]) {
        brut[x.provider_name] = (brut[x.provider_name] || 0) + 1;
        const n = plateforme(x.provider_name); if (n) noms.add(n);
      }
      if (noms.size) ou[k] = [...noms].sort();
      for (const n of noms) compte[n] = (compte[n] || 0) + 1;
      // Contrôle : un réalisateur différent ou une durée très éloignée signale un mauvais film.
      const real = (d.credits?.crew || []).filter(x => x.job === 'Director').map(x => x.name);
      const memeReal = real.some(n => plat(f.r).includes(plat(n.split(' ').pop())) || plat(f.r).includes(plat(n.split(' ')[0])));
      const ecart = d.runtime ? Math.abs(d.runtime - f.d) : 0;
      if (!memeReal || ecart > 5) doutes.push(`${memeReal ? 'durée' : 'RÉALISATEUR'} | ${f.t} (${f.y}, ${f.d} min, ${f.r}) -> ${d.title} (${(d.release_date || '').slice(0, 4)}, ${d.runtime} min, ${real.join(', ')}) n° ${m.id}`);
      apres[k] = { id: m.id, p: m.poster_path || null, b: m.backdrop_path || null, v: v ? v.key : null, ...(v ? { l: v.iso_639_1 } : {}) };
    } catch (e) { rates.push(f.t); if (avant[k]) apres[k] = avant[k]; if (ouAvant[k]) ou[k] = ouAvant[k]; }
  }
}));
if (Object.keys(apres).length < films.length / 2) { console.log('::error::Trop de films en échec, images.json n\'est pas modifié.'); process.exit(1); }
await writeFile('images.json', '{\n' + Object.keys(apres).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(apres[k])).join(',\n') + '\n}\n');
await writeFile('plateformes.json', '{"maj":"' + new Date().toISOString().slice(0, 10) + '","films":{\n' + Object.keys(ou).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(ou[k])).join(',\n') + '\n}}\n');
const tri = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(x => x.join(' ')).join(' ; ');
console.log('Plateformes : ' + tri(compte) + '\nNoms TMDB : ' + tri(brut) + '\nFilms sur au moins une : ' + Object.keys(ou).length);
const n = Object.values(apres);
console.log(`Films : ${films.length}. Affiches : ${n.filter(x => x.p).length}. Bandes-annonces : ${n.filter(x => x.v).length}, dont VF : ${n.filter(x => x.l === 'fr').length}.`);
if (sans.length) console.log('Introuvables : ' + sans.join(' ; '));
if (doutes.length) console.log('À vérifier :\n' + doutes.sort().join('\n'));
if (rates.length) console.log('En échec : ' + rates.join(' ; '));

// ---------------------------------------------------------------------------
// Suite du catalogue : films connus et bien notés pris sur TMDB, écrits dans auto.json.
// Les films de films.json, choisis à la main, ne sont jamais remplacés.
const CIBLE = 3400;
// Places gardées dans la suite pour les films récents (quatre dernières années).
const RECENTS = 700, DEPUIS = new Date().getFullYear() - 3;
const recent = m => +m.release_date.slice(0, 4) >= DEPUIS;
const jour = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const dejaIds = new Set(n.map(x => x.id)), dejaCles = new Set(films.map(key));
let ancienne = [];
try { ancienne = JSON.parse(await readFile('auto.json', 'utf8')).films; } catch {}
const connus = new Set(ancienne.map(f => f.id));

const candidats = new Map();
async function decouvre(q, pages, bonus) {
  const base = { language: 'fr-FR', region: 'FR', include_adult: 'false', include_video: 'false', sort_by: 'vote_count.desc', without_genres: '99,10770', 'primary_release_date.lte': jour(20), ...q };
  const liste = Array.from({ length: pages }, (_, i) => i + 1);
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let p; (p = liste.shift());) {
      let a; try { a = await tmdb('discover/movie', { ...base, page: p }); } catch { continue; }
      if (p >= a.total_pages) liste.length = 0;
      for (const m of a.results || []) {
        if (dejaIds.has(m.id) || !m.overview || !m.poster_path || !m.release_date) continue;
        const c = candidats.get(m.id) || { m, s: Math.log10(m.vote_count + 1) * (m.vote_average / 7) + (connus.has(m.id) ? .5 : 0) };
        c.s += bonus; candidats.set(m.id, c);
      }
    }
  }));
}
await decouvre({ watch_region: 'FR', with_watch_monetization_types: 'flatrate|free|ads', 'vote_count.gte': 300, 'vote_average.gte': 6.2 }, 130, .7);
await decouvre({ 'vote_count.gte': 1200, 'vote_average.gte': 6.4 }, 110, 0);
await decouvre({ 'vote_count.gte': 80, 'vote_average.gte': 6.3, 'primary_release_date.gte': jour(540) }, 15, .6);
await decouvre({ 'vote_count.gte': 60, 'vote_average.gte': 6, 'primary_release_date.gte': DEPUIS + '-01-01' }, 60, .3);
await decouvre({ with_original_language: 'fr', 'vote_count.gte': 150, 'vote_average.gte': 6 }, 30, .4);

const GENRE = { 878: 'sf', 18: 'dr', 53: 'th', 9648: 'th', 80: 'th', 28: 'ac', 35: 'co', 16: 'an', 27: 'ho', 12: 'av', 14: 'av', 37: 'av', 10749: 'dr', 36: 'dr', 10752: 'dr' };
function classe(d) {
  const G = (d.genres || []).map(x => x.id), a = x => G.includes(x), mots = (d.keywords?.keywords || []).map(x => x.name).join(' | ').toLowerCase(), m = r => r.test(mots);
  let g = [...new Set(G.map(x => GENRE[x]).filter(Boolean))];
  for (const x of ['sf', 'ho', 'an']) if (g.includes(x)) g = [x, ...g.filter(y => y !== x)];
  const h = [];
  if (a(35) && !a(27)) h.push('rire');
  if (a(27) || (a(53) && !a(28) && !a(12)) || m(/serial killer|psychological thriller|haunt|suspense/)) h.push('fris');
  if (a(28) || a(10752) || m(/survival|martial arts|heist|car race|boxing/)) h.push('adre');
  if (a(12) || a(14) || a(37) || (a(878) && !a(53)) || (a(16) && !a(18))) h.push('evad');
  if (m(/philosoph|existential|dystopia|time travel|artificial intelligence|courtroom|politic|psycholog|amnesia|social (issue|commentary|class|injustice)|racism|investigat|surreal|moral|journalis/) && (!a(35) || a(18)) || a(9648) || a(36)) h.push('refl');
  if (a(10749) || (a(18) && !a(53) && !a(27)) || m(/friendship|loss of|grief|coming of age|father son|mother daughter|dying|terminal illness/)) h.push('emu');
  return { g: g.slice(0, 2), h: (h.length ? h : [a(18) ? 'emu' : 'evad']).slice(0, 3) };
}
// Résumé court : des phrases entières tant que ça tient, sinon une coupe propre.
function court(t) {
  t = t.replace(/\s+/g, ' ').replace(/\s*[—–]\s*/g, ', ').trim();
  let r = '';
  for (const p of t.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$)|[^.!?…]*[.!?…]+/g) || [t]) { if ((r + p).length > 180) break; r += p; }
  r = r.trim();
  if (r.length >= 75 || r === t) return r;
  if (t.length <= 180) return t;
  const c = t.slice(0, 172); return c.slice(0, c.lastIndexOf(' ')).replace(/[\s,;:(]+$/, '') + '…';
}

const places = Math.round((CIBLE - films.length) * 1.12), classes = [...candidats.values()].sort((a, b) => b.s - a.s);
// Les meilleurs récents passent d'abord, les autres films prennent les places restantes.
const neufs = new Set(classes.filter(c => recent(c.m)).slice(0, Math.round(RECENTS * 1.12)));
for (const c of neufs) c.s += 100;
const choisis = classes.sort((a, b) => b.s - a.s).slice(0, places), suite = [], cles = new Set(dejaCles);
const attente = [...choisis];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let c; (c = attente.shift());) {
    try {
      const d = await tmdb('movie/' + c.m.id, { language: 'fr-FR', append_to_response: 'videos,credits,keywords,watch/providers', include_video_language: 'fr,en' });
      const r = (d.credits?.crew || []).filter(x => x.job === 'Director').map(x => [x.name, x.original_name].find(y => y && !/[^\u0000-\u024f\u1e00-\u1eff\u2010-\u2019]/.test(y))).filter(Boolean).slice(0, 2).join(' et ');
      if (!d.runtime || d.runtime < 65 || !d.overview || d.adult) continue;
      const { g, h } = classe(d); if (!g.length) continue;
      const v = video(d.videos || {}), fr = d['watch/providers']?.results?.FR || {}, o = [...new Set([...(fr.flatrate || []), ...(fr.free || []), ...(fr.ads || [])].map(x => plateforme(x.provider_name)).filter(Boolean))].sort();
      suite.push({ s: c.s, f: { t: d.title.trim(), y: +d.release_date.slice(0, 4), d: d.runtime, r, g, h, p: court(d.overview), id: d.id, a: d.poster_path, ...(d.backdrop_path ? { b: d.backdrop_path } : {}), ...(v ? { v: v.key, l: v.iso_639_1 } : {}), ...(o.length ? { o } : {}) } });
    } catch { const x = ancienne.find(f => f.id === c.m.id); if (x) suite.push({ s: c.s, f: x }); }
  }
}));
const auto = [];
for (const { f } of suite.sort((a, b) => b.s - a.s)) {
  const k = key(f); if (cles.has(k) || auto.length >= CIBLE - films.length) continue;
  cles.add(k); auto.push(f);
}
if (auto.length < ancienne.length / 2) { console.log('::warning::Suite du catalogue incomplète, auto.json n\'est pas modifié.'); process.exit(0); }
auto.sort((a, b) => a.id - b.id);
await writeFile('auto.json', '{"maj":"' + jour(0) + '","films":[\n' + auto.map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
const parGroupe = f => tri(auto.flatMap(f).reduce((o, x) => (o[x] = (o[x] || 0) + 1, o), {}));
console.log(`SUITE : ${candidats.size} candidats, ${auto.length} films ajoutés dont ${auto.filter(x => x.y >= DEPUIS).length} récents, total ${films.length + auto.length}. Avec bande-annonce : ${auto.filter(x => x.v).length}, VF : ${auto.filter(x => x.l === 'fr').length}. Inclus quelque part : ${auto.filter(x => x.o).length}.`);
console.log('SUITE genres : ' + parGroupe(x => x.g) + '\nSUITE humeurs : ' + parGroupe(x => x.h) + '\nSUITE plateformes : ' + parGroupe(x => x.o || []));
for (let i = 0; i < 25; i++) { const x = auto[Math.floor((i + .5) * auto.length / 25)]; console.log(`SUITE exemple | ${x.t} (${x.y}, ${x.d} min, ${x.r}) [${x.g}] [${x.h}] ${x.p}`); }
