// Contrôle des fichiers du site construit. Usage : node controle/fichiers.mjs dist
// Même fichier sur tous les sites : ne pas le modifier pour un seul site. Ce qui change d'un site à l'autre est dans controle/reglages.json.
// Critères Kaërt / Webenvue n° 1 à 82, version du 30 décembre 2026. Code 1 si erreur bloquante.
import fs from 'node:fs';
import path from 'node:path';

const IA = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'Bingbot'];
const VAGUES = /^(cliquez ici|cliquer ici|ici|lire la suite|en savoir plus|voir plus|plus d'infos?|lien|suite)\s*[→›>.…]*$/i;
const PROVISOIRE = /lorem ipsum|dolor sit amet|\bTODO\b|\bFIXME\b|\[(?:à compléter|nom|ville|téléphone|adresse|note|nombre|photo)[^\]]*\]|texte provisoire|à adapter si|votre texte ici|\bundefined\b|\bNaN\b|\[object Object\]/i;
const TRACEURS = /googletagmanager\.com|google-analytics\.com|connect\.facebook\.net|clarity\.ms|static\.hotjar\.com|analytics\.tiktok\.com|snap\.licdn\.com/;
const CONSENTEMENT = /tarteaucitron|axeptio|cookiebot|didomi|consent|bandeau-cookies/i;
const dec = (s) => s.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;|\u00a0/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const texte = (h) => dec(h.replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (t, n) => { const m = t.match(new RegExp(`\\b${n}=(?:"([^"]*)"|'([^']*)')`)); return m ? dec(m[1] ?? m[2]) : null; };
const plat = (o) => Array.isArray(o) ? o.flatMap(plat) : o && o['@graph'] ? plat(o['@graph']) : o ? [o] : [];
const chiffres = (s) => s.replace(/\D/g, '').replace(/^33/, '0');

const conf = JSON.parse(fs.readFileSync('controle/reglages.json', 'utf8'));
const dir = process.argv.slice(2).find(a => !a.startsWith('--')) || conf.dossier || 'dist';
const seo = conf.recherches ? JSON.parse(fs.readFileSync(conf.recherches, 'utf8')) : {};
const connus = fs.existsSync('controle/connus.json') ? JSON.parse(fs.readFileSync('controle/connus.json', 'utf8')) : [];
const errs = [], warns = [], pages = [];

// --- mots : une recherche est présente si tous ses mots porteurs le sont, au singulier ou au pluriel
const norm = (s) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const VIDES = new Set('de du des la le les un une en pour et ses soi meme a au aux d l sur dans par ou mon ma mes son sa votre vos ce cet cette qui que est avant'.split(' '));
const rac = (w) => { if (w.length <= 4) return w; w = w.replace(/(aux|eaux)$/, 'al').replace(/[sx]$/, ''); return w.length > 5 ? w.replace(/(ent|ez|er|e)$/, '') : w; };
const porteurs = (q) => norm(q).split(' ').filter(w => w && !VIDES.has(w)).map(rac);
const position = (texte, q) => { const T = norm(texte).split(' ').map(rac); const P = porteurs(q).map(t => T.findIndex(h => h === t || (t.length >= 5 && h.startsWith(t)))); return !P.length || P.includes(-1) ? -1 : Math.min(...P); };
const contient = (texte, q) => position(texte, q) >= 0;

// --- lecture des pages (hors redirections, pages interdites aux moteurs et fichiers de validation)
const exclus = new Set(['audit', 'node_modules', '.git', 'controle', 'scripts', ...(conf.dossiersExclus || [])]);
const parcours = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (exclus.has(e.name) ? [] : parcours(path.join(d, e.name), b + e.name + '/')) : e.name.endsWith('.html') && !/^google[0-9a-f]+\.html$/.test(e.name) ? [b + e.name] : []);
for (const f of parcours(dir).sort()) {
  const html = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/http-equiv="refresh"/.test(html)) continue;
  const page = f.replace(/\/?index\.html$/, '').replace(/\.html$/, '') || 'index';
  if (!(conf.pagesLegales || ['404', 'mentions-legales', 'confidentialite']).includes(page) && /<meta name="robots" content="[^"]*noindex/.test(html)) continue;
  pages.push({ page, html, title: dec((html.match(/<title>([^<]*)<\/title>/) || [])[1] || ''), desc: dec((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || ''),
    requete: seo[page]?.requete || (conf.recherches ? '' : dec((html.match(/<meta name="keywords" content="([^"]*)"/) || [])[1] || '').split(',')[0].trim()),
    legal: (conf.pagesLegales || ['404', 'mentions-legales', 'confidentialite']).includes(page) });
}
{
  const lire = (f) => fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '';
  const cle = (u) => u.replace(conf.site, '').replace(/[?#].*$/, '').replace(/^\//, '').replace(/index\.html$/, '').replace(/\.html$/, '').replace(/\/$/, '') || 'index';
  const noms = new Set(pages.map(p => p.page));
  const locaux = (u) => u && (/^(\/(?!\/)|[^:/?#]+(\/|\.|$))/.test(u) || u.startsWith(conf.site)) && !/^(mailto|tel|data|javascript):/.test(u);
  const resoudre = (u, p) => { const base = new URL(conf.site + '/' + (p === 'index' ? '' : p + (conf.adressesSansBarre ? '' : '/'))); return new URL(u, base).pathname; };
  const existe = (u) => { const t = u.replace(/^\//, '').replace(/\/$/, ''); return [t, t + '.html', t + '/index.html'].some(c => c && fs.existsSync(path.join(dir, decodeURIComponent(c)))) || !t; };
  const recus = new Map([...noms].map(n => [n, new Set()]));
  const vus = { titre: new Map(), description: new Map(), requete: new Map() };
  const unique = (type, v, p, dit) => { if (!v) return; const k = v.toLowerCase().trim(); if (vus[type].has(k)) errs.push(`${p}: ${dit} identique à celle de « ${vus[type].get(k)} »`); else vus[type].set(k, p); };
  const morceaux = new Map();

  const questions = (h) => (h.match(/<details\b/g) || []).length;
  for (const x of pages) {
    const p = x.page, h = x.html.replace(/<script\b(?![^>]*(?:ld\+json|\bsrc=))[\s\S]*?<\/script>/g, ''), n404 = p === '404';
    const corps = h.replace(/<nav\b[\s\S]*?<\/nav>|<footer\b[\s\S]*?<\/footer>/g, '');
    const tout = texte(h), txt = texte(corps);

    // --- balises et adresses
    unique('titre', x.title, p, 'balise titre'); unique('description', x.desc, p, 'description');
    if (!x.legal && x.requete) unique('requete', x.requete, p, 'recherche visée');
    if (!x.title) errs.push(`${p}: titre Google absent`); else if (x.title.length > 65) errs.push(`${p}: titre Google de ${x.title.length} caractères (60 au plus)`); else if (x.title.length > 60) warns.push(`${p}: titre Google de ${x.title.length} caractères (60 au plus)`);
    if (!x.desc) errs.push(`${p}: description absente`); else if (x.desc.length > 155) errs.push(`${p}: description de ${x.desc.length} caractères (155 au plus)`);
    const h1s = [...h.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map(m => texte(m[1])); if (h1s.length !== 1) errs.push(`${p}: ${h1s.length} H1 (il en faut un)`);
    const sansAlt = [...h.matchAll(/<img\b[^>]*>/g)].filter(m => !/\balt=/.test(m[0])).length; if (sansAlt) errs.push(`${p}: ${sansAlt} image(s) sans texte alternatif`);
    // recherche visée : note sur 5, H1 clair, titre qui commence par le mot-clé et finit par la marque (critères 20, 21, 71 et règle du titre)
    const q = x.requete, marque = conf.marque || conf.nom;
    if (!x.legal && !(conf.pagesSansRecherche || []).includes(p)) {
      if (!q) errs.push(`${p}: aucune recherche visée définie`);
      else {
        const subs = [...h.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/g)].map(m => texte(m[1])); const faqT = [...h.matchAll(/<details\b[\s\S]*?<\/details>/g)].map(m => texte(m[0])).join(' ');
        const mots = norm(txt).split(' ').map(rac); const nb = Math.min(...porteurs(q).map(t => mots.filter(w => w === t || (t.length >= 5 && w.startsWith(t))).length));
        const note = [contient(x.title, q), contient(h1s[0] || '', q), contient(x.desc, q), subs.some(t => contient(t, q)) || contient(faqT, q), nb >= 2].filter(Boolean).length;
        if (note < 3) errs.push(`${p}: recherche « ${q} » trop peu présente (${note}/5)`); else if (note < 5) warns.push(`${p}: recherche « ${q} » : ${note}/5`);
        if (!contient(h1s[0] || '', q)) errs.push(`${p}: le H1 ne porte pas la recherche « ${q} »`);
        const pos = position(x.title, q); if (pos > 2) warns.push(`${p}: la recherche n'est pas au début du titre Google`);
        if (norm(x.title).startsWith(norm(marque)) && !norm(q).startsWith(norm(marque))) warns.push(`${p}: la marque ouvre le titre Google, la mettre à la fin`);
        if (h1s[0] && norm(h1s[0]) === norm(x.title)) warns.push(`${p}: titre Google et H1 identiques mot pour mot`);
      }
    }
    if (p === 'index') {
      if (questions(h) < 5) warns.push(`index: ${questions(h)} question(s) sur l'accueil (viser les 5 raisons d'hésiter)`);
      if ((conf.reassurance || []).length) for (const [nom, motif] of conf.reassurance) if (!new RegExp(motif, 'i').test(tout + h)) errs.push(`index: réassurance incomplète, il manque : ${nom}`);
      const b = [...corps.matchAll(/href="([^"]+)"/g)].filter(m => (conf.liensAction || []).some(u => m[1] === u || m[1].startsWith(u))).length + (corps.match(/<form\b/g) || []).length; if (b < 3) warns.push(`index: bouton principal présent ${b} fois (viser haut, milieu et bas)`);
    }
    if (!x.legal && x.desc && x.desc.length < 110) warns.push(`${p}: description courte (${x.desc.length} caractères, viser 110 à 155)`);
    if (!/^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(p)) errs.push(`${p}: adresse à nettoyer (minuscules, chiffres et tirets seulement)`);
    const niveaux = [...corps.matchAll(/<h([1-6])\b/g)].map(m => +m[1]);
    const saut = niveaux.findIndex((n, i) => i > 0 && n > niveaux[i - 1] + 1);
    if (saut > 0) errs.push(`${p}: saut de niveau de titre (h${niveaux[saut - 1]} puis h${niveaux[saut]})`);
    const can = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
    if (!can && !n404) errs.push(`${p}: canonical absent`); else if (can && !n404 && (cle(can) !== p || !can.startsWith(conf.site))) errs.push(`${p}: canonical vers une autre adresse → ${can}`);
    if (!/<html[^>]+lang="[a-z]{2}/.test(h)) errs.push(`${p}: langue de la page non déclarée`);
    if (!/<meta name="viewport"/.test(h)) errs.push(`${p}: balise viewport absente (affichage mobile)`);
    if (!/<meta name="color-scheme"/.test(h)) errs.push(`${p}: balise color-scheme absente (mode sombre forcé)`);

    // --- textes
    const prov = texte(h.replace(/<(blockquote|pre)\b[\s\S]*?<\/\1>/g, ' ')).match(PROVISOIRE); // les modèles de lettre en citation gardent leurs [NOM]
    if (prov) errs.push(`${p}: texte provisoire oublié → « ${prov[0]} »`);
    for (const a of conf.anciennesMarques || []) if (new RegExp(`(^|[^\\p{L}])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(tout + ' ' + x.title + ' ' + x.desc)) errs.push(`${p}: ancienne marque encore présente → « ${a} »`);
    if (!x.legal && !n404) {
      const phrases = [...corps.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].flatMap(m => texte(m[1]).split(/(?<=[.!?])\s+/)).filter(s => s.split(' ').length > 3);
      const longues = phrases.filter(s => s.split(' ').length > 35);
      if (phrases.length > 5 && longues.length / phrases.length > 0.2) warns.push(`${p}: ${longues.length} phrases de plus de 35 mots sur ${phrases.length}, à couper`);
      for (const m of corps.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) { const t = texte(m[1]).toLowerCase(); if (t.split(' ').length >= 25) morceaux.set(t, (morceaux.get(t) || new Set()).add(p)); }
    }

    // --- liens
    for (const m of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
      const u = attr(m[1], 'href') || '', t = texte(m[2]);
      if (VAGUES.test(t) && !attr(m[1], 'aria-label')) errs.push(`${p}: lien au texte vague → « ${t} »`);
      if (!t && !attr(m[1], 'aria-label') && !/alt="[^"]+"|<title>/.test(m[2])) errs.push(`${p}: lien sans texte lisible → ${u}`);
      if (/^(#?|javascript:.*)$/.test(u.trim())) errs.push(`${p}: lien qui ne mène nulle part → « ${t} »`);
      if (locaux(u) && !u.startsWith('#')) { const k = cle(resoudre(u, p)); if (recus.has(k)) { if (k !== p) recus.get(k).add(p); } else if (!existe(resoudre(u, p))) errs.push(`${p}: lien cassé → ${u}`); }
    }
    if (!x.legal && !n404) {
      const sortants = new Set([...corps.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m => m[1]).filter(u => locaux(u) && !u.startsWith('#')).map(u => cle(resoudre(u, p))).filter(k => k !== p && noms.has(k)));
      if (sortants.size < 2) warns.push(`${p}: ${sortants.size} lien vers une autre page du site dans le contenu (viser 2 ou plus)`);
    }

    // --- images et poids
    for (const m of h.matchAll(/<img\b([^>]*)>/g)) {
      const src = attr(m[1], 'src') || ''; if (!locaux(src)) continue;
      const nom = path.basename(src), f = path.join(dir, decodeURIComponent(resoudre(src, p)));
      if (/^(img|dsc|image|photo|capture|screenshot|sans-titre|untitled|whatsapp)?[-_ ]?\d*\.\w+$/i.test(nom)) errs.push(`${p}: nom d'image sans signification → ${nom}`);
      if (!fs.existsSync(f)) errs.push(`${p}: image introuvable → ${src}`);
      else { const ko = Math.round(fs.statSync(f).size / 1024); if (ko > 500) errs.push(`${p}: image trop lourde, ${ko} Ko → ${nom} (500 max)`); else if (ko > 200) warns.push(`${p}: image à alléger, ${ko} Ko → ${nom}`); }
      if (/\.(png|jpe?g)$/i.test(nom)) warns.push(`${p}: image à passer en WebP → ${nom}`);
      if (!attr(m[1], 'width') || !attr(m[1], 'height')) warns.push(`${p}: dimensions absentes, la page peut sauter au chargement → ${nom}`);
    }
    const js = [...h.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(m => m[1]);
    const poids = js.filter(locaux).reduce((s, u) => { const f = path.join(dir, resoudre(u, p)); return s + (fs.existsSync(f) ? fs.statSync(f).size : 0); }, 0) / 1024;
    if (poids > 300) errs.push(`${p}: ${Math.round(poids)} Ko de scripts (300 max)`);

    // --- partage et icône
    if (!/<link rel="icon"/.test(h)) errs.push(`${p}: favicon absent`);
    for (const b of ['og:title', 'og:description', 'og:image']) if (!new RegExp(`property="${b}"`).test(h)) errs.push(`${p}: aperçu de partage incomplet, ${b} absent`);
    const og = (h.match(/property="og:image" content="([^"]+)"/) || [])[1];
    if (og && locaux(og) && !fs.existsSync(path.join(dir, og.replace(conf.site, '')))) errs.push(`${p}: image de partage introuvable → ${og}`);

    // --- données structurées
    const lds = plat([...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { return plat(JSON.parse(m[1])); } catch { return []; } }));
    const est = (o, t) => [].concat(o['@type'] || []).includes(t);
    const entreprise = lds.find(o => o.name && (o.address || o.logo || est(o, 'Organization')) && ![].concat(o['@type']).some(t => ['Article', 'Product', 'SoftwareApplication', 'Service', 'WebSite'].includes(t)));
    if (!entreprise) errs.push(`${p}: fiche entreprise absente des données structurées`);
    else {
      if (conf.commerceLocal && !entreprise.address) errs.push(`${p}: adresse absente des données structurées`);
      if (conf.commerceLocal && est(entreprise, 'Organization')) errs.push(`${p}: commerce local déclaré « Organization » : utiliser LocalBusiness ou le type du métier`);
      if (conf.telephone && chiffres(entreprise.telephone || '') !== chiffres(conf.telephone)) errs.push(`${p}: téléphone absent ou différent dans les données structurées`);
      const a = entreprise.address || {}, c = conf.adresse || {};
      if (c.rue && a.streetAddress && (a.streetAddress !== c.rue || a.postalCode !== c.codePostal || a.addressLocality !== c.ville)) errs.push(`${p}: adresse des données structurées différente de la fiche du site`);
    }
    const faq = lds.find(o => est(o, 'FAQPage')), nbq = questions(h);
    if (nbq >= 2 && !faq) errs.push(`${p}: ${nbq} questions affichées mais FAQ non balisée`);
    if (faq) for (const q of [].concat(faq.mainEntity || [])) {
      if (!q.name || !q.acceptedAnswer?.text) errs.push(`${p}: question de FAQ balisée sans réponse`);
      else if (!tout.toLowerCase().includes(texte(q.name).toLowerCase())) errs.push(`${p}: question balisée mais pas affichée → « ${q.name.slice(0, 60)} »`);
    }
    if (seo[p]?.type === 'service' && !lds.some(o => est(o, 'Service'))) errs.push(`${p}: page de service sans balisage Service`);
    const art = lds.find(o => est(o, 'Article') || est(o, 'BlogPosting'));
    if (p.startsWith('guides/') && !art) errs.push(`${p}: guide sans balisage Article`);
    if (art) {
      const aut = [].concat(art.author || [])[0], ref = aut?.['@id'] && lds.find(o => o['@id'] === aut['@id']); if (!aut?.name && !ref?.name) errs.push(`${p}: auteur ou éditeur du guide non déclaré`);
      if (!art.datePublished || !art.dateModified) errs.push(`${p}: dates de publication et de mise à jour non déclarées`);
      if (!/\b\d{1,2}(er)?\s+(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\w*\.?\s+20\d\d/i.test(txt)) errs.push(`${p}: date non visible sur le guide`);
    }

    // --- action et conformité
    if (!(conf.pagesSansAction || []).includes(p)) {
      const la = (conf.liensAction || []).some(u => h.includes(`href="${u}`)) || /<form\b/.test(corps) || [...h.matchAll(/href="([^"]+)"/g)].some(m => (conf.liensAction || []).some(u => u.startsWith('/') && locaux(m[1]) && cle(resoudre(m[1], p)) === cle(u)));
      if (!la) errs.push(`${p}: aucun bouton d'action (${(conf.liensAction || []).join(', ')})`);
    }
    if (conf.telephone) {
      const tels = [...h.matchAll(/href="tel:([^"]+)"/g)].map(m => chiffres(m[1]));
      if (!tels.length) errs.push(`${p}: numéro non cliquable (lien tel: absent)`);
      if (tels.some(t => t !== chiffres(conf.telephone))) errs.push(`${p}: numéro de téléphone différent de celui de la fiche`);
    }
    for (const l of ['mentions-legales', 'confidentialite']) if (noms.has(l) && p !== l && !n404 && ![...h.matchAll(/href="([^"]+)"/g)].some(m => locaux(m[1]) && cle(resoudre(m[1], p)) === l)) errs.push(`${p}: pas de lien vers /${l}/`);
    if (TRACEURS.test(x.html) && !CONSENTEMENT.test(x.html)) errs.push(`${p}: outil de suivi sans bandeau de consentement`);
    if (conf.mesure && process.env.PUBLIC_SUPABASE_ANON && !new RegExp(conf.mesure).test(x.html)) errs.push(`${p}: mesure d'audience absente`);
    if (/<form\b[^>]*action="mailto:/.test(h)) errs.push(`${p}: formulaire qui ouvre la messagerie du visiteur`);
    if (process.env.PUBLIC_SUPABASE_ANON && /<form\b[^>]*data-endpoint(?:=""|[\s>])/.test(h)) errs.push(`${p}: formulaire non branché, la demande ne serait pas enregistrée`);
  }

  // --- tout le site
  for (const [t, s] of morceaux) if (s.size > 1) warns.push(`même paragraphe sur ${s.size} pages (${[...s].join(', ')}) → « ${t.slice(0, 60)}… »`);
  for (const [p, s] of recus) if (!s.size && !['index', '404'].includes(p)) errs.push(`${p}: page orpheline, aucun lien n'y mène`);
  for (const l of ['404', 'mentions-legales', 'confidentialite']) if (!noms.has(l)) errs.push(`page /${l}/ absente`);
  const p404 = pages.find(p => p.page === '404'); if (p404 && !/href="(\/|\/index\.html|index\.html|\.\/|https?:\/\/[^"\/]+\/?)"/.test(p404.html)) errs.push('404: pas de lien vers l\'accueil');
  const ml = pages.find(p => p.page === 'mentions-legales');
  if (ml) { const t = texte(ml.html); for (const [n, r] of [['SIREN ou SIRET', /\b\d{3}[ .]?\d{3}[ .]?\d{3}\b/], ['hébergeur', /héberg/i], ['directeur de la publication', /(direct(eur|rice)|responsable) de (la )?publication/i]]) if (!r.test(t)) errs.push(`mentions-legales: ${n} absent`); }
  if (conf.commerceLocal) { const c = pages.find(p => p.page === conf.pageContact); if (!c) errs.push(`page contact « ${conf.pageContact} » absente`); else { const t = texte(c.html); if (!t.includes(conf.adresse.rue) || !t.includes(conf.adresse.codePostal)) errs.push(`${conf.pageContact}: adresse absente de la page contact`); if (!/<iframe[^>]+(google\.[a-z]+\/maps|openstreetmap)|href="https:\/\/(www\.)?(google\.[a-z]+\/maps|maps\.)|maps\.app\.goo\.gl/.test(c.html)) errs.push(`${conf.pageContact}: carte ou itinéraire absent`); } }

  const robots = lire('robots.txt');
  if (!robots) errs.push('robots.txt absent');
  else {
    const blocs = {}; let noms_ = [], regle = false;
    for (const l of robots.split('\n').map(l => l.replace(/#.*/, '').trim())) { const m = l.match(/^(user-agent|allow|disallow)\s*:\s*(.*)$/i); if (!m) continue; if (/user-agent/i.test(m[1])) { if (regle) { noms_ = []; regle = false; } noms_.push(m[2].toLowerCase()); (blocs[m[2].toLowerCase()] ??= []); } else { regle = true; for (const n of noms_) blocs[n].push([m[1].toLowerCase(), m[2]]); } }
    const ferme = (r = []) => r.some(([a, v]) => a === 'disallow' && v === '/') && !r.some(([a, v]) => a === 'allow' && v === '/');
    if (ferme(blocs['*'])) errs.push('robots.txt: tout le site est fermé aux moteurs');
    for (const b of IA) { const r = blocs[b.toLowerCase()]; if (ferme(r)) errs.push(`robots.txt: ${b} est bloqué`); else if (!r) errs.push(`robots.txt: ${b} n'est pas autorisé nommément`); }
    if (!robots.includes(`Sitemap: ${conf.site}/sitemap.xml`)) errs.push('robots.txt: adresse du sitemap absente');
  }
  const plan = lire('sitemap.xml');
  if (!plan) errs.push('sitemap.xml absent');
  for (const m of plan.matchAll(/<loc>([^<]+)<\/loc>/g)) if (!noms.has(cle(m[1]))) errs.push(`sitemap: ${m[1]} n'existe pas ou n'est pas indexable`);
  const lu = new Set([...plan.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => cle(m[1]))), llms = lire('llms.txt');
  if (!llms) errs.push('llms.txt absent');
  for (const x of pages) if (x.page !== '404') { if (plan && !x.legal && !lu.has(x.page)) errs.push(`${x.page}: absente du sitemap`); if (llms && !x.legal && x.page !== 'index' && !llms.includes('/' + x.page)) warns.push(`${x.page}: absente de llms.txt`); }
  // IndexNow : la clé publiée doit contenir son propre nom (critère 80)
  if (!fs.readdirSync(dir).some(f => /^[0-9a-f]{32}\.txt$/.test(f) && lire(f).trim() === f.slice(0, 32))) errs.push('IndexNow : clé absente, Bing ne sera pas prévenu');
}

// --- compte rendu. Un défaut listé dans connus.json ne bloque pas : il est à corriger, et doit sortir de la liste une fois corrigé.
const bloquants = errs.filter(e => !connus.includes(e)), toleres = errs.filter(e => connus.includes(e)), regles = connus.filter(c => !errs.includes(c));
if (process.argv.includes('--json')) console.log(JSON.stringify({ errs, warns }));
else {
  console.log(`\nContrôle des fichiers — ${conf.site}, ${pages.length} pages\n`);
  if (bloquants.length) { console.log(`ERREURS BLOQUANTES (${bloquants.length}) :`); bloquants.forEach(e => console.log(' ✗ ' + e)); }
  if (toleres.length) { console.log(`DÉFAUTS CONNUS, À CORRIGER (${toleres.length}) :`); toleres.forEach(e => console.log(' ~ ' + e)); }
  if (warns.length) { console.log(`À AMÉLIORER (${warns.length}) :`); warns.forEach(w => console.log(' • ' + w)); }
  if (regles.length) { console.log(`CORRIGÉS, à retirer de controle/connus.json (${regles.length}) :`); regles.forEach(e => console.log(' ✓ ' + e)); }
  if (!errs.length && !warns.length) console.log('Rien à signaler.');
}
process.exit(bloquants.length ? 1 : 0);
