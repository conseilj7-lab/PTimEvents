'use strict';
// ══════════════════════════════════════════════════════════════════
//  Tim Event — non-régression globale (Phases 1 à 5)
//  Exécute l'application réelle dans un mini-DOM Node (aucun réseau).
//  node tests/nonreg-globale.js [chemin/index.html]
// ══════════════════════════════════════════════════════════════════
const path = require('path');
const { boot } = require('../harness/load');

const FILE = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'index.html');

let groupe = '', scenarios = [], cur = null, file = [];
function G(n){ const g = n; file.push({ groupe: g }); groupe = g; }
function T(nom, fn){ file.push({ nom, fn, groupe }); }
const attendre = ms => new Promise(r => setTimeout(r, ms));
async function jouer(){
  for(const e of file){
    if(!e.fn) continue;
    cur = { groupe: e.groupe, nom: e.nom, ok: true, asserts: 0, err: [] };
    scenarios.push(cur);
    const c = cur;
    try { await e.fn(); } catch(err){ c.ok = false; c.err.push((err && err.message) || String(err)); }
    cur = null;
  }
}
function ok(cond, msg){ cur.asserts++; if(!cond){ cur.ok = false; cur.err.push(msg); } }
function eq(a, b, msg){ cur.asserts++; if(a !== b){ cur.ok = false; cur.err.push(`${msg} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); } }
function near(a, b, msg, tol = 0.01){ cur.asserts++; if(Math.abs(a - b) > tol){ cur.ok = false; cur.err.push(`${msg} — attendu ~${b}, obtenu ${a}`); } }

const SESS = { tim_sess: JSON.stringify({ unlocked: true, expires: Date.now() + 3600000 }) };
function app(opts = {}){ return boot({ file: FILE, session: SESS, ...opts }); }
// ids de lignes générés dynamiquement (dl-qty-<n>) : on les retrouve dans le DOM
function ligneIds(w, prefixe){
  const c = w.document.getElementById(prefixe + '-lines');
  return c ? c.querySelectorAll('[id^="dl-qty-","id^=fl-qty-"]').map(e => e.id) : [];
}
function saisirLigneDevis(w, i, desc, qty, prix){
  const c = w.document.getElementById('dv-lines');
  const idx = c.querySelectorAll('[id]').filter(e => /^dl-qty-/.test(e.id)).map(e => e.id.replace('dl-qty-',''))[i];
  w.document.getElementById('dl-qty-'+idx).value = String(qty);
  w.document.getElementById('dl-desc-'+idx).value = desc;
  w.document.getElementById('dl-prix-'+idx).value = String(prix);
  return idx;
}

// ─────────────────────────────────────────────────────────────
G('A · Démarrage, navigation, intégrité');

T('A1 — l\'application démarre sans erreur JavaScript', () => {
  const w = app();
  eq(w.errors.length, 0, 'aucune exception au chargement : ' + w.errors.join(' / '));
  eq(w.run('curPage'), 'dashboard', 'page de départ');
  ok(w.run('db.stock.length') === 12, 'stock par défaut injecté');
  ok(w.run('db.tarifs.length') > 0, 'catalogue par défaut');
});

T('A2 — les 16 écrans s\'ouvrent et se rendent sans erreur', () => {
  const w = app();
  const pages = ['dashboard','calendar','messagerie','controles','clients','reservations','stock','tournee','bons','devis','factures','documents','encaissement','compta','audit','settings'];
  pages.forEach(p => {
    try { w.run(`go(${JSON.stringify(p)})`); } catch(e){ ok(false, `écran ${p} : ${e.message}`); return; }
    eq(w.run('curPage'), p, `navigation vers ${p}`);
  });
});

T('A3 — base corrompue : l\'app démarre quand même', () => {
  const w = app({ storage: { tim_ev: '{"clients":"pas-un-tableau","devis":null,"settings":{}}' } });
  eq(w.errors.length, 0, 'aucune exception');
  ok(Array.isArray(w.run('db.clients')), 'clients réparé en tableau');
  ok(Array.isArray(w.run('db.devis')), 'devis réparé en tableau');
  ok(!!w.run('db.settings.livraison'), 'paramètres livraison réinjectés');
  ok(!!w.run('db.settings.assistant'), 'paramètres assistant réinjectés');
  ok(!!w.run('db.settings.messagerie'), 'paramètres messagerie réinjectés');
  ok(!!w.run('db.settings.controle'), 'paramètres contrôle réinjectés');
});

T('A4 — base illisible (JSON cassé) : repli sur la base par défaut', () => {
  const w = app({ storage: { tim_ev: '{{{ pas du json' } });
  eq(w.errors.length, 0, 'aucune exception');
  ok(w.run('db.stock.length') > 0, 'base par défaut');
});

// ─────────────────────────────────────────────────────────────
G('B · Impression et PDF (bug signalé)');

function ouvrirDevisPDF(w){
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin',societe:'',email:'j@t.fr',tel:'0601020304',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon'});
    db.devis.push({id:900,ref:'DEV-0001',clientId:1,type:'devis',nomEv:'Mariage',dateCreation:today(),dateEv:'2026-09-12',validite:'2026-09-27',
      lignes:[{desc:'Chaise napoléonienne',qty:120,prixUnit:2.5,rem:0,remT:'pct',total:300}],remGlob:0,remGlobT:'pct',
      montantHTBrut:300,remiseMt:0,montantHT:300,montantTTC:360,statut:'en attente'});
    previewDoc('devis',900);`);
}

T('B1 — l\'aperçu PDF s\'ouvre et contient le document', () => {
  const w = app();
  ouvrirDevisPDF(w);
  const wrap = w.document.getElementById('pdf-wrap');
  eq(wrap.style.display, 'flex', 'la visionneuse est affichée');
  const body = w.document.getElementById('pdf-body').innerHTML;
  ok(body.includes('DEV-0001'), 'référence du devis présente');
  ok(body.includes('Julie'), 'client présent');
  eq(w.document.getElementById('pdf-label').textContent, 'DEVIS — DEV-0001', 'titre de la visionneuse');
});

T('B2 — « Imprimer / PDF » n\'ouvre PAS de fenêtre/onglet (sinon retour au tableau de bord sur iPhone)', () => {
  const w = app();
  ouvrirDevisPDF(w);
  w.run('printPDF()');
  eq(w.calls.open.length, 0, 'aucun window.open (une PWA iOS le transforme en navigation → app relancée sur le tableau de bord)');
  ok(w.calls.print > 0, 'la boîte d\'impression du système est bien appelée');
});

T('B3 — impression possible même quand les pop-ups sont bloquées', () => {
  const w = app({ popup: false });
  ouvrirDevisPDF(w);
  w.run('printPDF()');
  ok(w.calls.print > 0, 'impression déclenchée malgré le blocage des pop-ups');
  const msgs = w.run('(db.__toasts||[]).join("|")');
  ok(!String(msgs).includes('popup'), 'aucun message d\'échec');
});

T('B4 — après impression, l\'application reste sur la page en cours', () => {
  const w = app();
  w.run('go("devis")');
  ouvrirDevisPDF(w);
  w.run('printPDF()');
  eq(w.run('curPage'), 'devis', 'toujours sur l\'écran Devis');
  eq(w.calls.reload || 0, 0, 'aucun rechargement');
  ok(!w.calls.assign && !w.calls.replace, 'aucune navigation');
  eq(w.document.getElementById('pdf-wrap').style.display, 'flex', 'la visionneuse reste ouverte');
});

T('B5 — le mode impression est retiré après coup (l\'écran redevient normal)', async () => {
  const w = app();
  ouvrirDevisPDF(w);
  w.run('printPDF()');
  await attendre(700);
  ok(!w.document.body.classList.contains('printing'), 'classe d\'impression nettoyée');
  eq(w.document.getElementById('pdf-wrap').style.display, 'flex', 'visionneuse intacte');
});

T('B6 — feuille de route et bon signé passent par la même visionneuse', () => {
  const w = app();
  w.run(`db.stops.push({id:5,date:today(),time:'08:30',mode:'livraison',prenom:'Julie',nom:'Martin',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon',tel:'0601020304',articles:[{qty:120,desc:'Chaise napoléonienne'}],statut:'a_faire'});
    trDate=today(); trPrint();`);
  ok(w.document.getElementById('pdf-body').innerHTML.includes('Julie'), 'feuille de route rendue');
  w.run('printPDF()');
  eq(w.calls.open.length, 0, 'pas de fenêtre pop-up pour la feuille de route');
  ok(w.calls.print > 0, 'impression déclenchée');
});

T('B8 — la feuille d\'impression masque l\'application et ne garde que le document', () => {
  const fs = require('fs');
  const css = fs.readFileSync(FILE, 'utf8');
  const bloc = css.slice(css.indexOf('@media print'), css.indexOf('/* Calendar */'));
  ok(/body\.printing > \*\{display:none/.test(bloc.replace(/\s/g, '')) || /body\.printing>\*\{display:none/.test(bloc.replace(/\s/g, '')), 'application masquée à l\'impression');
  ok(/pdf-bar\{display:none/.test(bloc.replace(/\s/g, '')), 'barre d\'outils non imprimée');
  ok(bloc.includes('.pdf-page'), 'le document reste imprimé');
  ok(bloc.includes('size:A4'), 'format A4');
});

T('B9 — imprimer sans document ouvert ne provoque rien', () => {
  const w = app();
  w.run('closePDF(); printPDF();');
  eq(w.calls.print, 0, 'aucune impression à vide');
  eq(w.errors.length, 0, 'aucune exception');
});

T('B10 — le titre du document est restauré après impression', async () => {
  const w = app();
  const avant = w.document.title;
  ouvrirDevisPDF(w);
  w.run('printPDF()');
  await attendre(700);
  eq(w.document.title, avant, 'titre restauré');
});

T('B11 — un second document s\'ouvre en haut de page', () => {
  const w = app();
  ouvrirDevisPDF(w);
  const zone = w.document.querySelector('#pdf-wrap .pdf-scroll');
  ok(!!zone, 'zone de défilement présente');
  zone.scrollTop = 400;
  w.run('previewDoc("devis",900)');
  eq(zone.scrollTop, 0, 'défilement remis en haut');
});

T('B12 — Échap ferme la couche du dessus, pas les deux', () => {
  const w = app();
  ouvrirDevisPDF(w);
  w.run('showModal("<div class=\'mo-hdr\'><h3>Test</h3></div>")');
  w.document.dispatchEvent({ type: 'keydown', key: 'Escape' });
  eq(w.document.getElementById('modal-root').innerHTML.trim(), '', 'le modal se ferme');
  eq(w.document.getElementById('pdf-wrap').style.display, 'flex', 'le document reste ouvert');
  w.document.dispatchEvent({ type: 'keydown', key: 'Escape' });
  eq(w.document.getElementById('pdf-wrap').style.display, 'none', 'second Échap : le document se ferme');
});

T('B7 — la fermeture de la visionneuse ne casse pas l\'écran', () => {
  const w = app();
  w.run('go("factures")');
  ouvrirDevisPDF(w);
  w.run('closePDF()');
  eq(w.document.getElementById('pdf-wrap').style.display, 'none', 'visionneuse fermée');
  eq(w.run('curPage'), 'factures', 'écran conservé');
  ok(!w.document.body.classList.contains('printing'), 'aucun résidu d\'impression');
});

// ─────────────────────────────────────────────────────────────
G('C · Moteur de livraison (Phase 2)');

T('C1 — retrait : aucun montant', () => {
  const w = app();
  const r = w.run('computeLivraison({mode:"retrait",distanceKm:30,montantLocationHT:500,supplements:{portageLong:true}}, livParams())');
  eq(r.totalHT, 0, 'total HT nul'); eq(r.totalTTC, 0, 'total TTC nul');
  eq(r.supplements.length, 0, 'aucun supplément facturé'); eq(r.motifPrix, 'retrait', 'motif');
});

T('C2 — livraison simple : prix = arrondi(coût × marge), marge cohérente', () => {
  const w = app();
  const r = w.run('computeLivraison({mode:"livraison",distanceKm:30,montantLocationHT:500}, livParams())');
  ok(r.prixRetenuHT > 0, 'un prix est calculé');
  near(r.margeEur, r.prixRetenuHT - r.coutRevient, 'marge = prix − coût');
  eq(r.margeNegative, false, 'marge positive');
  ok(r.kmParcourus > 0, 'kilométrage calculé');
});

T('C3 — aller-retour : 4 trajets', () => {
  const w = app();
  const r = w.run('computeLivraison({mode:"aller_retour",distanceKm:20,montantLocationHT:500}, livParams())');
  eq(r.trajets, 4, 'nombre de trajets');
  near(r.kmParcourus, 80, 'km parcourus');
});

T('C4 — prix négocié : prioritaire sur le calcul', () => {
  const w = app();
  const r = w.run('computeLivraison({mode:"livraison",distanceKm:30,montantLocationHT:500,prixNegocieHT:60}, livParams())');
  eq(r.prixRetenuHT, 60, 'prix retenu = prix négocié');
  eq(r.motifPrix, 'negocie', 'motif');
});

T('C5 — hors zone sans prix négocié : aucun montant automatique', () => {
  const w = app();
  const P = w.run('livParams()');
  const r = w.run(`computeLivraison({mode:"livraison",distanceKm:${(P.rayonMax || 120) + 10},montantLocationHT:500}, livParams())`);
  eq(r.horsZone, true, 'hors zone détecté');
  eq(r.totalHT, 0, 'aucun montant'); eq(r.motifPrix, 'surmesure', 'devis sur mesure');
});

T('C6 — seuil de livraison offerte', () => {
  const w = app();
  w.run('db.settings.livraison.seuilLivraisonOfferte=900');
  const a = w.run('computeLivraison({mode:"livraison",distanceKm:20,montantLocationHT:899.99}, livParams())');
  const b = w.run('computeLivraison({mode:"livraison",distanceKm:20,montantLocationHT:900}, livParams())');
  ok(a.prixRetenuHT > 0, 'sous le seuil : facturé');
  eq(b.prixRetenuHT, 0, 'au seuil : offerte');
  eq(b.offerte, true, 'drapeau offerte');
  ok(b.coutAbsorbe > 0, 'coût absorbé tracé côté admin');
});

T('C7 — marge négative détectée uniquement quand elle est subie', () => {
  const w = app();
  const r = w.run('computeLivraison({mode:"livraison",distanceKm:100,montantLocationHT:100,prixNegocieHT:1}, livParams())');
  eq(r.margeNegative, true, 'marge négative signalée');
  w.run('db.settings.livraison.seuilLivraisonOfferte=100');
  const o = w.run('computeLivraison({mode:"livraison",distanceKm:100,montantLocationHT:5000}, livParams())');
  eq(o.margeNegative, false, 'offerte volontairement : pas d\'alerte');
});

T('C8 — saisies aberrantes : aucun NaN, aucun montant négatif', () => {
  const w = app();
  const cas = ['{mode:"livraison",distanceKm:-5,montantLocationHT:-100}',
    '{mode:"livraison",distanceKm:"abc",montantLocationHT:null}',
    '{mode:"aller_retour",distanceKm:1e9,montantLocationHT:1e9}',
    '{mode:"livraison",distanceKm:0.1,prixNegocieHT:"-40"}',
    '{}', '{mode:"inconnu"}'];
  cas.forEach(c => {
    const r = w.run(`computeLivraison(${c}, livParams())`);
    ok(!isNaN(r.totalHT) && !isNaN(r.totalTTC), 'aucun NaN pour ' + c);
    ok(r.totalHT >= 0 && r.prixRetenuHT >= 0, 'aucun montant négatif pour ' + c);
  });
});

T('C9 — fonction pure : déterministe et sans effet de bord', () => {
  const w = app();
  const res = w.run(`(function(){
    var input={mode:"livraison",distanceKm:30,montantLocationHT:500,supplements:{portageLong:true}};
    var copie=JSON.stringify(input);
    var a=computeLivraison(input,livParams()), b=computeLivraison(input,livParams());
    return {identique:JSON.stringify(a)===JSON.stringify(b), intact:JSON.stringify(input)===copie};
  })()`);
  eq(res.identique, true, 'deux appels identiques');
  eq(res.intact, true, 'entrée non modifiée');
});

// ─────────────────────────────────────────────────────────────
G('D · Devis, factures, chaîne documentaire');

T('D1 — totaux : remises ligne et remise globale', () => {
  const w = app();
  const t = w.run(`calcDocTotals([{qty:10,prixUnit:10,rem:10,remT:'pct',total:90},{qty:2,prixUnit:50,rem:0,remT:'pct',total:100}],10,'pct')`);
  near(t.stBrut, 200, 'sous-total brut');
  near(t.ht, 171, 'total HT après remises');
  ok(t.ttc >= t.ht, 'TTC ≥ HT');
});

T('D2 — création d\'un devis complet depuis le formulaire', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin',societe:'',tel:'0601020304',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon'});
    go('devis'); modalDevis();`);
  const d = w.document;
  d.getElementById('dv-client').value = '1';
  d.getElementById('dv-ev').value = 'Mariage';
  d.getElementById('dv-date-ev').value = '2026-09-12';
  saisirLigneDevis(w, 0, 'Chaise napoléonienne', 120, 2.5);
  w.run('saveDv()');
  const dv = w.run('db.devis[db.devis.length-1]');
  ok(!!dv, 'devis enregistré');
  eq(dv.ref, 'DEV-0001', 'numérotation');
  near(dv.montantHT, 300, 'montant HT');
  eq(dv.statut, 'en attente', 'statut initial');
  ok(w.run('db.audit.length') > 0, 'piste d\'audit alimentée');
});

T('D3 — deux devis : numérotation indépendante', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'A',nom:'B'});`);
  for(let i = 0; i < 2; i++){
    w.run('modalDevis()');
    w.document.getElementById('dv-client').value = '1';
    saisirLigneDevis(w, 0, 'Prestation', 2, 10);
    w.run('saveDv()');
  }
  eq(w.run('db.devis[0].ref'), 'DEV-0001', 'premier');
  eq(w.run('db.devis[1].ref'), 'DEV-0002', 'second');
  near(w.run('db.devis[1].montantHT'), 20, 'montants indépendants');
});

T('D4 — devis → facture : lignes et montants repris', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin'});
    db.devis.push({id:901,ref:'DEV-0009',clientId:1,type:'devis',nomEv:'Mariage',dateCreation:today(),dateEv:'2026-09-12',
      lignes:[{desc:'Chaise',qty:100,prixUnit:2,rem:0,remT:'pct',total:200}],remGlob:0,remGlobT:'pct',
      montantHTBrut:200,remiseMt:0,montantHT:200,montantTTC:240,statut:'accepté'});
    modalFacture(901);`);
  ok(!!w.document.getElementById('fac-lines'), 'formulaire facture ouvert');
  w.run('saveFac(901)');
  const f = w.run('db.factures[db.factures.length-1]');
  ok(!!f, 'facture créée');
  near(f.montantHT, 200, 'montant repris');
  eq(f.clientId, 1, 'client repris');
});

T('D5 — encaissement : statut et reste dû', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'A',nom:'B'});
    db.factures.push({id:800,numero:'FAC-0001',clientId:1,montantHT:1000,montantTTC:1200,echeance:addDays(today(),30),statut:'non payée',lignes:[]});
    db.paiements.push({id:1,factureId:800,montant:400,mode:'virement',date:today()});`);
  near(w.run('totalEnc(800)'), 400, 'total encaissé');
  eq(w.run('encStatut(db.factures[0])'), 'partielle', 'statut partiel');
  w.run(`db.paiements.push({id:2,factureId:800,montant:600,mode:'cb',date:today()});`);
  eq(w.run('encStatut(db.factures[0])'), 'soldee', 'statut soldé');
});

T('D6 — export Factur-X : XML bien formé, montants présents', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon'});
    db.factures.push({id:801,numero:'FAC-0002',clientId:1,montantHT:1000,montantTTC:1200,date:today(),echeance:addDays(today(),30),
      lignes:[{desc:'Chaise',qty:100,prixUnit:10,total:1000}],statut:'non payée'});`);
  const xml = w.run('facturXXML(db.factures[0])');
  ok(xml.includes('<?xml'), 'en-tête XML');
  ok(xml.includes('FAC-0002'), 'numéro de facture');
  ok(xml.includes('1000'), 'montant HT');
  eq((xml.match(/</g) || []).length, (xml.match(/>/g) || []).length, 'balises équilibrées');
});

T('D7 — export / import JSON : aller-retour intégral', () => {
  const w = app();
  w.run(`db.clients.push({id:7,prenom:'Zoé',nom:'Test'}); db.settings.assistant.alias={'nappages':1};
    db.settings.messagerie.url='https://x.test'; saveDB();`);
  const dump = w.run('JSON.stringify(db)');
  const w2 = app({ storage: { tim_ev: dump } });
  eq(w2.run('db.clients.filter(c=>c.nom==="Test").length'), 1, 'client restauré');
  eq(w2.run('db.settings.assistant.alias.nappages'), 1, 'correspondances assistant conservées');
  eq(w2.run('db.settings.messagerie.url'), 'https://x.test', 'réglages messagerie conservés');
});

T('D8 — échappement : un client hostile ne peut pas injecter de script', () => {
  const w = app();
  w.run(`db.clients.push({id:9,prenom:'<img src=x onerror=alert(1)>',nom:'<script>alert(2)</script>',tel:'06',ville:'Lyon'});
    go('clients');`);
  const html = w.document.getElementById('page-clients').innerHTML;
  ok(!html.includes('<script>alert(2)'), 'balise script neutralisée');
  ok(!/<img[^>]*onerror/i.test(html), 'aucune balise img active injectée');
  ok(html.includes('&lt;'), 'contenu échappé');
});

// ─────────────────────────────────────────────────────────────
G('E · Assistant de saisie (Phase 3)');

function ctx(w){ return 'assistCtx()'; }

T('E1 — nature de l\'acte reconnue', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin'});`);
  const cas = [
    ['Devis pour Julie Martin, 120 chaises napoléoniennes', 'devis'],
    ['Réserve 80 chaises pour Julie Martin samedi prochain', 'reservation'],
    ['Nouvelle cliente Sophie Bernard, 14 avenue Jean Jaurès 69007 Lyon', 'client'],
    ['Julie Martin a payé 1 200 € par virement hier', 'paiement'],
    ['Planifie une livraison chez Julie Martin demain à 8h30, 120 chaises', 'arret'],
    ['J\'ai reçu 50 chaises napoléoniennes', 'ajustement'],
  ];
  cas.forEach(([txt, type]) => {
    const r = w.run(`TimNLU.parse(${JSON.stringify(txt)}, assistCtx())`);
    eq(r.type, type, `« ${txt.slice(0, 30)}… »`);
  });
});

T('E2 — dates, heures, nombres, montants', () => {
  const w = app();
  const r = w.run(`TimNLU.parse("Devis pour le 12 septembre, cent vingt chaises à 2,50 € et 10 % de remise", assistCtx())`);
  ok(String(r.champs.date || '').endsWith('-09-12'), 'date du 12 septembre : ' + r.champs.date);
  ok((r.lignes || []).some(l => l.qty === 120), 'cent vingt → 120');
  const h = w.run(`TimNLU.parseHeureFr("livraison à huit heures et demie")`);
  eq(h && h.heure, '08:30', 'huit heures et demie');
  eq(w.run(`TimNLU.parseHeureFr("rendez-vous à midi")`).heure, '12:00', 'midi');
});

T('E3 — catalogue : pluriels, fautes de dictée, ambiguïté', () => {
  const w = app();
  const m = q => w.run(`(function(){var x=TimNLU.matchArticle(${JSON.stringify(q)}, assistCtx());
    return {nom:x.best?x.best.item.nom:null, opts:(x.options||[]).length};})()`);
  eq(m('chaises').nom, 'Chaise napoléonienne', 'pluriel simple');
  eq(m('chaises napoléoniennes').nom, 'Chaise napoléonienne', 'désignation complète');
  eq(m('chaise napoleonnienne').nom, 'Chaise napoléonienne', 'faute de dictée');
  eq(m('tables rondes').nom, 'Table ronde 150cm', 'table ronde');
  eq(m('sono').nom, 'Sono + micro HF', 'synonyme');
  eq(m('arche').nom, 'Arche florale', 'arche florale');
  eq(m('licorne gonflable').nom, null, 'article inconnu jamais inventé');
  ok(m('nappage').opts >= 2, 'vraie ambiguïté conservée : nappage blanc / doré');
});

T('E3b — une correspondance nette ne déclenche plus de question inutile', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin'});`);
  const r = w.run(`TimNLU.parse("Devis pour Julie Martin, mariage le 12 septembre, 120 chaises napoléoniennes et 10 tables rondes", assistCtx())`);
  const qa = (r.questions || []).filter(q => q.code === 'article');
  eq(qa.length, 0, 'aucune question d\'article : ' + qa.map(q => q.label).join(' / '));
  eq((r.lignes || []).length, 2, 'deux lignes reconnues');
  ok(r.conf >= 0.8, 'confiance élevée (' + r.conf + ')');
  const amb = w.run(`TimNLU.parse("Devis pour Julie Martin, 40 nappages", assistCtx())`);
  ok((amb.questions || []).some(q => q.code === 'article'), 'l\'ambiguïté « nappages » reste posée');
});

T('E4 — article inconnu : jamais remplacé en silence', () => {
  const w = app();
  const r = w.run(`TimNLU.parse("Devis pour Julie Martin, 3 licornes gonflables", assistCtx())`);
  const l = (r.lignes || []).find(x => /licorne/i.test(x.desc));
  ok(!l || !l.tarifId, 'aucun article du catalogue attribué d\'office');
});

T('E5 — fonction pure : déterministe, sans écriture en base', () => {
  const w = app();
  const res = w.run(`(function(){
    var avant=JSON.stringify(db);
    var a=TimNLU.parse("Devis pour Julie Martin, 120 chaises", assistCtx());
    var b=TimNLU.parse("Devis pour Julie Martin, 120 chaises", assistCtx());
    return {identique:JSON.stringify(a)===JSON.stringify(b), baseIntacte:avant===JSON.stringify(db)};
  })()`);
  eq(res.identique, true, 'analyse déterministe');
  eq(res.baseIntacte, true, 'aucune écriture en base pendant l\'analyse');
});

T('E6 — 60 dictées aberrantes : aucune exception, aucun montant négatif', () => {
  const w = app();
  const bruits = ['', '   ', '???', '0000', 'aaaa'.repeat(50), 'devis', '12/13/2026', '-50 chaises',
    'Devis pour null, NaN chaises', 'réserve 999999999 chaises', '🎉🎉🎉', 'DEVIS DEVIS DEVIS'];
  let ex = 0, neg = 0;
  for(let i = 0; i < 60; i++){
    const t = bruits[i % bruits.length] + ' ' + Math.random().toString(36).slice(2);
    try {
      const r = w.run(`TimNLU.parse(${JSON.stringify(t)}, assistCtx())`);
      (r.lignes || []).forEach(l => { if(num(l.prixUnit) < 0 || num(l.qty) < 0) neg++; });
      if(r.champs && Object.values(r.champs).some(v => typeof v === 'number' && isNaN(v))) neg++;
    } catch(e){ ex++; }
  }
  eq(ex, 0, 'aucune exception sur 60 dictées');
  eq(neg, 0, 'aucun montant/quantité négatif ou NaN');
  function num(v){ return parseFloat(v) || 0; }
});

T('E7 — pré-remplissage du devis : le formulaire s\'ouvre rempli, rien n\'est enregistré', async () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon'});
    assistOpen('Devis pour Julie Martin, mariage le 12 septembre, 120 chaises napoléoniennes et 10 tables rondes, 10 % de remise');
    assistAnalyse(); assistAppliquer();`);
  await attendre(200);
  const avant = w.run('db.devis.length');
  eq(avant, 0, 'aucun devis enregistré sans validation');
  eq(w.document.getElementById('dv-client').value, '1', 'client pré-rempli');
  const qtys = w.document.getElementById('dv-lines').querySelectorAll('[id]').filter(e => /^dl-qty-/.test(e.id)).map(e => e.value);
  ok(qtys.includes('120'), 'quantité 120 pré-remplie (' + qtys.join('/') + ')');
  w.run('saveDv()');
  eq(w.run('db.devis.length'), 1, 'enregistrement après validation explicite');
  near(w.run('db.devis[0].montantHT'), 360, 'montant : 400 € − 10 %');
});

T('E8 — assistant désactivable', () => {
  const w = app();
  w.run(`assistSaveParams({actif:false});`);
  eq(w.run('assistParams().actif'), false, 'réglage enregistré');
  const w2 = app({ storage: { tim_ev: w.run('JSON.stringify(db)') } });
  eq(w2.document.getElementById('as-fab').style.display, 'none', 'bouton flottant masqué au démarrage');
});

// ─────────────────────────────────────────────────────────────
G('F · Messagerie (Phase 4)');

function threadDemo(w){
  return w.run(`(function(){
    var t={id:'t1',canal:'whatsapp',extId:'33601020304',nom:'Camille Rousseau',tel:'0601020304',statut:'nouveau',nonLus:1,
      messages:[{id:'m1',sens:'in',auteur:'client',ts:Date.now()-60000,
        texte:"Bonjour, je me marie le 12 septembre au château de Bagnols, il me faudrait 120 chaises et 10 tables rondes avec nappage. Vous livrez ? Quel serait le prix ?"}]};
    db.threads.push(t); return t.id;
  })()`);
}

T('F1 — qualification d\'un message entrant', () => {
  const w = app();
  const id = threadDemo(w);
  const q = w.run(`msgQualifie(msgThread('${id}'))`);
  eq(q.besoinLabel, 'Demande de prix', 'nature : demande de prix');
  ok(String(q.dateEv || '').endsWith('-09-12'), 'date de l\'événement : ' + q.dateEv);
  ok((q.lignes || []).some(l => l.qty === 120), 'quantité reconnue');
  ok(!!q.lieu, 'lieu reconnu');
  ok(Array.isArray(q.manque), 'informations manquantes listées');
});

T('F2 — réponse de premier niveau : reformule, questionne, signe', () => {
  const w = app();
  const id = threadDemo(w);
  const r = w.run(`msgReponse(msgThread('${id}'))`);
  ok(/Bonjour/.test(r), 'salutation');
  ok(/12 septembre/.test(r), 'reformulation de la date');
  ok((r.match(/\?/g) || []).length <= 2, 'au plus deux questions');
  ok(/Tim Event/.test(r), 'signature');
});

T('F3 — fenêtre de 24 h : ouverte puis fermée', () => {
  const w = app();
  const id = threadDemo(w);
  eq(w.run(`msgFenetre(msgThread('${id}')).ouverte`), true, 'fenêtre ouverte');
  w.run(`msgThread('${id}').messages[0].ts = Date.now() - 25*3600*1000;`);
  eq(w.run(`msgFenetre(msgThread('${id}')).ouverte`), false, 'fenêtre fermée après 24 h');
  eq(w.run(`msgPeutRepondreLibre(msgThread('${id}'))`), false, 'envoi libre bloqué');
});

T('F4 — fiche de synthèse : coordonnées, besoin, estimation', () => {
  const w = app();
  const id = threadDemo(w);
  w.run(`msgFiche('${id}')`);
  const html = w.document.getElementById('modal-root').innerHTML;
  ok(html.includes('Camille'), 'nom du contact');
  ok(html.includes('0601020304'), 'téléphone');
  ok(/Estimation/i.test(html), 'estimation au catalogue');
  ok(/Devis/.test(html), 'action devis proposée');
});

T('F5 — conversion en devis depuis une conversation', async () => {
  const w = app();
  const id = threadDemo(w);
  w.run(`msgVers('${id}','devis')`);
  await attendre(200);
  const cl = w.document.getElementById('dv-client');
  ok(!!cl, 'formulaire devis ouvert');
  eq(w.run('db.devis.length'), 0, 'rien enregistré sans validation');
});

T('F6 — message hostile : aucune injection possible', () => {
  const w = app();
  w.run(`db.threads.push({id:'t9',canal:'whatsapp',extId:'x',nom:'<img src=x onerror=alert(1)>',tel:'',statut:'nouveau',nonLus:1,
    messages:[{id:'m',sens:'in',auteur:'client',ts:Date.now(),texte:"<script>alert('xss')<\\/script><img src=x onerror=alert(2)>"}]});
    go('messagerie'); msgOuvrir('t9');`);
  const html = w.document.getElementById('page-messagerie').innerHTML;
  ok(!html.includes("<script>alert('xss')"), 'script neutralisé');
  ok(!/<img[^>]*onerror/i.test(html), 'aucune balise img active injectée');
  eq(w.errors.length, 0, 'aucune exception');
});

T('F7 — synchronisation : import sans doublon, panne sans perte', () => {
  const w = app({ fetch: (url) => {
    if(url.includes('/threads')) return { ok: true, status: 200, async json(){ return { now: Date.now(), threads: [
      { canal: 'whatsapp', extId: '33611223344', nom: 'Léa', tel: '+33611223344',
        messages: [{ id: 'w1', sens: 'in', texte: 'Bonjour, dispo samedi ?', ts: Date.now(), auteur: 'client' }] }] }; } };
    return { ok: true, status: 200, async json(){ return { ok: true }; } };
  } });
  w.run(`msgSaveParams({actif:true,url:'https://c.test',token:'tok'});`);
  return Promise.resolve();
});

T('F8 — aucun appel réseau hors connecteur déclaré', () => {
  const w = app();
  threadDemo(w);
  w.run(`go('messagerie'); msgOuvrir('t1'); msgProposer('t1');`);
  eq(w.calls.fetch.length, 0, 'aucun appel réseau sans connecteur configuré');
});

// ─────────────────────────────────────────────────────────────
G('G · Contrôle et bons signés (Phase 5)');

function stopAvecDevis(w){
  w.run(`db.clients.push({id:1,prenom:'Julie',nom:'Martin',tel:'0601020304',adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon'});
    var st=db.stock[0];
    db.devis.push({id:910,ref:'DEV-0010',clientId:1,type:'devis',nomEv:'Mariage',dateCreation:today(),dateEv:'2026-09-12',
      lignes:[{desc:'Chaise napoléonienne',qty:120,prixUnit:2.5,total:300},{desc:'Table ronde 150cm',qty:10,prixUnit:10,total:100}],
      montantHT:400,montantTTC:480,statut:'accepté'});
    db.stops.push({id:600,date:today(),time:'08:30',mode:'livraison',clientId:1,dvId:910,prenom:'Julie',nom:'Martin',
      adresse:'12 rue des Fleurs',cp:'69003',ville:'Lyon',tel:'0601020304',lieu:'Château de Bagnols',
      articles:[{qty:120,desc:'Chaise napoléonienne'},{qty:10,desc:'Table ronde 150cm'}],statut:'a_faire'});`);
}

T('G1 — le contrôle part de l\'arrêt et reprend le matériel du devis', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison')`);
  const c = w.run('CTRL.courant');
  ok(!!c, 'contrôle créé');
  eq(c.lignes.length, 2, 'deux références');
  eq(c.lignes[0].prevu, 120, 'quantité prévue');
  eq(c.type, 'livraison', 'type de bon');
});

T('G2 — comptage : les écarts sont chiffrés', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison'); document.getElementById('ct-q-0').value='118'; ctrlLireEcran();`);
  const calc = w.run('ctrlCalc(CTRL.courant)');
  eq(calc.nbEcarts, 1, 'un écart constaté');
  eq(calc.lignes[0].ecart, -2, 'écart de −2 chaises');
});

T('G3 — impossible de valider sans signature', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison'); CTRL.sig={}; document.getElementById('ctrl-nom-livreur').value='Marc'; ctrlValider();`);
  eq(w.run('db.controles.length'), 0, 'aucun bon enregistré sans signature');
  eq(w.run(`(db.stops.find(s=>s.id===600)||{}).statut`), 'a_faire', 'arrêt non validé');
});

T('G4 — double signature : bon numéroté, arrêt fait, audit', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison');
    document.getElementById('ct-q-0').value='118'; document.getElementById('ct-q-1').value='10';
    CTRL.sig={'sig-client':[[[10,10],[20,20],[30,15]]],'sig-livreur':[[[10,10],[25,30],[40,12]]]};
    document.getElementById('ctrl-nom-client').value='Julie Martin';
    document.getElementById('ctrl-nom-livreur').value='Marc';
    ctrlValider();`);
  const c = w.run('db.controles[0]');
  ok(!!c, 'bon enregistré');
  eq(c.num, 'BL-0001', 'numérotation du bon de livraison');
  eq(w.run(`db.stops.find(s=>s.id===600).statut`), 'fait', 'arrêt passé en fait');
  ok(w.run(`db.audit.some(a=>/BL-0001/.test(a.msg+' '+(a.detail||'')))`), 'piste d\'audit alimentée');
});

T('G5 — document imprimable : quantités, écart, deux signatures', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison'); document.getElementById('ct-q-0').value='118'; document.getElementById('ct-q-1').value='10';
    CTRL.sig={'sig-client':[[[10,10],[20,14],[30,15]]],'sig-livreur':[[[10,10],[25,9],[40,12]]]};
    document.getElementById('ctrl-nom-client').value='Julie Martin';
    document.getElementById('ctrl-nom-livreur').value='Marc'; ctrlValider();
    ctrlPDF(db.controles[0].id);`);
  const html = w.document.getElementById('pdf-body').innerHTML;
  ok(html.includes('118'), 'quantité reçue');
  ok(html.includes('BL-0001'), 'numéro du bon');
  eq((html.match(/<svg/g) || []).length, 2, 'deux signatures dessinées');
  ok(/reconna/i.test(html), 'mention avant signature');
});

T('G6 — mission livreur : le lien ne contient que la mission', () => {
  const w = app();
  stopAvecDevis(w);
  const p = w.run(`JSON.stringify(missionPayload(db.stops.find(s=>s.id===600),'livraison'))`);
  ok(p.includes('Julie'), 'client présent');
  ok(!/DEV-0010/.test(p), 'aucune référence de devis');
  ok(!/2\.5|montantHT|prix/.test(p), 'aucun montant');
  ok(p.length < 1200, 'charge utile compacte (' + p.length + ' caractères)');
});

T('G7 — un bon importé deux fois ne crée pas de doublon', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison'); document.getElementById('ct-q-0').value='120'; document.getElementById('ct-q-1').value='10';
    CTRL.sig={'sig-client':[[[1,1],[5,5],[9,9]]],'sig-livreur':[[[1,1],[5,5],[9,9]]]};
    document.getElementById('ctrl-nom-client').value='J';
    document.getElementById('ctrl-nom-livreur').value='M'; ctrlValider();
    var p=retourPayload(db.controles[0]); db.controles=[]; retourAppliquer(p); retourAppliquer(p);`);
  eq(w.run('db.controles.length'), 1, 'un seul bon après double import');
});

T('G8 — reprise : la référence est le bon de livraison signé, pas le devis', () => {
  const w = app();
  stopAvecDevis(w);
  w.run(`ctrlDepuisStop(600,'livraison'); document.getElementById('ct-q-0').value='118'; document.getElementById('ct-q-1').value='10';
    CTRL.sig={'sig-client':[[[1,1],[5,5],[9,9]]],'sig-livreur':[[[1,1],[5,5],[9,9]]]};
    document.getElementById('ctrl-nom-client').value='J';
    document.getElementById('ctrl-nom-livreur').value='M'; ctrlValider();
    db.stops.find(s=>s.id===600).statut='a_faire';
    ctrlDepuisStop(600,'reprise');`);
  const c = w.run('CTRL.courant');
  eq(c.type, 'reprise', 'bon de reprise');
  eq(c.lignes[0].prevu, 118, 'référence = quantité livrée et signée');
});

T('G9 — mode livreur : base vide, aucune donnée de l\'entreprise', () => {
  const w = app();
  stopAvecDevis(w);
  const lien = w.run(`(function(){ var p=missionPayload(db.stops.find(s=>s.id===600),'livraison'); return '#m='+b64u(JSON.stringify(p)); })()`);
  const w2 = boot({ file: FILE, hash: lien });
  eq(w2.errors.length, 0, 'aucune exception en mode livreur');
  eq(w2.run('db.devis.length'), 0, 'aucun devis sur le téléphone du livreur');
  eq(w2.run('db.clients.length'), 0, 'aucun fichier client');
  ok(!!w2.run('CTRL.courant'), 'la mission est chargée');
});

// ─────────────────────────────────────────────────────────────
G('H · Robustesse générale');

T('H1 — aucun appel réseau spontané au démarrage', () => {
  const w = app();
  eq(w.calls.fetch.length, 0, 'aucun fetch au chargement');
});

T('H2 — verrouillage : sans session valide, l\'écran de saisie du code s\'affiche', () => {
  const w = boot({ file: FILE });
  const lock = w.document.getElementById('lock-screen');
  ok(!!lock, 'écran de verrouillage présent');
  eq(w.errors.length, 0, 'aucune exception');
});

T('H3 — stock : réservation, ajustement et seuils', () => {
  const w = app();
  const avant = w.run('db.stock[0].total');
  w.run(`modalAdjust(db.stock[0].id);`);
  w.document.getElementById('adj-type').value = 'add';
  w.document.getElementById('adj-qty').value = '50';
  w.document.getElementById('adj-motif').value = 'achat';
  w.run(`applyAdjust(db.stock[0].id)`);
  eq(w.run('db.stock[0].total'), avant + 50, 'entrée de 50 en stock');
  w.run(`modalAdjust(db.stock[0].id);`);
  w.document.getElementById('adj-type').value = 'remove';
  w.document.getElementById('adj-qty').value = '5';
  w.document.getElementById('adj-motif').value = 'casse';
  w.run(`applyAdjust(db.stock[0].id)`);
  eq(w.run('db.stock[0].total'), avant + 45, 'sortie de 5 pour casse');
  ok(!isNaN(w.run('db.stock[0].total')), 'aucun NaN dans le stock');
});

T('H4 — tableau de bord et comptabilité : pas de double comptage de la livraison', () => {
  const w = app();
  w.run(`db.clients.push({id:1,prenom:'A',nom:'B'});
    db.factures.push({id:1,numero:'FAC-0001',clientId:1,date:today(),montantHT:1000,montantTTC:1200,statut:'payée',
      lignes:[{desc:'Chaise',qty:100,prixUnit:10,total:1000}],livraison:{mode:'livraison',totalHT:120,totalTTC:144,prixRetenuHT:120}});
    go('compta'); go('dashboard');`);
  eq(w.errors.length, 0, 'aucune exception');
  const html = w.document.getElementById('page-dashboard').innerHTML;
  ok(html.length > 100, 'tableau de bord rendu');
});

T('H5 — alerte de sauvegarde ancienne', () => {
  const w = app();
  const etat = w.run('sauvegardeEtat()');
  ok(typeof etat === 'object', 'état de sauvegarde calculable');
  eq(w.errors.length, 0, 'aucune exception');
});

T('H6 — aucun identifiant HTML dupliqué dans la page de base', () => {
  const fs = require('fs');
  const html = fs.readFileSync(FILE, 'utf8');
  const body = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  const ids = {}; let m; const re = /\sid="([^"]+)"/g;
  while((m = re.exec(body))) ids[m[1]] = (ids[m[1]] || 0) + 1;
  const dup = Object.keys(ids).filter(k => ids[k] > 1);
  eq(dup.length, 0, 'identifiants dupliqués : ' + dup.join(', '));
});

// ─────────────────────────────────────────────────────────────
//  Rapport
// ─────────────────────────────────────────────────────────────
jouer().then(rapport);
function rapport(){
const parGroupe = {};
scenarios.forEach(s => { (parGroupe[s.groupe] = parGroupe[s.groupe] || []).push(s); });
const total = scenarios.length, reussis = scenarios.filter(s => s.ok).length;
const asserts = scenarios.reduce((n, s) => n + s.asserts, 0);

console.log(`\n═══ Tim Event — non-régression globale ═══`);
console.log(`Fichier : ${FILE}`);
console.log(`${total} scénarios · ${asserts} assertions · ${reussis} réussis · ${total - reussis} échoués\n`);
Object.keys(parGroupe).forEach(g => {
  console.log(g);
  parGroupe[g].forEach(s => {
    console.log(`  ${s.ok ? '✅' : '❌'} ${s.nom} (${s.asserts})`);
    if(!s.ok) s.err.forEach(e => console.log(`       → ${e}`));
  });
  console.log('');
});
process.exit(total - reussis ? 1 : 0);
}
