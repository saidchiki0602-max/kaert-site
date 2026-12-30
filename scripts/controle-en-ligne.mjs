// Contrôle du site une fois publié. Usage : node scripts/controle-en-ligne.mjs [https://site.fr]
// Vérifie ce qui n'existe qu'en ligne : https, domaine unique, redirections, robots des IA, liens externes, mails, vitesse.
import fs from 'node:fs'; import { chromium } from 'playwright-core';
const conf = JSON.parse(fs.readFileSync('src/data/controle.json', 'utf8'));
const site = (process.argv[2] || conf.site).replace(/\/$/, ''); const hote = new URL(site).hostname;
const errs = [], warns = [], infos = [];
const NAVIG = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const va = async (u, o = {}) => { try { return await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...o, headers: { 'User-Agent': NAVIG, ...o.headers } }); } catch (e) { return { status: 0, headers: new Headers(), text: async () => '', e: e.cause?.code || e.name }; } };
const suivre = async (u) => { let r, n = 0; do { r = await va(u); const l = r.headers.get('location'); if (r.status >= 300 && r.status < 400 && l) { u = new URL(l, u).href; n++; } else break; } while (n < 6); return { u, n, status: r.status }; };

const accueil = await va(site + '/'); if (accueil.status !== 200) errs.push(`accueil : réponse ${accueil.status || accueil.e}`);
// https et domaine unique
const http = await suivre(site.replace('https:', 'http:') + '/'); if (http.u !== site + '/' || !http.n) errs.push(`http ne renvoie pas vers ${site}/ (arrive sur ${http.u})`);
const autre = hote.startsWith('www.') ? hote.slice(4) : 'www.' + hote;
const a = await suivre(`https://${autre}/`); if (a.u !== site + '/') errs.push(`https://${autre} ne renvoie pas vers ${hote} (arrive sur ${a.u}, réponse ${a.status})`);
// sitemap, page 404, anciennes adresses
const plan = [...(await (await va(site + '/sitemap.xml')).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
if (!plan.length) errs.push('sitemap absent ou vide en ligne');
const html = {};
for (const u of plan) { const r = await va(u); html[u] = await r.text(); if (r.status !== 200) errs.push(`${u} : réponse ${r.status || r.e}`); if (/<meta name="robots" content="[^"]*noindex/.test(html[u]) || /noindex/.test(r.headers.get('x-robots-tag') || '')) errs.push(`${u} : interdite aux moteurs alors qu'elle est dans le sitemap`); }
const perdu = await va(site + '/page-qui-n-existe-pas-' + 'controle/'); if (perdu.status !== 404) errs.push(`page inexistante : réponse ${perdu.status} au lieu de 404`);
for (const [de, vers] of Object.entries(conf.redirections || {})) {
  const r = await va(site + de); const t = r.status === 200 ? await r.text() : '';
  const cible = r.headers.get('location') || (t.match(/http-equiv="refresh"[^>]*url=([^"]+)"/i) || [])[1] || '';
  if (!cible || new URL(cible, site).pathname !== vers) errs.push(`ancienne adresse ${de} : ne mène pas à ${vers} (réponse ${r.status || r.e})`);
  else if (r.status === 200) infos.push(`${de} redirige par la page et non par une vraie 301 (limite de GitHub Pages)`);
}
// robots des IA : même réponse que pour un visiteur
for (const b of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'PerplexityBot', 'Bingbot', 'Googlebot']) { const r = await va(site + '/', { headers: { 'User-Agent': `Mozilla/5.0 (compatible; ${b}/1.0)` } }); const t = await r.text(); if (r.status !== 200 || !/<h1/.test(t)) errs.push(`${b} n'accède pas au site (réponse ${r.status || r.e})`); }
// formulaire et mesure branchés
const tout = Object.values(html).join('\n');
if (/<form\b[^>]*data-endpoint(?:=""|[\s>])/.test(tout)) errs.push('formulaire non branché en ligne');
if (conf.mesure && !new RegExp(conf.mesure).test(html[site + '/'] || '')) errs.push("mesure d'audience absente en ligne");
// liens externes
const ext = new Map(); for (const [p, h] of Object.entries(html)) for (const m of h.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"/g)) { const u = m[1].replace(/&amp;/g, '&'); if (new URL(u).hostname !== hote) ext.set(u, p); }
const liste = [...ext]; const incertains = [];
await Promise.all(Array.from({ length: 6 }, async () => { while (liste.length) { const [u, p] = liste.pop(); let r = await va(u, { redirect: 'follow' }); if (r.status === 0) r = await va(u, { redirect: 'follow' }); if (r.status === 404 || r.status === 410) errs.push(`lien externe mort (${r.status}) → ${u} sur ${p}`); else if (r.status === 0 || r.status >= 400) incertains.push(`${u} (${r.status || r.e})`); } }));
if (incertains.length) warns.push(`${incertains.length} lien(s) externe(s) à ouvrir à la main, le site refuse les robots : ${incertains.join(', ')}`);
// mails
if (conf.domaineEmail) {
  const txt = async (n) => { const r = await va(`https://dns.google/resolve?name=${n}&type=TXT`); if (r.status !== 200) return null; return ((JSON.parse(await r.text())).Answer || []).map(x => x.data.replace(/"/g, '')); };
  const spf = await txt(conf.domaineEmail), dmarc = await txt('_dmarc.' + conf.domaineEmail);
  if (!spf) warns.push('mails : réglages du domaine illisibles, à vérifier à la main');
  else { const n = spf.filter(x => /^v=spf1/.test(x)).length; if (n !== 1) (n ? errs : warns).push(`mails : ${n} enregistrement SPF sur ${conf.domaineEmail} (il en faut un)`); if (!dmarc?.some(x => /^v=DMARC1/.test(x))) warns.push(`mails : pas de DMARC sur ${conf.domaineEmail}`); }
}
// vitesse : téléphone moyen en 4G, médiane de 3 passages (seuils Google : LCP 2,5 s, CLS 0,1)
try {
  const nav = await chromium.launch({ channel: 'chrome' }); const L = [], C = [], T = [];
  for (let i = 0; i < 3; i++) {
    const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 128, uploadThroughput: 750 * 128 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await pg.addInitScript(() => { window.__l = 0; window.__c = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__l = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__c += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    const rep = await pg.goto(site + '/', { waitUntil: 'load', timeout: 60000 }); if (rep.status() !== 200) throw new Error('réponse ' + rep.status()); await pg.waitForTimeout(1500);
    const r = await pg.evaluate(() => [window.__l, window.__c, performance.getEntriesByType('navigation')[0].loadEventEnd]); L.push(r[0]); C.push(r[1]); T.push(r[2]); await ctx.close();
  }
  await nav.close(); const med = (t) => t.sort((x, y) => x - y)[1]; const l = med(L) / 1000, c = med(C), t = med(T) / 1000;
  infos.push(`accueil sur téléphone en 4G : contenu principal ${l.toFixed(1)} s, chargement ${t.toFixed(1)} s, décalage ${c.toFixed(2)}`);
  if (l > 4) errs.push(`vitesse : contenu principal en ${l.toFixed(1)} s (4 max)`); else if (l > 2.5) warns.push(`vitesse : contenu principal en ${l.toFixed(1)} s (viser 2,5)`);
  if (t > 3) warns.push(`vitesse : chargement complet en ${t.toFixed(1)} s (viser 3)`);
  if (c > 0.25) errs.push(`la page saute au chargement (${c.toFixed(2)})`); else if (c > 0.1) warns.push(`la page bouge au chargement (${c.toFixed(2)}, viser 0,1)`);
} catch (e) { warns.push('vitesse non mesurée : ' + e.message.split('\n')[0]); }
console.log(`\nContrôle en ligne — ${site}, ${plan.length} pages, ${ext.size} liens externes\n`);
if (errs.length) { console.log('ERREURS :'); errs.forEach(e => console.log(' ✗ ' + e)); }
if (warns.length) { console.log('À AMÉLIORER :'); warns.forEach(e => console.log(' • ' + e)); }
infos.forEach(e => console.log(' i ' + e));
process.exit(errs.length ? 1 : 0);
