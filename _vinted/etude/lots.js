// Recherche de vendeurs Vinted (particuliers) avec une grosse réduction sur les lots, sur des marques cibles.
// Navigateur intégré, onglet www.vinted.fr connecté. Données : localStorage 'cncrtLots'.
// Rythme : 1 requête toutes les 5 à 9 s, arrêt immédiat au premier 429/403. Jamais de pages d'annonces.
// Étapes : LOTS.scan() (pages de recherche) -> LOTS.check() (profils : bundle_discount) -> LOTS.wardrobe() (garde-robe des vendeurs retenus).
// Ou tout d'un coup : LOTS.go().
(function () {
const L = window.LOTS = window.LOTS || {};
const KEY = 'cncrtLots';
const N = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
L.load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
L.save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { L.state.err = 'save ' + e; } };
L.sleep = (a, b) => new Promise(r => setTimeout(r, a + Math.random() * (b - a)));
L.state = { running: false, stop: false, phase: '', i: 0, n: 0, err: null };
// Liste validée par Guillaume le 26/12 : _vinted/marques_cibles.md. [requête, motifs (marque affichée normalisée), groupe, vintage seul]
L.MARQUES = [
  ['stussy',['stussy'],'A'],['patta',['patta'],'A'],['carhartt wip',['carhartt'],'A'],['supreme',['supreme'],'A'],['palace',['palace'],'A'],['corteiz',['corteiz','crtz'],'A'],
  ['aime leon dore',['aimeleondore'],'A'],['bape',['bape','bathingape'],'A'],['evisu',['evisu'],'A'],['maharishi',['maharishi'],'A'],['neighborhood',['neighborhood'],'A'],
  ['wtaps',['wtaps'],'A'],['kapital',['kapital'],'A'],['human made',['humanmade'],'A'],
  ['fleurs de bagne',['fleursdebagne'],'B'],['homecore',['homecore'],'B'],['wrung',['wrung'],'B'],['com8',['com8'],'B'],['royalwear',['royalwear'],'B'],['helas',['helas'],'B'],
  ['cleptomanicx',['cleptomanicx'],'B'],['unkut',['unkut'],'B'],['bullrot',['bullrot'],'B'],['karl kani',['karlkani'],'B'],['fubu',['fubu'],'B'],['ecko',['ecko'],'B'],['cross colours',['crosscolours'],'B'],
  ['chevignon',['chevignon'],'C',1],['avirex',['avirex'],'C',1],['schott',['schott'],'C',1],['redskins',['redskins'],'C',1],['diesel',['diesel'],'C',1],['levis',['levis'],'C',1],
  ['ralph lauren',['ralphlauren','poloralph','polobyralph'],'C',1],['lacoste',['lacoste'],'C',1],['tommy hilfiger',['tommyhilfiger','tommyjeans'],'C',1],
  ['nike acg',['nikeacg'],'D'],['nike',['nike'],'C',1],['adidas',['adidas'],'C',1],['reebok',['reebok'],'C',1],['le coq sportif',['lecoqsportif'],'C',1],['sergio tacchini',['sergiotacchini'],'C',1],
  ['ellesse',['ellesse'],'C',1],['kappa',['kappa'],'C',1],['fila',['fila'],'C',1],['champion',['champion'],'C',1],['oakley',['oakley'],'C',1],
  ['stone island',['stoneisland'],'D'],['cp company',['cpcompany'],'D'],['arcteryx',['arcteryx'],'D'],['patagonia',['patagonia'],'D'],['the north face',['thenorthface','northface'],'D'],
  ['margiela',['margiela','mm6'],'E'],['comme des garcons',['commedesgarcons'],'E'],['yohji yamamoto',['yohji'],'E'],['issey miyake',['isseymiyake','pleatsplease','hommeplisse'],'E'],
  ['jean paul gaultier',['gaultier'],'E'],['helmut lang',['helmutlang'],'E'],['vivienne westwood',['viviennewestwood'],'E'],['moschino',['moschino'],'E'],['mugler',['mugler'],'E'],['girbaud',['girbaud'],'E'],
  ['barbour',['barbour'],'F'],['harris tweed',['harristweed'],'F'],['burberry',['burberry'],'F'],['gran sasso',['gransasso'],'F'],['falconeri',['falconeri'],'F'],['john smedley',['johnsmedley'],'F']
];
const INFO = Object.fromEntries(L.MARQUES.map(([q, , g, v]) => [q, { g, v: !!v }]));
const matchBrand = (fl, titre) => { const n = N(fl) + (titre && /\bacg\b/i.test(titre) ? 'acg' : '');
  for (const [q, ms] of L.MARQUES) if (ms.some(m => n === m || n.startsWith(m) || (m.length >= 8 && n.includes(m)))) return q; return null; };
L.match = matchBrand; // « includes » seulement pour les motifs longs : évite « Blackwell Palace », « Altieri Palazzo »…
L.X = (u) => new Promise(res => { const x = new XMLHttpRequest(); x.open('GET', 'https://core.vinted.fr' + u); x.withCredentials = true;
  x.setRequestHeader('accept', 'application/json, text/plain, */*');
  x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (e) {} res([x.status, j]); };
  x.onerror = () => res(['err', null]); x.send(); });
const stopOn = st => { if (st === 429 || st === 403) { L.state.stop = true; L.state.err = 'HTTP ' + st; return true; } return false; };
// Page de recherche (rendue côté serveur) -> annonces
L.parse = (html) => {
  const u = html.replace(/\\+"/g, '"'); const out = [];
  for (const ch of u.split('"productItem":{').slice(1)) {
    const c = ch.slice(0, 6000);
    const id = (c.match(/^"id":(\d+)/) || [])[1]; if (!id) continue;
    const title = (c.match(/"title":"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
    const price = +((c.match(/"price":\{"amount":"([\d.]+)"/) || [])[1] || 0);
    const um = c.match(/"user":\{"id":(\d+),[^}]*?"isBusiness":(true|false)/);
    const fl = (c.match(/"firstLine":"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
    if (um) out.push({ id: +id, t: title.slice(0, 70), p: price, u: +um[1], biz: um[2] === 'true', fl: fl.slice(0, 40) });
  }
  return out;
};
// scan(pages, seulement = [requêtes] ou null, suffixe = '' ou ' vintage')
// Les annonces trouvées via « vintage » ou dont le titre l'indique sont marquées v=1.
const VINT = /vintage|\b(19)?[5-9]0'?s\b|ann[ée]es?\s?[5-9]0|\b19[5-9]\d\b|y2k|made in (usa|u\.s\.a|italy|england|uk)|old ?school|r[ée]tro|archive|deadstock/i;
L.scan = async (pages = 2, seulement = null, suffixe = '') => {
  const d = L.load(); d.items = d.items || {}; d.scanned = d.scanned || {};
  const liste = L.MARQUES.filter(([q]) => !seulement || seulement.includes(q));
  L.state = { running: true, stop: false, phase: 'scan' + suffixe, i: 0, n: liste.length * pages, err: null };
  for (const [q] of liste) for (let p = 1; p <= pages; p++) {
    if (L.state.stop) break;
    L.state.i++; const key = q + suffixe + '|' + p; if (d.scanned[key] != null) continue;
    await L.sleep(5000, 9000);
    let r; try { r = await fetch('/catalog?search_text=' + encodeURIComponent(q + suffixe) + '&order=newest_first&page=' + p, { credentials: 'include' }); } catch (e) { L.state.err = String(e); continue; }
    if (stopOn(r.status)) { L.state.running = false; return L.state; }
    if (r.status !== 200) continue;
    const it = L.parse(await r.text()); let k = 0;
    for (const i of it) { const b = matchBrand(i.fl, i.t) || matchBrand(i.t); if (!b) continue; i.b = b; if (suffixe.includes('vintage') || VINT.test(i.t)) i.v = 1; const old = d.items[i.id]; if (old && old.v) i.v = 1; d.items[i.id] = i; k++; }
    d.scanned[key] = k; L.save(d);
    if (it.length < 20) break;
  }
  L.state.running = false; return L.state;
};
// Profils : réduction sur les lots
// ordre 'nb' : vendeurs avec le plus d'articles cibles d'abord ; 'prix' : pièce cible la moins chère d'abord (repère mieux les vide-dressings).
// LOTS.state.stop = true arrête proprement la boucle.
L.check = async (cap = 350, ordre = 'nb', garder = null) => { // garder(annonce) : ne vérifier que les vendeurs ayant une annonce qui passe ce filtre
  const d = L.load(); d.users = d.users || {};
  const by = {}; for (const i of Object.values(d.items || {})) { if (i.biz) continue; (by[i.u] = by[i.u] || []).push(i); }
  const minp = id => Math.min(...by[id].map(i => i.p || 999));
  const ids = Object.keys(by).filter(id => !d.users[id] && (!garder || by[id].some(garder))).sort(ordre === 'prix' ? (a, b) => minp(a) - minp(b) || by[b].length - by[a].length : (a, b) => by[b].length - by[a].length).slice(0, cap);
  L.state = { running: true, stop: false, phase: 'check', i: 0, n: ids.length, err: null, t0: Date.now() };
  for (const id of ids) {
    if (L.state.stop) break;
    L.state.i++; if (d.users[id]) continue;
    await L.sleep(5000, 9000);
    let [st, j] = await L.X('/api/v2/users/' + id);
    if (st === 401) { // jeton de session expiré : le rafraîchir comme le fait le site, puis réessayer une fois
      try { await fetch('/web/api/auth/refresh', { method: 'POST', credentials: 'include' }); } catch (e) {}
      await L.sleep(3000, 5000); [st, j] = await L.X('/api/v2/users/' + id);
      if (st === 401) { L.state.stop = true; L.state.err = 'HTTP 401 (session)'; break; }
    }
    if (stopOn(st)) break;
    const u = j && j.user; if (!u) continue;
    const bd = u.bundle_discount || {}; const ds = (bd.enabled && bd.discounts) || [];
    const max = ds.reduce((m, x) => Math.max(m, +x.fraction || 0), 0);
    d.users[id] = { login: u.login, biz: !!u.business, cc: u.country_code || '', n: u.item_count, sold: u.given_item_count, fb: u.feedback_count, rep: u.feedback_reputation, hol: !!u.is_on_holiday,
      max, paliers: ds.map(x => [x.minimal_item_count, +x.fraction]), seen: by[id].length };
    L.save(d);
  }
  L.state.running = false; return L.state;
};
// Garde-robe des vendeurs à forte réduction : articles des marques cibles
L.wardrobe = async (seuil = 0.3) => {
  const d = L.load(); d.ward = d.ward || {};
  const ids = Object.entries(d.users || {}).filter(([, u]) => u.max >= seuil && !u.biz && !u.hol).map(([id]) => id);
  L.state = { running: true, stop: false, phase: 'wardrobe', i: 0, n: ids.length, err: null };
  for (const id of ids) {
    L.state.i++; if (d.ward[id]) continue;
    const it = []; let ok = true;
    for (let page = 1; page <= 3; page++) {
      await L.sleep(5000, 9000);
      const [st, j] = await L.X('/api/v2/wardrobe/' + id + '/items?page=' + page + '&per_page=96&order=newest_first');
      if (stopOn(st)) { ok = false; break; }
      if (!j || !j.items) { ok = false; break; }
      for (const i of j.items) {
        const br = typeof i.brand === 'string' ? i.brand : (i.brand_title || (i.brand && i.brand.title) || (i.item_box && i.item_box.first_line) || '');
        const b = matchBrand(br, i.title) || matchBrand(i.title || '');
        if (b) it.push([i.id, b, br.slice(0, 30), +((i.price && i.price.amount) || 0), (i.title || '').slice(0, 60), i.is_reserved ? 1 : 0]);
      }
      if (!j.pagination || page >= j.pagination.total_pages) break;
    }
    if (L.state.stop) break;
    d.ward[id] = { ok, it }; L.save(d);
  }
  L.state.running = false; return L.state;
};
// Consigne Guillaume : pour ces marques, seul le VINTAGE compte (la production récente n'intéresse personne).
L.VINTAGE_SEUL = L.MARQUES.filter(m => m[3]).map(m => m[0]);
// Plafonds de prix (Guillaume 27/12) : au-delà, la pièce ne compte pas.
L.PLAFOND = { 'patagonia': 40, 'the north face': 40 };
L.PLAFOND_GROUPE = { A: 40 }; // Guillaume 27/12 : plafonner aussi le groupe A (montant à confirmer, 40 € par défaut)
L.plafond = i => L.PLAFOND[i.b] || (INFO[i.b] && L.PLAFOND_GROUPE[INFO[i.b].g]) || null;
L.utile = i => (!L.VINTAGE_SEUL.includes(i.b) || i.v) && !(L.plafond(i) && i.p > L.plafond(i));
// Passe 2 (26/12) : Stüssy et Patta en profondeur, recherches « vintage », puis vérification dans l'ordre de priorité.
L.go2 = async () => {
  await L.scan(10, ['stussy', 'patta']); if (L.state.stop) return L.state;
  await L.scan(5, ['stussy', 'patta', 'redskins', 'chevignon', 'avirex', 'schott', 'carhartt wip', 'evisu', 'moschino', 'barbour', 'helmut lang', 'jean paul gaultier', 'issey miyake', 'stone island', 'cp company', 'arcteryx', 'bape'], ' vintage'); if (L.state.stop) return L.state;
  await L.check(Infinity, 'prix', i => i.b === 'stussy' || i.b === 'patta' || (i.v && L.utile(i))); if (L.state.stop) return L.state;
  return L.check(Infinity, 'prix', L.utile);
};
// Passe 3 (26/12, liste validée) : réattribue les marques, scanne les nouvelles, recherches « vintage » pour le groupe C, puis vérifie par groupe A,B,C,D,E,F.
L.go3 = async () => {
  { const d = L.load(); for (const i of Object.values(d.items || {})) { const b = matchBrand(i.fl, i.t) || matchBrand(i.t); if (b) i.b = b; else delete d.items[i.id]; } L.save(d); }
  const G = g => L.MARQUES.filter(m => m[2] === g).map(m => m[0]);
  await L.scan(3, [...G('A'), ...G('B'), ...G('D')]); if (L.state.stop) return L.state;
  await L.scan(3, G('C'), ' vintage'); if (L.state.stop) return L.state;
  await L.scan(2, [...G('E'), ...G('F')]); if (L.state.stop) return L.state;
  for (const g of ['A', 'B', 'C', 'D', 'E', 'F']) { await L.check(Infinity, 'prix', i => INFO[i.b] && INFO[i.b].g === g && L.utile(i)); if (L.state.stop) return L.state; }
  return L.state;
};
L.go = async () => { await L.scan(); if (L.state.stop) return L.state; await L.check(); if (L.state.stop) return L.state; return L.wardrobe(); };
// Résultat : vendeurs à forte réduction, triés par nombre d'articles cibles
L.result = (seuil = 0.3) => {
  const d = L.load(); return Object.entries(d.users || {}).filter(([, u]) => u.max >= seuil && !u.biz).map(([id, u]) => {
    const w = (d.ward || {})[id]; const it = w ? w.it : Object.values(d.items).filter(i => i.u == id && L.utile(i)).map(i => [i.id, i.b, i.fl, i.p, i.t, i.v ? 1 : 0]);
    const tot = it.reduce((s, x) => s + x[3], 0);
    return { id, login: u.login, cc: u.cc, max: u.max, paliers: u.paliers, n: u.n, sold: u.sold, fb: u.fb, hol: u.hol, cibles: it.length, marques: [...new Set(it.map(x => x[1]))], total: Math.round(tot), apresRemise: Math.round(tot * (1 - u.max)), it };
  }).sort((a, b) => b.max - a.max || b.cibles - a.cibles);
};
})();
'lots ok';
