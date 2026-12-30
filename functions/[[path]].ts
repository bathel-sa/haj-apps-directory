/**
 * Cloudflare Pages Function for every page.
 *
 * The app draws its pages in the browser, so the file it starts from is the same for all of them and has no text.
 * This puts the title, the description, the addresses and the main text of the page into it: for search engines, for
 * chats that show a card, and for the reader until the app starts. Everybody gets the same.
 */
import ar from '../src/assets/i18n/ar.json';
import en from '../src/assets/i18n/en.json';
import ur from '../src/assets/i18n/ur.json';
import { piecesOf } from '../src/app/services/rich-text';
import { fitTitle, summary } from '../src/app/services/summary';

interface CFContext {
  request: Request;
  next: () => Promise<Response>;
  waitUntil: (work: Promise<unknown>) => void;
}

const API = 'https://api.hajapps.org/api';
const SITE = 'https://hajapps.org';
const TEXTS = { ar, en, ur };
/** The pages that need nothing from the API */
const PLAIN_PAGES = ['mushaf', 'hajj-umrah', 'choose', 'about-us', 'contact-us', 'privacy'];
const LISTS = ['apps/', 'categories/'];

type Lang = keyof typeof TEXTS;

interface Page {
  title: string;
  description: string;
  /** Without the language, as it stands in the canonical address */
  path: string;
  body?: string;
  /** In place of the title without the name of the site */
  heading?: string;
  icon?: string;
  /** The large picture of an article */
  cover?: string;
  /** What the page is, in the words of schema.org */
  data?: object;
  /** The one language of the page, when it has no others */
  only?: Lang;
  /** What the app asks the API for as it starts */
  requests?: string[];
  isMissing?: boolean;
  isHidden?: boolean;
}

const isLang = (text: string): text is Lang => Object.hasOwn(TEXTS, text);

const escapeHtml = (text: unknown): string =>
  String(text ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The parts of an article as plain HTML */
const articleBody = (parts: any[], appLink: (slug: string, why: string) => string): string => {
  const rich = (line: string) =>
    piecesOf(line)
      .map(({ text, isBold, link }) => {
        const words = isBold ? `<b>${escapeHtml(text)}</b>` : escapeHtml(text);
        return link ? `<a href="${escapeHtml(link.startsWith('/') ? `/ar${link}` : link)}">${words}</a>` : words;
      })
      .join('');
  const list = (tag: string, rows: string[]) => `<${tag}>${rows.map((row) => `<li>${row}</li>`).join('')}</${tag}>`;
  const draw: Record<string, (rows: string[][]) => string> = {
    apps: (rows) => list('ul', rows.map(([slug, why]) => appLink(slug, why)).filter(Boolean)),
    calls: (rows) => list('ul', rows.map(([number, when]) => `<a href="tel:${escapeHtml(number)}">${escapeHtml(number)}</a> ${escapeHtml(when)}`)),
    faq: (rows) => rows.map(([question, answer]) => `<h3>${escapeHtml(question)}</h3><p>${rich(answer)}</p>`).join(''),
    sources: (rows) => list('ul', rows.map(([name, href]) => `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`)),
    steps: (rows) => list('ol', rows.map(([line]) => rich(line))),
    bullets: (rows) => list('ul', rows.map(([line]) => rich(line))),
    checklist: (rows) => list('ul', rows.map(([line]) => rich(line))),
  };
  return parts
    .map(({ type, title, rows, image }) =>
      type === 'image'
        ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(title)}" loading="lazy">`
        : (title && `<h2>${escapeHtml(title)}</h2>`) + (draw[type]?.(rows) ?? rows.map(([line]: string[]) => `<p>${rich(line)}</p>`).join('')),
    )
    .join('');
};

/**
 * Null when the API has no such thing, and when it does not answer.
 * An answer is kept for a day. One older than five minutes is still used, and renewed after the page has gone out, so
 * that readers do not wait for the API.
 */
const read = async (waitUntil: CFContext['waitUntil'], path: string): Promise<any> => {
  const cache: Cache = (caches as any).default;
  const key = `${SITE}/_kept/${path}`;
  const renew = async () => {
    try {
      const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(2500) });
      // An article that is withdrawn leaves here too
      if (response.status === 404) waitUntil(cache.delete(key));
      if (!response.ok) return null;
      const text = await response.text();
      const headers = { 'Cache-Control': 'max-age=86400', 'X-Kept-At': String(Date.now()) };
      waitUntil(cache.put(key, new Response(text, { headers })));
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  const kept = await cache.match(key);
  if (!kept) return renew();
  if (Date.now() - Number(kept.headers.get('X-Kept-At')) > 300_000) waitUntil(renew());
  return kept.json();
};

const pageOf = async ({ pathname, search }: URL, waitUntil: CFContext['waitUntil']): Promise<Page & { lang: Lang; nav: string; hasArticles: boolean }> => {
  const [first = 'ar', page = '', name = ''] = pathname.split('/').filter(Boolean);
  const lang = isLang(first) ? first : 'ar';
  const texts = TEXTS[lang];
  const seo: Record<string, { title: string; description: string }> = texts.seo;
  const slug = name.replace(/_(\d+|[0-9a-f-]{36})$/i, ''); // the app also links to itself as slug_id

  // The articles are in Arabic alone
  const isArticles = lang === 'ar' && page === 'articles';
  const [appList, categories, detail, articleList] = await Promise.all([
    read(waitUntil, 'apps/'),
    read(waitUntil, 'categories/'),
    page === 'app' && slug
      ? read(waitUntil, `apps/${encodeURIComponent(slug)}`)
      : page === 'developer'
        ? read(waitUntil, `developers/${encodeURIComponent(name)}`)
        : isArticles && name && read(waitUntil, `articles/${encodeURIComponent(name)}`),
    read(waitUntil, 'articles/'),
  ]);
  const articles: any[] = articleList?.results ?? [];
  const apps: any[] = appList?.results ?? [];

  const pick = (item: any, field: string): string => item[`${field}_${lang}`] || item[`${field}_ar`] || '';
  const link = (path: string, text: string) => `<a href="/${[lang, path].filter(Boolean).join('/')}">${escapeHtml(text)}</a>`;
  const listOf = (items: any[]) =>
    `<ul>${items.map((app) => `<li>${link(`app/${app.slug}`, pick(app, 'name'))}: ${escapeHtml(pick(app, 'short_description'))}</li>`).join('')}</ul>`;
  const categoryLinks = (items: any[]) => items.map((category) => link(category.slug, pick(category, 'name')));
  const fill = (key: string, values: Record<string, string>) => {
    const put = (text: string) => text.replace(/{{(\w+)}}/g, (_, value) => values[value]);
    return { title: put(seo[key].title), description: put(seo[key].description) };
  };

  const nav = `<nav><ul>${[
    link('', texts.header.home),
    link('apps', texts.appList.apps.title),
    ...categoryLinks(categories ?? []),
    link('mushaf', texts.mushaf.title),
    link('hajj-umrah', texts.hajj.title),
    ...(lang === 'ar' && articles.length ? [link('articles', ar.articles.title)] : []),
    link('choose', texts.choose.title),
    link('about-us', texts.aboutUs.title),
    link('contact-us', texts.contactUs.title),
  ].map((item) => `<li>${item}</li>`).join('')}</ul></nav>`;

  const describe = (): Page => {
    const unknown = { ...seo.home, path: [page, name].filter(Boolean).join('/') };
    if (first !== lang) return { ...unknown, isMissing: true };

    if (page === 'app' && slug) {
      // The API answers an unknown app with an error, as when it is slow or down: then the list knows it, and a little of it
      const app = detail ?? apps.find((app) => app.slug === slug || String(app.id) === slug);
      if (!app) return { ...unknown, isMissing: !!appList && !appList.next };
      const text = pick(app, 'description');
      const short = pick(app, 'short_description');
      const own = (categories ?? []).filter(({ slug }: any) => app.categories?.some((category: any) => (category.slug ?? category) === slug));
      const related = apps.filter((other) => other.slug !== app.slug && other.categories?.includes(own[0]?.slug));
      const stores = [
        [app.google_play_link, texts.appDetail.playStore],
        [app.app_store_link, texts.appDetail.appStore],
        [app.app_gallery_link, texts.appDetail.huaweiStore],
      ].filter(([href]) => href);
      return {
        ...fill('app', { name: pick(app, 'name'), short: short.replace(/[.۔]$/, ''), description: summary(text || short) }),
        path: `app/${app.slug}`,
        icon: app.application_icon,
        heading: pick(app, 'name'),
        requests: name === app.slug ? [`apps/${name}`, 'categories/'] : [],
        body: `<h2>${texts.appDetail.description}</h2><p>${escapeHtml(summary(text, Infinity))}</p>
<ul>${stores.map(([href, store]) => `<li><a href="${escapeHtml(href)}">${escapeHtml(store)}</a></li>`).join('')}</ul>
<p>${categoryLinks(own).join(' ')}</p>${related.length ? `<h2>${texts.appDetail.relevantApps}</h2>${listOf(related)}` : ''}`,
      };
    }
    if (page === 'developer' && name) {
      // Thin pages: the apps are what to find
      return { ...unknown, ...(detail && fill('developer', { name: pick(detail, 'name') || detail.name_en })), isHidden: true };
    }
    const links = (items: any[]) => `<ul>${items.map((item) => `<li>${link(`articles/${item.slug}`, item.title)}: ${escapeHtml(item.summary)}</li>`).join('')}</ul>`;
    if (isArticles) {
      if (!name) return { ...seo.articles, path: page, only: 'ar', heading: ar.articles.title, body: links(articles), requests: ['articles/'], isHidden: !!articleList && !articles.length };
      // As with an app: when one article does not come, the list knows whether there is such a one
      const article = detail ?? articles.find(({ slug }) => slug === name);
      if (!article) return { ...unknown, only: 'ar', isMissing: !!articleList };
      const more = articles.filter(({ slug }) => slug !== article.slug);
      const appLink = (slug: string, why: string) => {
        const app = apps.find((app) => app.slug === slug);
        return app ? `${link(`app/${slug}`, pick(app, 'name'))}: ${escapeHtml(why || pick(app, 'short_description'))}` : '';
      };
      return {
        ...fill('article', { title: article.title, summary: article.summary }),
        path: `articles/${article.slug}`,
        only: 'ar',
        heading: article.title,
        // The API draws a card of 1200 × 630 for chats: the title beside the image
        cover: article.card ? `${API}/articles/${article.slug}/card.jpg?v=${article.card}` : article.image,
        data: {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: article.title,
          description: article.summary,
          image: article.image || undefined,
          datePublished: article.date,
          dateModified: article.updated,
          inLanguage: 'ar',
          mainEntityOfPage: `${SITE}/ar/articles/${article.slug}`,
          author: { '@type': 'Organization', name: 'قاصد', url: SITE },
          publisher: { '@type': 'Organization', name: 'قاصد', url: SITE },
        },
        requests: [`articles/${name}`, 'articles/'],
        body: articleBody(article.parts ?? [], appLink) + (more.length ? `<h2>${ar.articles.more}</h2>${links(more)}` : ''),
      };
    }
    if (name) return { ...unknown, isMissing: true };
    const news = lang === 'ar' && !page && articles.length ? `<h2>${ar.articles.title}</h2>${links(articles)}` : '';
    if (!page || page === 'apps') return { ...seo[page || 'home'], path: page, body: news + listOf(apps), requests: [...LISTS, ...(page ? [] : ['home/'])] };
    // A chat shows the title of a bag to the person who receives it
    if (page === 'bag') return { ...seo.bag, ...(search && { title: texts.bag.sharedTitle }), path: page + search, isHidden: true };
    if (PLAIN_PAGES.includes(page)) return { ...seo[page], path: page };

    const category = categories?.find((category: any) => category.slug === page);
    if (!category) return { ...unknown, isMissing: !!categories };
    const own = apps.filter((app) => app.categories?.includes(page));
    return {
      ...fill('category', {
        name: pick(category, 'name'),
        apps: own.map((app) => pick(app, 'name')).join(lang === 'en' ? ', ' : '، '),
      }),
      path: page,
      body: listOf(own),
      requests: LISTS,
    };
  };

  return { ...describe(), lang, nav, hasArticles: articles.length > 0 };
};

/** What the site holds, for AI agents: https://llmstxt.org */
const guideForAgents = async (waitUntil: CFContext['waitUntil']): Promise<string> => {
  const [apps, articles] = await Promise.all([read(waitUntil, 'apps/'), read(waitUntil, 'articles/')]);
  const line = (path: string, name: string, text: string) => `- [${name}](${SITE}/ar/${path}): ${text.replace(/\s+/g, ' ')}`;
  return [
    `# ${ar.seo.home.title}`,
    `> ${ar.seo.home.description}`,
    `## ${ar.articles.title}`,
    (articles?.results ?? []).map((item: any) => line(`articles/${item.slug}`, item.title, item.summary)).join('\n'),
    `## ${ar.appList.apps.title}`,
    (apps?.results ?? []).map((app: any) => line(`app/${app.slug}`, app.name_ar, app.short_description_ar)).join('\n'),
  ].join('\n\n');
};

export const onRequest = async ({ request, next, waitUntil }: CFContext): Promise<Response> => {
  const url = new URL(request.url);
  if (url.hostname.startsWith('www.')) return Response.redirect(SITE + url.pathname + url.search, 301);
  // As in app.routes.ts; not a 301, which browsers keep even if the page comes back next Ramadan
  const [, ramadanIn] = url.pathname.match(/^\/(ar|en|ur)\/ramadan\/?$/) ?? [];
  if (ramadanIn) return Response.redirect(`${url.origin}/${ramadanIn}`, 302);
  const [, requestIn] = url.pathname.match(/^\/(ar|en|ur)\/request\/?$/) ?? [];
  if (requestIn) return Response.redirect(`${url.origin}/${requestIn}/contact-us`, 301);
  if (url.pathname === '/llms.txt') return new Response(await guideForAgents(waitUntil), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const response = await next();
  if (url.pathname === '/sitemap.xml') {
    // The file is as old as the build; an article is published at any time
    const articles: any[] = (await read(waitUntil, 'articles/'))?.results ?? [];
    if (!response.ok || !articles.length) return response;
    const entries = [{ slug: '' }, ...articles].map(({ slug, updated }) =>
      `  <url>\n    <loc>${escapeHtml([SITE, 'ar/articles', slug].filter(Boolean).join('/'))}</loc>\n${updated ? `    <lastmod>${escapeHtml(updated)}</lastmod>\n` : ''}  </url>\n`);
    const headers = new Headers(response.headers);
    headers.delete('etag');
    return new Response((await response.text()).replace('</urlset>', () => `${entries.join('')}</urlset>`), { headers });
  }
  if (!response.headers.get('content-type')?.includes('text/html')) return response;

  // A file that is not there comes back as the start page
  if (/\.(js|css|map|woff2?|ttf|eot|ico|png|jpg|jpeg|webp|svg|gif)$/i.test(url.pathname)) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
  }

  const page = await pageOf(url, waitUntil);
  const { lang, hasArticles, description, path, body = '', nav, icon, cover, data, only, requests = [], isMissing, isHidden } = page;
  const title = fitTitle(page.title);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const address = (code: string) => escapeHtml([SITE, code, path].filter(Boolean).join('/'));
  const [t, d] = [escapeHtml(title), escapeHtml(description)];
  const image = escapeHtml(cover || icon || `${SITE}/assets/images/preview/preview.png`);
  const [width, height] = icon ? [512, 512] : cover ? [1200, 630] : [1260, 630];

  const head = `<title>${t}</title>
    <meta name="description" content="${d}">
    <link rel="canonical" href="${address(lang)}">
    ${(only ? [only] : Object.keys(TEXTS)).map((code) => `<link rel="alternate" hreflang="${code}" href="${address(code)}">`).join('')}
    <link rel="alternate" hreflang="x-default" href="${address('ar')}">
    <meta property="og:type" content="${cover ? 'article' : 'website'}">
    <meta property="og:site_name" content="${escapeHtml(TEXTS[lang].seo.home.title)}">
    <meta property="og:url" content="${address(lang)}">
    <meta property="og:title" content="${t}">
    <meta property="og:description" content="${d}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:width" content="${width}">
    <meta property="og:image:height" content="${height}">
    <meta property="og:image:alt" content="${t}">
    <meta property="og:locale" content="${{ ar: 'ar_SA', en: 'en_US', ur: 'ur_PK' }[lang]}">
    <meta name="twitter:card" content="summary_large_image">
    ${data ? `<script type="application/ld+json" data-seo-type="structured-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}
    ${[`/assets/i18n/${lang}.json`, ...requests.map((path) => `${isPreview ? '/api' : API}/${path}`)]
      .map((href) => `<link rel="preload" as="fetch" crossorigin href="${escapeHtml(href)}">`).join('')}`;
  const heading = page.heading ?? page.title.split(' | ')[0];
  const start = isMissing
    ? ''
    : `<div class="first-view"><header><img src="${icon ? image : '/assets/images/logo.svg?v=20260501'}" alt=""><h1>${escapeHtml(heading)}</h1><p>${d}</p></header>${body}${nav}</div>`;

  // Functions as the second argument: a "$" in a text is only a "$"
  const html = (await response.text())
    .replace(/<html lang="ar"/, () => `<html lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"${hasArticles ? ' data-articles' : ''}`)
    .replace(/<!--page:[\s\S]*?<!--\/page-->/, () => head)
    .replace(/initial-scale=1(?=")/, path === 'mushaf' ? '$&, viewport-fit=cover' : '$&') // as mushaf.component.ts
    .replace('<app-root></app-root>', () => `<app-root>${start}</app-root>`);

  const headers = new Headers(response.headers);
  headers.delete('etag'); // it stands for the file, not for this text
  if (isMissing || isHidden || isPreview) headers.set('X-Robots-Tag', 'noindex');
  return new Response(html, { status: isMissing ? 404 : response.status, headers });
};
