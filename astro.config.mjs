import { defineConfig } from 'astro/config';
// PUBLIC_PREVIEW=1 : build « aperçu » en fichiers plats (kov.html…) pour relecture hors ligne ; sinon dossiers propres (/kov/).
const preview = process.env.PUBLIC_PREVIEW === '1';
export default defineConfig({
  site: 'https://kaertgroupe.com',
  output: 'static',
  build: { inlineStylesheets: 'always', format: preview ? 'file' : 'directory' },
  compressHTML: true,
  // Ancienne adresse du produit renommé Ōvro (15 déc. 2026) : on renvoie les visiteurs et Google vers la nouvelle.
  redirects: preview ? {} : { '/moepilote': '/ovro/' },
});
