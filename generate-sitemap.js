#!/usr/bin/env node

const fs = require('fs');

/** Writes src/sitemap.xml and routes.txt from the apps and the categories that the API publishes at build time */

const SITE = 'https://hajapps.org';
const API = process.env.API_URL || 'https://api.hajapps.org/api';
const LANGUAGES = ['ar', 'en', 'ur'];
const PAGES = ['', 'apps', 'mushaf', 'hajj-umrah', 'choose', 'about-us', 'contact-us', 'privacy'];

async function read(path) {
  const response = await fetch(`${API}/${path}/`);
  if (!response.ok) throw new Error(`/${path}/ answered ${response.status}`);
  return response.json();
}

async function readPaths() {
  try {
    const [apps, categories] = await Promise.all([read('apps'), read('categories')]);
    return [...PAGES, ...categories.map(({ slug }) => slug), ...apps.results.map(({ slug }) => `app/${slug}`)];
  } catch (error) {
    // The site itself is worth more than its sitemap
    console.warn(`⚠️ No apps in the sitemap: ${error.message}`);
    return PAGES;
  }
}

/** Slugs hold letters, digits and dashes alone, so nothing here needs escaping */
function sitemapOf(paths) {
  const address = (lang, path) => [SITE, lang, path].filter(Boolean).join('/');
  const link = (code, href) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${href}"/>`;
  const entries = paths.flatMap((path) => {
    const links = [...LANGUAGES.map((lang) => link(lang, address(lang, path))), link('x-default', address('ar', path))];
    return LANGUAGES.map((lang) => `  <url>\n    <loc>${address(lang, path)}</loc>\n${links.join('\n')}\n  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;
}

readPaths().then((paths) => {
  fs.writeFileSync('src/sitemap.xml', sitemapOf(paths));
  fs.writeFileSync('routes.txt', LANGUAGES.flatMap((lang) => paths.map((path) => `/${lang}${path && `/${path}`}\n`)).join(''));
  console.log(`✅ Sitemap: ${paths.length * LANGUAGES.length} addresses`);
});
