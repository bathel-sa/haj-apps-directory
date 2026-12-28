#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

/**
 * Sitemap Generator for Qasid (قاصد) - Hajj Apps Directory
 * Generates sitemap.xml with hreflang alternates, from the apps that the API publishes
 */

// Configuration
const CONFIG = {
  baseUrl: 'https://hajapps.org',
  languages: ['ar', 'en'],
  defaultLanguage: 'ar', // Arabic is the primary language
  outputPath: 'src/sitemap.xml',
  routesOutputPath: 'routes.txt',
  apiUrl: process.env.API_URL || 'https://api.hajapps.org/api'
};

// Static pages configuration
const STATIC_PAGES = [
  { path: 'apps', priority: 0.9, changefreq: 'weekly' },
  { path: 'mushaf', priority: 0.9, changefreq: 'monthly' },
  { path: 'hajj-umrah', priority: 0.9, changefreq: 'monthly' },
  { path: 'choose', priority: 0.7, changefreq: 'monthly' },
  { path: 'about-us', priority: 0.6, changefreq: 'yearly' },
  { path: 'contact-us', priority: 0.6, changefreq: 'yearly' },
  { path: 'privacy', priority: 0.5, changefreq: 'yearly' }
];

/**
 * The published apps and the categories, as they are when the site is built
 */
async function fetchData() {
  const read = async (path) => {
    const response = await fetch(`${CONFIG.apiUrl}/${path}/`);
    if (!response.ok) throw new Error(`/${path}/ answered ${response.status}`);
    return response.json();
  };
  try {
    const [apps, categories] = await Promise.all([read('apps'), read('categories')]);
    return { apps: apps.results.map((app) => app.slug), categories: categories.map((category) => category.slug) };
  } catch (error) {
    // The site itself is worth more than its sitemap
    console.warn(`⚠️ No apps in the sitemap: ${error.message}`);
    return { apps: [], categories: [] };
  }
}

/**
 * Escape XML special characters in attribute values
 */
function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Get current date in ISO format for lastmod
 */
function getCurrentDate() {
  return new Date().toISOString().split('T')[0];
}

/**
 * Generate XML for a single URL entry with hreflang alternates
 */
function generateUrlEntry(loc, lastmod, changefreq, priority, alternateLinks = null) {
  let entry = `  <url>\n`;
  entry += `    <loc>${escapeXml(loc)}</loc>\n`;
  entry += `    <lastmod>${lastmod}</lastmod>\n`;
  entry += `    <changefreq>${changefreq}</changefreq>\n`;
  entry += `    <priority>${priority}</priority>\n`;

  if (alternateLinks) {
    alternateLinks.forEach(link => {
      entry += `    <xhtml:link rel="alternate" hreflang="${link.hreflang}" href="${escapeXml(link.href)}"/>\n`;
    });
  }

  entry += `  </url>\n`;
  return entry;
}

/**
 * Generate hreflang links for bilingual pages.
 * x-default points to the Arabic version (primary language).
 */
function generateHreflangLinks(basePath) {
  return [
    { hreflang: 'ar', href: `${CONFIG.baseUrl}/ar${basePath}` },
    { hreflang: 'en', href: `${CONFIG.baseUrl}/en${basePath}` },
    { hreflang: 'x-default', href: `${CONFIG.baseUrl}/ar${basePath}` }
  ];
}

/**
 * Generate complete sitemap XML
 */
function generateSitemap(data) {
  const currentDate = getCurrentDate();
  let sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  sitemap += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n\n`;

  let routesTxt = '';

  console.log('🔨 Generating sitemap sections...');

  // 1. Homepage URLs (Priority 1.0)
  sitemap += `  <!-- Homepage URLs - Priority 1.0 -->\n`;
  CONFIG.languages.forEach(lang => {
    const hreflangLinks = generateHreflangLinks('');
    sitemap += generateUrlEntry(
      `${CONFIG.baseUrl}/${lang}`,
      currentDate,
      'weekly',
      '1.0',
      hreflangLinks
    );
    routesTxt += `/${lang}\n`;
  });
  sitemap += '\n';

  // 2. Category Pages (Priority 0.9)
  sitemap += `  <!-- Category Pages - Priority 0.9 -->\n`;
  data.categories.forEach(category => {
    CONFIG.languages.forEach(lang => {
      const hreflangLinks = generateHreflangLinks(`/${category}`);
      sitemap += generateUrlEntry(
        `${CONFIG.baseUrl}/${lang}/${category}`,
        currentDate,
        'weekly',
        '0.9',
        hreflangLinks
      );
      routesTxt += `/${lang}/${category}\n`;
    });
  });
  sitemap += '\n';

  // 3. Individual App Pages (Priority 0.8)
  sitemap += `  <!-- Individual App Pages - Priority 0.8 -->\n`;
  data.apps.forEach(slug => {
    CONFIG.languages.forEach(lang => {
      const hreflangLinks = generateHreflangLinks(`/app/${slug}`);
      sitemap += generateUrlEntry(
        `${CONFIG.baseUrl}/${lang}/app/${slug}`,
        currentDate,
        'monthly',
        '0.8',
        hreflangLinks
      );
      routesTxt += `/${lang}/app/${slug}\n`;
    });
  });
  sitemap += '\n';

  // 4. Static Pages (Priority 0.6)
  sitemap += `  <!-- Static Pages - Priority 0.6 -->\n`;
  STATIC_PAGES.forEach(page => {
    CONFIG.languages.forEach(lang => {
      const hreflangLinks = generateHreflangLinks(`/${page.path}`);
      sitemap += generateUrlEntry(
        `${CONFIG.baseUrl}/${lang}/${page.path}`,
        currentDate,
        page.changefreq,
        page.priority.toString(),
        hreflangLinks
      );
      routesTxt += `/${lang}/${page.path}\n`;
    });
  });

  sitemap += `</urlset>\n`;

  return { sitemapXml: sitemap, routesTxt };
}

/**
 * Calculate total URLs and provide statistics
 */
function calculateStats(data) {
  const langs = CONFIG.languages.length;
  const stats = {
    homepage: langs,
    categories: data.categories.length * langs,
    apps: data.apps.length * langs,
    staticPages: STATIC_PAGES.length * langs,
  };

  stats.total = stats.homepage + stats.categories + stats.apps + stats.staticPages;

  return stats;
}

/**
 * Main execution function
 */
async function main() {
  console.log('🚀 Starting sitemap generation...\n');

  try {
    const data = await fetchData();

    // Calculate statistics
    const stats = calculateStats(data);
    console.log(`\n📈 URL Statistics:`);
    console.log(`   Homepage: ${stats.homepage} URLs`);
    console.log(`   Categories: ${stats.categories} URLs`);
    console.log(`   Apps: ${stats.apps} URLs`);
    console.log(`   Static Pages: ${stats.staticPages} URLs`);
    console.log(`   📊 Total: ${stats.total} URLs`);

    // Generate sitemap and routes
    const { sitemapXml, routesTxt } = generateSitemap(data);

    // Write to files
    fs.writeFileSync(CONFIG.outputPath, sitemapXml, 'utf8');
    fs.writeFileSync(CONFIG.routesOutputPath, routesTxt, 'utf8');

    // Validate XML (basic check)
    if (sitemapXml.includes('<?xml') && sitemapXml.includes('</urlset>')) {
      console.log(`\n✅ Sitemap generated successfully!`);
      console.log(`📁 Sitemap: ${CONFIG.outputPath}`);
      console.log(`📁 Routes:  ${CONFIG.routesOutputPath}`);
      console.log(`📊 Size: ${Math.round(sitemapXml.length / 1024)} KB`);
      console.log(`🔗 URLs: ${stats.total}`);
    } else {
      throw new Error('Generated XML appears to be invalid');
    }

  } catch (error) {
    console.error('\n❌ Sitemap generation failed:', error.message);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = { main, generateSitemap };
