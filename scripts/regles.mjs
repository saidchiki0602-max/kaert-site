// Règles de contrôle ajoutées le 30 décembre 2026 : ce qu'une machine peut vérifier dans les 70 critères Webenvue.
// Appelé par audit.mjs sur le site construit. Renvoie { errs (bloquant), warns (alerte) }.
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

export function regles(dir, pages, seo, conf) {
  const errs = [], warns = [];
  const lire = (f) => fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '';
  const cle = (u) => u.replace(conf.site, '').replace(/[?#].*$/, '').replace(/^\//, '').replace(/index\.html$/, '').replace(/\.html$/, '').replace(/\/$/, '') || 'index';
  const adresse = (p) => conf.site + '/' + (p === 'index' ? '' : p + '/');
  const noms = new Set(pages.map(p => p.page));
  const locaux = (u) => u && (/^(\/(?!\/)|[^:/?#]+(\/|\.|$))/.test(u) || u.startsWith(conf.site)) && !/^(mailto|tel|data|javascript):/.test(u);
  const recus = new Map([...noms].map(n => [n, new Set()]));
  const vus = { titre: new Map(), description: new Map(), requete: new Map() };
  const unique = (type, v, p, dit) => { if (!v) return; const k = v.toLowerCase().trim(); if (vus[type].has(k)) errs.push(`${p}: ${dit} identique à celle de « ${vus[type].get(k)} »`); else vus[type].set(k, p); };
  const morceaux = new Map();

  for (const x of pages) {
    const p = x.page, h = x.html, n404 = p === '404';
    const corps = h.replace(/<nav\b[\s\S]*?<\/nav>|<footer\b[\s\S]*?<\/footer>/g, '');
    const tout = texte(h), txt = texte(corps);

    // --- balises et adresses
    unique('titre', x.title, p, 'balise titre'); unique('description', x.desc, p, 'description');
    if (seo[p]?.requete) unique('requete', seo[p].requete, p, 'recherche visée');
    if (!x.legal && x.desc && x.desc.length < 110) warns.push(`${p}: description courte (${x.desc.length} caractères, viser 110 à 155)`);
    if (!/^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(p)) errs.push(`${p}: adresse à nettoyer (minuscules, chiffres et tirets seulement)`);
    const niveaux = [...h.matchAll(/<h([1-6])\b/g)].map(m => +m[1]);
    const saut = niveaux.findIndex((n, i) => i > 0 && n > niveaux[i - 1] + 1);
    if (saut > 0) errs.push(`${p}: saut de niveau de titre (h${niveaux[saut - 1]} puis h${niveaux[saut]})`);
    const can = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
    if (can && !n404 && can !== adresse(p)) errs.push(`${p}: canonical vers ${can} au lieu de ${adresse(p)}`);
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
      if (locaux(u) && cle(u) !== p && recus.has(cle(u))) recus.get(cle(u)).add(p);
    }
    if (!x.legal && !n404) {
      const sortants = new Set([...corps.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m => m[1]).filter(locaux).map(cle).filter(k => k !== p && noms.has(k)));
      if (sortants.size < 2) warns.push(`${p}: ${sortants.size} lien vers une autre page du site dans le contenu (viser 2 ou plus)`);
    }

    // --- images et poids
    for (const m of h.matchAll(/<img\b([^>]*)>/g)) {
      const src = attr(m[1], 'src') || ''; if (!locaux(src)) continue;
      const nom = path.basename(src), f = path.join(dir, cle(src) === 'index' ? src : src.replace(conf.site, '').replace(/[?#].*$/, ''));
      if (/^(img|dsc|image|photo|capture|screenshot|sans-titre|untitled|whatsapp)?[-_ ]?\d*\.\w+$/i.test(nom)) errs.push(`${p}: nom d'image sans signification → ${nom}`);
      if (!fs.existsSync(f)) errs.push(`${p}: image introuvable → ${src}`);
      else { const ko = Math.round(fs.statSync(f).size / 1024); if (ko > 500) errs.push(`${p}: image trop lourde, ${ko} Ko → ${nom} (500 max)`); else if (ko > 200) warns.push(`${p}: image à alléger, ${ko} Ko → ${nom}`); }
      if (/\.(png|jpe?g)$/i.test(nom)) warns.push(`${p}: image à passer en WebP → ${nom}`);
      if (!attr(m[1], 'width') || !attr(m[1], 'height')) warns.push(`${p}: dimensions absentes, la page peut sauter au chargement → ${nom}`);
    }
    const js = [...h.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(m => m[1]);
    const poids = js.filter(locaux).reduce((s, u) => { const f = path.join(dir, u.replace(conf.site, '')); return s + (fs.existsSync(f) ? fs.statSync(f).size : 0); }, 0) / 1024;
    if (poids > 300) errs.push(`${p}: ${Math.round(poids)} Ko de scripts (300 max)`);

    // --- partage et icône
    if (!/<link rel="icon"/.test(h)) errs.push(`${p}: favicon absent`);
    for (const b of ['og:title', 'og:description', 'og:image']) if (!new RegExp(`property="${b}"`).test(h)) errs.push(`${p}: aperçu de partage incomplet, ${b} absent`);
    const og = (h.match(/property="og:image" content="([^"]+)"/) || [])[1];
    if (og && locaux(og) && !fs.existsSync(path.join(dir, og.replace(conf.site, '')))) errs.push(`${p}: image de partage introuvable → ${og}`);

    // --- données structurées
    const lds = plat([...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { return plat(JSON.parse(m[1])); } catch { return []; } }));
    const est = (o, t) => [].concat(o['@type'] || []).includes(t);
    const entreprise = lds.find(o => o.name && (o.address || o.logo) && ![].concat(o['@type']).some(t => ['Article', 'Product', 'SoftwareApplication', 'Service', 'WebSite'].includes(t)));
    if (!entreprise) errs.push(`${p}: fiche entreprise absente des données structurées`);
    else {
      if (!entreprise.address) errs.push(`${p}: adresse absente des données structurées`);
      if (conf.commerceLocal && est(entreprise, 'Organization')) errs.push(`${p}: commerce local déclaré « Organization » : utiliser LocalBusiness ou le type du métier`);
      if (conf.telephone && chiffres(entreprise.telephone || '') !== chiffres(conf.telephone)) errs.push(`${p}: téléphone absent ou différent dans les données structurées`);
      const a = entreprise.address || {}, c = conf.adresse || {};
      if (c.rue && a.streetAddress && (a.streetAddress !== c.rue || a.postalCode !== c.codePostal || a.addressLocality !== c.ville)) errs.push(`${p}: adresse des données structurées différente de la fiche du site`);
    }
    const faq = lds.find(o => est(o, 'FAQPage')), questions = (h.match(/<details\b/g) || []).length;
    if (questions >= 2 && !faq) errs.push(`${p}: ${questions} questions affichées mais FAQ non balisée`);
    if (faq) for (const q of [].concat(faq.mainEntity || [])) {
      if (!q.name || !q.acceptedAnswer?.text) errs.push(`${p}: question de FAQ balisée sans réponse`);
      else if (!tout.toLowerCase().includes(texte(q.name).toLowerCase())) errs.push(`${p}: question balisée mais pas affichée → « ${q.name.slice(0, 60)} »`);
    }
    if (seo[p]?.type === 'service' && !lds.some(o => est(o, 'Service'))) errs.push(`${p}: page de service sans balisage Service`);
    const art = lds.find(o => est(o, 'Article') || est(o, 'BlogPosting'));
    if (p.startsWith('guides/') && !art) errs.push(`${p}: guide sans balisage Article`);
    if (art) {
      if (!art.author?.name && !art.author?.[0]?.name) errs.push(`${p}: auteur ou éditeur du guide non déclaré`);
      if (!art.datePublished || !art.dateModified) errs.push(`${p}: dates de publication et de mise à jour non déclarées`);
      if (!/\b\d{1,2}(er)?\s+(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\w*\.?\s+20\d\d/i.test(txt)) errs.push(`${p}: date non visible sur le guide`);
    }

    // --- action et conformité
    if (!(conf.pagesSansAction || []).includes(p)) {
      const la = (conf.liensAction || []).some(u => h.includes(`href="${u}`)) || /<form\b/.test(corps) || [...h.matchAll(/href="([^"]+)"/g)].some(m => (conf.liensAction || []).some(u => u.startsWith('/') && locaux(m[1]) && cle(m[1]) === cle(u)));
      if (!la) errs.push(`${p}: aucun bouton d'action (${(conf.liensAction || []).join(', ')})`);
    }
    if (conf.telephone) {
      const tels = [...h.matchAll(/href="tel:([^"]+)"/g)].map(m => chiffres(m[1]));
      if (!tels.length) errs.push(`${p}: numéro non cliquable (lien tel: absent)`);
      if (tels.some(t => t !== chiffres(conf.telephone))) errs.push(`${p}: numéro de téléphone différent de celui de la fiche`);
    }
    for (const l of ['mentions-legales', 'confidentialite']) if (noms.has(l) && p !== l && ![...h.matchAll(/href="([^"]+)"/g)].some(m => cle(m[1]) === l)) errs.push(`${p}: pas de lien vers /${l}/`);
    if (TRACEURS.test(h) && !CONSENTEMENT.test(h)) errs.push(`${p}: outil de suivi sans bandeau de consentement`);
    if (conf.mesure && process.env.PUBLIC_SUPABASE_ANON && !new RegExp(conf.mesure).test(h)) errs.push(`${p}: mesure d'audience absente`);
    if (/<form\b[^>]*action="mailto:/.test(h)) errs.push(`${p}: formulaire qui ouvre la messagerie du visiteur`);
    if (process.env.PUBLIC_SUPABASE_ANON && /<form\b[^>]*data-endpoint(?:=""|[\s>])/.test(h)) errs.push(`${p}: formulaire non branché, la demande ne serait pas enregistrée`);
  }

  // --- tout le site
  for (const [t, s] of morceaux) if (s.size > 1) warns.push(`même paragraphe sur ${s.size} pages (${[...s].join(', ')}) → « ${t.slice(0, 60)}… »`);
  for (const [p, s] of recus) if (!s.size && !['index', '404'].includes(p)) errs.push(`${p}: page orpheline, aucun lien n'y mène`);
  for (const l of ['404', 'mentions-legales', 'confidentialite']) if (!noms.has(l)) errs.push(`page /${l}/ absente`);
  const p404 = pages.find(p => p.page === '404'); if (p404 && !/href="(\/|index\.html|\.\/)"/.test(p404.html)) errs.push('404: pas de lien vers l\'accueil');
  const ml = pages.find(p => p.page === 'mentions-legales');
  if (ml) { const t = texte(ml.html); for (const [n, r] of [['SIREN ou SIRET', /\b\d{3}[ .]?\d{3}[ .]?\d{3}\b/], ['hébergeur', /héberg/i], ['directeur de la publication', /direct(eur|rice) de (la )?publication/i]]) if (!r.test(t)) errs.push(`mentions-legales: ${n} absent`); }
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
  if (!lire('llms.txt')) errs.push('llms.txt absent');
  return { errs, warns };
}
