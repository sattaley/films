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
