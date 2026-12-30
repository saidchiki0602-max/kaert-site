// Contrôle à l'écran, dans un vrai navigateur. Usage : node controle/ecran.mjs dist
// Bloque : débordement, boutons trop petits, contraste insuffisant (clair et sombre), erreur de script.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
const axe = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const conf = JSON.parse(fs.readFileSync('controle/reglages.json', 'utf8'));
const dir = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || conf.dossier || 'dist');
const connus = fs.existsSync('controle/connus.json') ? JSON.parse(fs.readFileSync('controle/connus.json', 'utf8')) : [];
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', ico: 'image/x-icon', jpg: 'image/jpeg', woff2: 'font/woff2' };
const serveur = http.createServer((q, r) => {
  let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(dir)) { r.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f).slice(1)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise(ok => serveur.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${serveur.address().port}`;
const plan = [...fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8').matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1] || '/');
const errs = new Set(), warns = new Set();
const nav = await chromium.launch({ channel: 'chrome' });
for (const sombre of [false, true]) for (const [l, H] of sombre ? [[390, 844]] : [[360, 740], [390, 844], [768, 1024], [1280, 800]]) {
  const ctx = await nav.newContext({ viewport: { width: l, height: H }, colorScheme: sombre ? 'dark' : 'light', reducedMotion: 'reduce', isMobile: l < 768, hasTouch: l < 768 });
  // seul le site testé est chargé : pas d'envoi vers la mesure d'audience ni le formulaire
  await ctx.route(u => u.origin !== base, r => /fonts\.g(oogleapis|static)\.com/.test(r.request().url()) ? r.continue() : r.abort());
  for (const u of plan) {
    const pg = await ctx.newPage(); const ou = `${u} (${l} px${sombre ? ', sombre' : ''})`;
    pg.on('pageerror', e => errs.add(`${u}: erreur de script → ${e.message.slice(0, 120)}`));
    await pg.goto(base + u, { waitUntil: 'load' });
    const d = await pg.evaluate(() => {
      const L = document.documentElement.clientWidth; let pire = '';
      const depasse = document.documentElement.scrollWidth - L;
      if (depasse > 1) for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > L + 1) { pire = e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : ''); break; } }
      const petits = [...document.querySelectorAll('a[class*=btn], button, [role=button], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, a[href^="tel:"]')].filter(e => !(getComputedStyle(e).display.startsWith('inline') && e.tagName === 'BUTTON' && e.parentElement.matches('p, li, td, span, strong, em, summary, h1, h2, h3') && e.parentElement.textContent.trim().length > e.textContent.trim().length + 3)).filter(e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[aria-hidden=true]')).map(e => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.width && r.left > -500 && r.height < 40).map(([e, r]) => `« ${(e.textContent.trim() || e.getAttribute('aria-label') || e.name || e.tagName).slice(0, 30)} » ${Math.round(r.height)} px`);
      return { depasse, pire, petits };
    });
    if (d.depasse > 1) errs.add(`${ou}: la page déborde de ${d.depasse} px → ${d.pire}`);
    if (l < 768) for (const t of d.petits) errs.add(`${u}: bouton trop petit au doigt (40 px minimum) → ${t}`);
    if (l === 390) {
      await pg.evaluate(axe);
      const res = await pg.evaluate(() => axe.run(document, { runOnly: ['color-contrast', 'label', 'button-name', 'link-name', 'image-alt', 'select-name'] }));
      for (const v of res.violations) for (const n of v.nodes.slice(0, 3)) errs.add(`${u}${sombre ? ' (sombre)' : ''}: ${{ 'color-contrast': 'contraste insuffisant' }[v.id] || 'accessibilité, ' + v.help} → ${n.target.join(' ')}${n.any[0]?.data?.contrastRatio ? ' (' + n.any[0].data.contrastRatio + ' au lieu de ' + n.any[0].data.expectedContrastRatio + ')' : ''}`);
    }
    await pg.close();
  }
  await ctx.close();
}
await nav.close(); serveur.close();
console.log(`\nContrôle à l'écran — ${plan.length} pages, 4 largeurs, clair et sombre\n`);
const bloquants = [...errs].filter(e => !connus.includes(e)), toleres = [...errs].filter(e => connus.includes(e));
if (process.argv.includes('--json')) { fs.writeFileSync(process.env.SORTIE || 'ecran.json', JSON.stringify([...errs])); }
if (bloquants.length) { console.log(`ERREURS BLOQUANTES (${bloquants.length}) :`); bloquants.forEach(e => console.log(' ✗ ' + e)); }
if (toleres.length) { console.log(`DÉFAUTS CONNUS, À CORRIGER (${toleres.length}) :`); toleres.forEach(e => console.log(' ~ ' + e)); }
if (warns.size) { console.log(`À AMÉLIORER (${warns.size}) :`); warns.forEach(e => console.log(' • ' + e)); }
if (!errs.size && !warns.size) console.log('Rien à signaler.');
process.exit(bloquants.length ? 1 : 0);
