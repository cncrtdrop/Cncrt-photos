// Étude marques sur Vestiaire Collective (Chrome du HP, page fr.vestiairecollective.com ouverte).
// Usage : charger ce fichier (fetch raw + eval), puis window.__V = VC.run() ; suivre VC.state ; résultats dans localStorage 'cncrtVestiaire'.
// Mesure : « part vendue » = vendus / (vendus + en vente) dans l'index de recherche (les vendus récents restent indexés).
// Vintage = recherche texte « vintage » dans la marque (recoupe le catalogue /vintage/ de Vestiaire) ; récent = total − vintage.
// Vêtements uniquement (categoryLvl0 12), tous univers. 1 requête toutes les ~2,5 s, arrêt au premier statut ≠ 200.
(() => {
const VC = window.VC = { state: { running: false, stop: false, i: 0, n: 0, err: null } };
VC.MARQUES = ['Homecore','Com8','Royalwear','Wrung','Bullrot','Unkut','Fubu','Karl Kani','Phat Farm','Cross Colours','Walker Wear','Ecko','Enyce','Mecca','Avirex','Schott','Chevignon','Redskins','Cockpit','Fleurs de Bagne','Le Laboureur','Vetra','Adolphe Lafont','Bleu de Chauffe','Best Company','Naj Oleari','El Charro','Iceberg','Moschino','Paul & Shark','C.P. Company','Stone Island','Neighborhood','Wtaps','Human Made','Kapital','Evisu','Momotaro','Undercover','A Bathing Ape','Maharishi','Montbell','Patta','Palace','Supreme','Zoo York','Oxbow','Mammut','Berghaus','Oakley','Arc\'teryx','Salomon','Patagonia','Sergio Tacchini','Admiral','Starter','Lotto','Diadora','Nike','Adidas','Reebok','Fila','Kappa','Ellesse','Le Coq Sportif','Umbro','Puma','Champion','Lacoste','Polo Ralph Lauren','Ralph Lauren','Tommy Hilfiger','Tommy Jeans','Carhartt','Carhartt WIP','The North Face','Stussy','Levi\'s','Lee','Wrangler','Diesel','Quiksilver','Billabong','Rip Curl','Napapijri','Helly Hansen','Timberland','Dickies','Obey','Kulte','Hélas','K-Way','Aigle','New Era','DC Shoes','Pierre Cardin','Benetton','Cleptomanicx','Magenta','Petrol Industries','Kaotiko'];
const KEY = 'cncrtVestiaire';
const W = ms => new Promise(r => setTimeout(r, ms));
const N = s => (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
VC.load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { runs: {} }; } catch (e) { return { runs: {} }; } };
VC.save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} };
VC.q = async (filters, limit, facets, q) => {
  const body = { pagination: { offset: 0, limit }, fields: ['price', 'brand', 'sold', 'likes', 'createdAt'], facets: { fields: facets, stats: ['price'] }, sortBy: 'relevance', filters, locale: { country: 'FR', currency: 'EUR', language: 'fr', sizeType: 'FR' }, mySizes: null };
  if (q) body.q = q;
  await W(2200 + Math.random() * 800);
  const r = await fetch('https://search.vestiairecollective.com/v1/product/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status !== 200) { VC.state.stop = true; VC.state.err = 'HTTP ' + r.status; throw new Error(VC.state.err); }
  return r.json();
};
const sc = j => { const f = (j.facets && j.facets.fields && j.facets.fields.sold) || []; const g = id => (f.find(x => x.id === id) || {}).count || 0; return { enVente: g('0'), vendus: g('1') }; };
const med = a => { a = a.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
VC.brand = async (nom) => {
  const L = await VC.q({ 'categoryLvl0.id': ['12'] }, 1, ['brand'], nom);
  const bs = (L.facets.fields.brand || []);
  const b = bs.find(x => N(x.name) === N(nom)) || bs.find(x => N(x.name).startsWith(N(nom)));
  if (!b) return { nom, absent: true };
  const F = { 'brand.id': [b.id], 'categoryLvl0.id': ['12'] };
  const T = await VC.q(F, 1, ['sold', 'priceRange']);
  const V = await VC.q(F, 1, ['sold'], 'vintage');
  const S = await VC.q({ ...F, sold: ['1'] }, 100, ['sold']);
  const A = await VC.q({ ...F, sold: ['0'] }, 100, ['sold']);
  const t = sc(T), v = sc(V);
  return { nom, id: b.id, vcNom: b.name, tot: t, vint: v,
    prixVendu: med(S.items.map(i => i.price.cents / 100)), prixEnVente: med(A.items.map(i => i.price.cents / 100)),
    likesVendu: med(S.items.map(i => i.likes)), likesEnVente: med(A.items.map(i => i.likes)) };
};
VC.run = async (tag) => {
  tag = tag || new Date().toISOString().slice(0, 10);
  const d = VC.load(); d.runs[tag] = d.runs[tag] || { t: Date.now(), m: {} }; VC.save(d);
  VC.state = { running: true, stop: false, i: 0, n: VC.MARQUES.length, err: null, tag };
  for (const nom of VC.MARQUES) {
    VC.state.i++;
    const dd = VC.load(); if (dd.runs[tag].m[nom]) continue;
    try { const r = await VC.brand(nom); dd.runs[tag].m[nom] = r; VC.save(dd); }
    catch (e) { VC.state.err = VC.state.err || String(e); if (VC.state.stop) break; }
  }
  VC.state.running = false; return VC.state;
};
VC.table = (tag) => {
  const d = VC.load(); const m = d.runs[tag].m; const pct = (s, e) => (s + e) ? +(100 * s / (s + e)).toFixed(1) : null;
  return Object.values(m).filter(r => !r.absent).map(r => {
    const rec = { enVente: r.tot.enVente - r.vint.enVente, vendus: r.tot.vendus - r.vint.vendus };
    return { marque: r.vcNom, n: r.tot.enVente + r.tot.vendus, part: pct(r.tot.vendus, r.tot.enVente),
      nVint: r.vint.enVente + r.vint.vendus, partVint: pct(r.vint.vendus, r.vint.enVente),
      nRec: rec.enVente + rec.vendus, partRec: pct(rec.vendus, rec.enVente),
      prixVendu: r.prixVendu, prixEnVente: r.prixEnVente };
  }).sort((a, b) => (b.part || 0) - (a.part || 0));
};
})();
'vestiaire ok';
// ---- Découverte (25/12) : marques remontées par Vestiaire lui-même (top vendus par univers × catégorie × gamme de prix) ----
(() => {
const VC = window.VC; const KEY2 = 'cncrtVestiaireDecouv';
VC.load2 = () => { try { return JSON.parse(localStorage.getItem(KEY2)) || { brands: {}, m: {} }; } catch (e) { return { brands: {}, m: {} }; } };
VC.save2 = d => { try { localStorage.setItem(KEY2, JSON.stringify(d)); } catch (e) {} };
VC.discover = async () => {
  const d = VC.load2(); const add = (j, src) => { for (const b of (j.facets.fields.brand || [])) { const x = d.brands[b.id] = d.brands[b.id] || { id: b.id, nom: b.name, src: [] }; if (x.src.length < 6) x.src.push(src); } };
  VC.state = { running: true, phase: 'discover', i: 0, err: null };
  const cats = {};
  for (const u of ['1', '2']) {
    const base = { 'universe.id': [u], 'categoryLvl0.id': ['12'] };
    const c = await VC.q({ ...base, sold: ['1'] }, 1, ['brand', 'categoryLvl1']); add(c, 'u' + u); cats[u] = (c.facets.fields.categoryLvl1 || []).slice(0, 10).map(x => x.id);
    for (const pr of ['0-100', '100-500']) { add(await VC.q({ ...base, sold: ['1'], priceRange: [pr] }, 1, ['brand']), 'u' + u + ' ' + pr); VC.state.i++; }
    for (const cat of cats[u]) { add(await VC.q({ ...base, sold: ['1'], 'categoryLvl1.id': [cat], priceRange: ['0-100'] }, 1, ['brand']), 'u' + u + ' c' + cat); VC.state.i++; VC.save2(d); }
  }
  VC.save2(d); VC.state.running = false; return Object.keys(d.brands).length;
};
VC.measure = async () => {
  const d = VC.load2(); const ids = Object.keys(d.brands); VC.state = { running: true, phase: 'measure', i: 0, n: ids.length, err: null, stop: false };
  const fc = (j, f) => Object.fromEntries(((j.facets.fields[f]) || []).map(x => [x.id, x.count]));
  const med = a => { a = a.sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  for (const id of ids) {
    VC.state.i++; if (d.m[id]) continue;
    try {
      const F = { 'brand.id': [id], 'categoryLvl0.id': ['12'] };
      const T = await VC.q(F, 1, ['sold', 'priceRange']);
      const S = await VC.q({ ...F, sold: ['1'] }, 60, ['priceRange']);
      d.m[id] = { nom: d.brands[id].nom, sold: fc(T, 'sold'), pr: fc(T, 'priceRange'), prS: fc(S, 'priceRange'), prixVendu: med(S.items.map(i => i.price.cents / 100)), likes: med(S.items.map(i => i.likes)) };
      VC.save2(d);
    } catch (e) { VC.state.err = String(e); if (VC.state.stop) break; }
  }
  VC.state.running = false; return VC.state;
};
VC.go2 = async () => { await VC.discover(); return VC.measure(); };
})();
// ---- Découverte élargie (26/12) : toutes gammes de prix, vendus ET en vente, par univers × catégorie (vêtements) ----
(() => {
const VC = window.VC;
VC.discover3 = async () => {
  const d = VC.load2(); let nouv = 0;
  const add = (j, src) => { for (const b of (j.facets.fields.brand || [])) { if (!d.brands[b.id]) { d.brands[b.id] = { id: b.id, nom: b.name, src: [] }; nouv++; } } };
  VC.state = { running: true, phase: 'discover3', i: 0, err: null, stop: false };
  try {
    for (const u of ['1', '2']) {
      const base = { 'universe.id': [u], 'categoryLvl0.id': ['12'] };
      const c = await VC.q(base, 1, ['categoryLvl1']); const cats = (c.facets.fields.categoryLvl1 || []).slice(0, 16).map(x => x.id);
      for (const cat of cats) for (const pr of ['0-100', '100-500', '500+']) for (const so of ['1', '0']) {
        add(await VC.q({ ...base, 'categoryLvl1.id': [cat], priceRange: [pr], sold: [so] }, 1, ['brand']), ''); VC.state.i++; VC.state.nouv = nouv; VC.save2(d);
      }
    }
  } catch (e) { VC.state.err = String(e); }
  VC.save2(d); VC.state.running = false; return nouv;
};
VC.go3 = async () => { await VC.discover3(); if (VC.state.stop) return VC.state; return VC.measure(); };
})();
