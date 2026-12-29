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
  /** What the app asks the API for as it starts */
  requests?: string[];
  isMissing?: boolean;
  isHidden?: boolean;
}

const isLang = (text: string): text is Lang => Object.hasOwn(TEXTS, text);

const escapeHtml = (text: unknown): string =>
  String(text ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * Null when the API has no such thing, and when it does not answer.
 * An answer is kept for a day. One older than `seconds` is still used, and renewed after the page has gone out, so
 * that readers do not wait for the API.
 */
const read = async (waitUntil: CFContext['waitUntil'], path: string, seconds = 300): Promise<any> => {
  const cache: Cache = (caches as any).default;
  const key = `${SITE}/_kept/${path}`;
  const renew = async () => {
    try {
      const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(2500) });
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
  if (Date.now() - Number(kept.headers.get('X-Kept-At')) > seconds * 1000) waitUntil(renew());
  return kept.json();
};

const pageOf = async ({ pathname, search }: URL, waitUntil: CFContext['waitUntil']): Promise<Page & { lang: Lang; nav: string }> => {
  const [first = 'ar', page = '', name = ''] = pathname.split('/').filter(Boolean);
  const lang = isLang(first) ? first : 'ar';
  const texts = TEXTS[lang];
  const seo: Record<string, { title: string; description: string }> = texts.seo;
  const slug = name.replace(/_(\d+|[0-9a-f-]{36})$/i, ''); // the app also links to itself as slug_id

  const [appList, categories, detail] = await Promise.all([
    read(waitUntil, 'apps/'),
    read(waitUntil, 'categories/'),
    // shortcut: the API counts each of these as a view of the app, so renew once an hour until it can tell them apart
    page === 'app' && slug
      ? read(waitUntil, `apps/${encodeURIComponent(slug)}`, 3600)
      : page === 'developer' && read(waitUntil, `developers/${encodeURIComponent(name)}`),
  ]);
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
    if (name) return { ...unknown, isMissing: true };
    if (!page || page === 'apps') return { ...seo[page || 'home'], path: page, body: listOf(apps), requests: [...LISTS, ...(page ? [] : ['home/'])] };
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

  return { ...describe(), lang, nav };
};

export const onRequest = async ({ request, next, waitUntil }: CFContext): Promise<Response> => {
  const url = new URL(request.url);
  if (url.hostname.startsWith('www.')) return Response.redirect(SITE + url.pathname + url.search, 301);
  const response = await next();
  if (!response.headers.get('content-type')?.includes('text/html')) return response;

  // A file that is not there comes back as the start page
  if (/\.(js|css|map|woff2?|ttf|eot|ico|png|jpg|jpeg|webp|svg|gif)$/i.test(url.pathname)) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
  }

  const page = await pageOf(url, waitUntil);
  const { lang, description, path, body = '', nav, icon, requests = [], isMissing, isHidden } = page;
  const title = fitTitle(page.title);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const address = (code: string) => escapeHtml([SITE, code, path].filter(Boolean).join('/'));
  const [t, d] = [escapeHtml(title), escapeHtml(description)];
  const image = escapeHtml(icon || `${SITE}/assets/images/preview/preview.png`);
  const [width, height] = icon ? [512, 512] : [1260, 630];

  const head = `<title>${t}</title>
    <meta name="description" content="${d}">
    <link rel="canonical" href="${address(lang)}">
    ${Object.keys(TEXTS).map((code) => `<link rel="alternate" hreflang="${code}" href="${address(code)}">`).join('')}
    <link rel="alternate" hreflang="x-default" href="${address('ar')}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="${escapeHtml(TEXTS[lang].seo.home.title)}">
    <meta property="og:url" content="${address(lang)}">
    <meta property="og:title" content="${t}">
    <meta property="og:description" content="${d}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:width" content="${width}">
    <meta property="og:image:height" content="${height}">
    <meta property="og:locale" content="${{ ar: 'ar_SA', en: 'en_US', ur: 'ur_PK' }[lang]}">
    <meta name="twitter:card" content="summary_large_image">
    ${[`/assets/i18n/${lang}.json`, ...requests.map((path) => `${isPreview ? '/api' : API}/${path}`)]
      .map((href) => `<link rel="preload" as="fetch" crossorigin href="${escapeHtml(href)}">`).join('')}`;
  const heading = page.heading ?? page.title.split(' | ')[0];
  const start = isMissing
    ? ''
    : `<div class="first-view"><header><img src="${icon ? image : '/assets/images/logo.svg?v=20260501'}" alt=""><h1>${escapeHtml(heading)}</h1><p>${d}</p></header>${body}${nav}</div>`;

  // Functions as the second argument: a "$" in a text is only a "$"
  const html = (await response.text())
    .replace(/<html lang="ar"/, () => `<html lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"`)
    .replace(/<!--page:[\s\S]*?<!--\/page-->/, () => head)
    .replace('<app-root></app-root>', () => `<app-root>${start}</app-root>`);

  const headers = new Headers(response.headers);
  headers.delete('etag'); // it stands for the file, not for this text
  if (isMissing || isHidden || isPreview) headers.set('X-Robots-Tag', 'noindex');
  return new Response(html, { status: isMissing ? 404 : response.status, headers });
};
