// Panel de suivi du taux d'écoulement Vinted (étude CNCRT DROP, déc. 2026)
// S'exécute dans le navigateur intégré, onglet sur https://www.vinted.fr (connecté).
// Données gardées dans localStorage (clé 'cncrtPanel'), jamais de pages d'annonces une par une.
// Rythme : 1 requête toutes les 5 à 9 s. Arrêt immédiat au premier 429/403.
(function(){
const P = window.CNCRT = window.CNCRT || {};
const KEY = 'cncrtPanel';
P.load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch(e) { return {}; } };
P.save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch(e) { return 'ERR ' + e; } };
P.sleep = (a, b) => new Promise(r => setTimeout(r, a + Math.random() * (b - a)));
P.X = (u) => new Promise(res => { const x = new XMLHttpRequest(); x.open('GET', 'https://core.vinted.fr' + u); x.withCredentials = true;
  x.setRequestHeader('accept', 'application/json, text/plain, */*');
  x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch(e) {} res([x.status, j]); };
  x.onerror = () => res(['err', null]); x.send(); });
P.state = { running: false, stop: false, log: [] };
const EXCLUS = ['giulio83m', 'jul.corp'];

// candidats : [{id, strate:'niche'|'general', fam}]
P.select = async (candidats, quotas = { niche: 60, general: 90 }) => {
  const d = P.load(); d.panel = d.panel || []; d.rejets = d.rejets || [];
  const deja = new Set([...d.panel.map(s => s.id), ...d.rejets]);
  P.state.running = true; P.state.stop = false;
  for (const c of candidats) {
    if (P.state.stop) break;
    const n = d.panel.filter(s => s.strate === c.strate).length;
    if (n >= quotas[c.strate] || deja.has(c.id)) continue;
    deja.add(c.id);
    const [st, j] = await P.X('/api/v2/users/' + c.id);
    if (st === 429 || st === 403) { P.state.stop = true; P.state.log.push(['STOP', st]); break; }
    const u = j && j.user;
    if (u && !u.business && !EXCLUS.includes(u.login) && u.item_count >= 20 && u.item_count <= 500 && u.given_item_count >= 30) {
      d.panel.push({ id: c.id, login: u.login, strate: c.strate, fam: c.fam || '', cc: u.country_code, items0: u.item_count, sold0: u.given_item_count, fb0: u.feedback_count });
    } else d.rejets.push(c.id);
    P.save(d);
    await P.sleep(5000, 9000);
  }
  P.state.running = false; return d.panel.length;
};

// Relevé : liste des articles en ligne de chaque vendeur du panel (+ CNCRT en contrôle)
// Une réponse en erreur (hors 429/403) est réessayée 2 fois après 60-120 s ; 5 vendeurs en échec d'affilée = arrêt.
P.get = async (u) => {
  for (let k = 0; k < 3; k++) {
    const [st, j] = await P.X(u);
    if (st === 429 || st === 403) { P.state.stop = true; P.state.log.push(['STOP', st, u]); return [st, null]; }
    if (st === 200 && j) return [st, j];
    P.state.log.push(['retry', st, u]);
    await P.sleep(60000, 120000);
  }
  return ['fail', null];
};
P.snapshot = async (tag) => {
  const d = P.load(); d.snaps = d.snaps || {};
  const vendeurs = [...d.panel, { id: 165522295, login: 'cncrtdrop', strate: 'controle' }];
  const s = d.snaps[tag] || { t: Date.now(), v: {} };
  P.state.running = true; P.state.stop = false; let echecs = 0;
  for (const v of vendeurs) {
    if (P.state.stop) break;
    if (s.v[v.id] && !s.v[v.id].err) continue;
    const [su, ju] = await P.get('/api/v2/users/' + v.id);
    if (P.state.stop) break;
    const u = ju && ju.user;
    const rec = { sold: u ? u.given_item_count : null, n: u ? u.item_count : null, hol: u ? u.is_on_holiday : null, it: [], err: !u };
    await P.sleep(5000, 9000);
    if (u) {
      for (let page = 1; page <= 3; page++) {
        const [st, j] = await P.get('/api/v2/wardrobe/' + v.id + '/items?page=' + page + '&per_page=96&order=newest_first');
        if (P.state.stop) break;
        if (!j || !j.items) { rec.err = true; break; }
        for (const i of j.items) {
          const br = typeof i.brand === 'string' ? i.brand : (i.brand_title || (i.brand && i.brand.title) || (i.item_box && i.item_box.first_line) || '');
          const sz = typeof i.size === 'string' ? i.size : (i.size_title || '');
          rec.it.push([i.id, br.slice(0, 30), +((i.price && i.price.amount) || 0), i.favourite_count || 0, (i.title || '').slice(0, 60), i.is_reserved ? 1 : 0, i.status || '', sz.slice(0, 12)]);
        }
        await P.sleep(5000, 9000);
        if (!j.pagination || page >= j.pagination.total_pages) break;
      }
    }
    if (P.state.stop) break;
    echecs = rec.err ? echecs + 1 : 0;
    s.v[v.id] = rec; d.snaps[tag] = s; const ok = P.save(d);
    if (ok !== true) { P.state.log.push(['SAVE', ok]); P.state.stop = true; break; }
    if (echecs >= 5) { P.state.stop = true; P.state.log.push(['STOP', '5 echecs']); break; }
  }
  P.state.running = false;
  const vals = Object.values(s.v);
  return { tag, vendeurs: vals.length, valides: vals.filter(r => !r.err).length, sur: vendeurs.length, stop: P.state.stop };
};

// Avis reçus depuis le 1er relevé : identifiants d'articles vendus
P.avis = async (depuisTs) => {
  const d = P.load(); d.avis = d.avis || {};
  const vendeurs = [...d.panel, { id: 165522295 }];
  P.state.running = true; P.state.stop = false;
  for (const v of vendeurs) {
    if (P.state.stop) break;
    if (d.avis[v.id]) continue;
    const ids = [];
    for (let page = 1; page <= 4; page++) {
      const [st, j] = await P.X('/api/v2/user_feedbacks?user_id=' + v.id + '&page=' + page + '&per_page=20&by=all');
      if (st === 429 || st === 403) { P.state.stop = true; P.state.log.push(['STOP', st]); break; }
      const f = (j && j.user_feedbacks) || [];
      let vieux = false;
      for (const x of f) { if (Date.parse(x.created_at_ts) < depuisTs) { vieux = true; continue; } if (x.item_id && x.feedback_user_id !== v.id) ids.push(x.item_id); }
      await P.sleep(5000, 9000);
      if (vieux || f.length < 20) break;
    }
    if (P.state.stop) break;
    d.avis[v.id] = ids; P.save(d);
  }
  P.state.running = false; return Object.keys(d.avis).length;
};

// Analyse : sorties entre deux relevés, corrigées par les ventes réelles (compteur de ventes du vendeur)
P.analyse = (tagA, tagB) => {
  const d = P.load(); const A = d.snaps[tagA], B = d.snaps[tagB]; const av = d.avis || {};
  const jours = (B.t - A.t) / 864e5; const rows = [];
  const strate = Object.fromEntries([...d.panel.map(s => [s.id, s.strate]), [165522295, 'controle']]);
  const vendeurs = [];
  for (const id of Object.keys(A.v)) {
    const a = A.v[id], b = B.v[id]; if (!b || a.err || b.err) continue;
    const idsB = new Set(b.it.map(i => i[0])); const titresB = new Set(b.it.map(i => i[4].toLowerCase()));
    const ventes = (b.sold != null && a.sold != null) ? b.sold - a.sold : null;
    const vendus = new Set(av[id] || []);
    const sortis = a.it.filter(i => !idsB.has(i[0]));
    const republies = sortis.filter(i => titresB.has(i[4].toLowerCase()));
    vendeurs.push({ id, strate: strate[id], stock: a.it.length, sortis: sortis.length, republies: republies.length, ventes, avisVentes: sortis.filter(i => vendus.has(i[0])).length });
    for (const i of a.it) {
      const sorti = !idsB.has(i[0]); const repub = sorti && titresB.has(i[4].toLowerCase());
      rows.push({ v: id, s: strate[id], id: i[0], br: i[1], p: i[2], f: i[3], sorti, repub, vendu: vendus.has(i[0]) });
    }
  }
  return { jours, vendeurs, rows };
};

// Agrégats : taux d'écoulement estimé = sorties hors republication x (ventes réelles du vendeur / ses sorties)
// Les ventes confirmées par un avis comptent pour 1. Analyse limitée au segment CNCRT :
// annonces dont le titre signale une pièce vintage, ou d'une marque du segment (streetwear, sportswear, niches).
P.CIBLES = ['homecore','com8','royalwear','wrung','bullrot','unkut','fubu','karlkani','phatfarm','crosscolours','walkerwear','ecko','eckounltd','enyce','mecca','avirex','schott','chevignon','redskins','cockpitusa','fleursdebagne','lelaboureur','vetra','adolphelafont','bleudechauffe','bestcompany','najoleari','elcharro','iceberg','moschino','paulshark','cpcompany','stoneisland','neighborhood','wtaps','humanmade','kapital','evisu','momotaro','undercover','bape','abathingape','maharishi','montbell','patta','palace','supreme','zooyork','oxbow','mammut','berghaus','oakley','arcteryx','salomon','patagonia','sergiotacchini','admiral','starter','lotto','diadora','nike','adidas','reebok','fila','kappa','ellesse','lecoqsportif','umbro','puma','champion','lacoste','ralphlauren','polralphlauren','poloralphlauren','tommyhilfiger','tommyjeans','carhartt','carharttwip','thenorthface','stussy','levis','lee','wrangler','diesel','quiksilver','billabong','ripcurl','napapijri','helly hansen','hellyhansen','timberland','dickies','obey','kulte','vintagedressing'];
P.agg = (tagA, tagB, minN = 50, segment = true) => {
  const { jours, vendeurs, rows } = P.analyse(tagA, tagB);
  const N = s => (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const titre = {}; { const d = P.load(); for (const v of Object.values(d.snaps[tagA].v)) for (const i of v.it) titre[i[0]] = i[4]; }
  const VINT = /vintage|\b(19)?[5-9]0'?s\b|ann[ée]es?\s?[5-9]0|\b19[5-9]\d\b|y2k|made in (usa|u\.s\.a|italy|england|uk)|fabriqu[ée]e? en (italie|france)|old ?school|r[ée]tro|archive|deadstock/i;
  const ep = r => VINT.test(titre[r.id] || '') ? 'vintage' : 'recent';
  const cibles = new Set(P.CIBLES);
  const dansSeg = r => !segment || ep(r) === 'vintage' || cibles.has(N(r.br));
  const ratio = {};
  for (const v of vendeurs) { const s = v.sortis - v.republies; ratio[v.id] = (v.ventes == null || s <= 0) ? 0 : Math.min(1, v.ventes / s); }
  const w = r => r.vendu ? 1 : (r.sorti && !r.repub ? ratio[r.v] : 0);
  const med = a => { a = a.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const grp = (keyf) => { const g = {}; for (const r of rows) { if (r.s === 'controle' || !dansSeg(r)) continue; const k = keyf(r); if (k == null) continue; (g[k] = g[k] || []).push(r); }
    return Object.entries(g).filter(([k, a]) => a.length >= minN).map(([k, a]) => ({ k, n: a.length, str: +(a.reduce((s, r) => s + w(r), 0) / a.length * 100).toFixed(1), prix: med(a.map(r => r.p)), fav: med(a.map(r => r.f)) })).sort((x, y) => y.str - x.str); };
  const pb = p => p < 10 ? 'a <10' : p < 15 ? 'b 10-15' : p < 20 ? 'c 15-20' : p < 30 ? 'd 20-30' : p < 50 ? 'e 30-50' : 'f 50+';
  const fb = f => f === 0 ? 'a 0' : f <= 2 ? 'b 1-2' : f <= 5 ? 'c 3-5' : f <= 10 ? 'd 6-10' : 'e 11+';
  const ctl = vendeurs.find(v => v.strate === 'controle');
  const seg = rows.filter(r => r.s !== 'controle' && dansSeg(r));
  return { jours: +jours.toFixed(1), vendeurs: vendeurs.length,
    total: { annoncesSuivies: rows.filter(r => r.s !== 'controle').length, annoncesSegment: seg.length, sortis: vendeurs.reduce((s, v) => s + (v.strate !== 'controle' ? v.sortis : 0), 0), ventes: vendeurs.reduce((s, v) => s + (v.strate !== 'controle' && v.ventes > 0 ? v.ventes : 0), 0), strSegment: +(seg.reduce((s, r) => s + w(r), 0) / Math.max(1, seg.length) * 100).toFixed(1) },
    controleCNCRT: ctl, parStrate: grp(r => r.s), parEpoque: grp(r => ep(r)),
    parMarqueVintage: grp(r => ep(r) === 'vintage' ? (N(r.br) || null) : null), parMarqueRecent: grp(r => ep(r) === 'recent' ? (N(r.br) || null) : null),
    parMarque: grp(r => N(r.br) || null), parPrix: grp(r => pb(r.p)), parFavoris: grp(r => fb(r.f)),
    parPrixEpoque: grp(r => ep(r) + ' ' + pb(r.p)) };
};
})();
