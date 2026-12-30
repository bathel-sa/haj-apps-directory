import { DOCUMENT, Injectable, Signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, Observable, catchError, combineLatest, delay, filter, map, merge, of, shareReplay, take } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiService, Category } from './api.service';
import type { QuranApp } from './app.service';
import type { ArticleCard } from './article.service';

export type Lang = 'ar' | 'en' | 'ur';
type Texts = Partial<Record<Lang, string>>;

/** A section as GET /api/home/ sends it */
export interface HomeSection {
  id: number | string;
  type: string;
  title: Texts;
  subtitle: Texts;
  category: string | null;
  visible_count: number;
  apps: string[];
  cards: { title: Texts; icon: string; link_type: string; target: string }[];
  /** Of a spotlight; older answers have none */
  slides?: ({ app: string } | Banner)[];
  /** All of them, in a section of articles; older answers have none */
  articles?: ArticleCard[];
}

interface Banner {
  title: Texts;
  subtitle: Texts;
  button: Texts;
  badge: string;
  show_text: boolean;
  image_wide: string;
  image_phone: string;
  link_type: string;
  target: string;
}

/** An app with its texts in one language */
export interface AppView {
  app: QuranApp;
  name: string;
  description: string;
}

/** A section ready to draw: one language, real apps, nothing unknown */
export interface SectionView {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  category: string | null;
  visibleCount: number;
  countKey: string;
  apps: AppView[];
  /** `link` is null when the target opens over the page */
  cards: { title: string; icon: string; link: string[] | null; target: string }[];
  /** Of a spotlight: each is an app or a banner */
  slides: { app?: AppView; banner?: BannerView }[];
  articles: ArticleCard[];
}

/** An advertisement. It opens one of `link`, `url` and `overlay`, or nothing. */
export interface BannerView {
  title: string;
  subtitle: string;
  button: string;
  badge: string;
  showText: boolean;
  imageWide: string;
  imagePhone: string;
  link: string[] | null;
  url: string;
  overlay: string;
}

// The apps and the sections are asked for together, so once the apps are here a healthy answer is close;
// after this the visitor gets the fallback instead of more skeleton.
const MAX_WAIT_MS = 1500;

/** The last answer of the server, for a visit on which it comes too late */
const SAVED_KEY = 'qad-home-cache';

const LEAST_ITEMS: Record<string, number> = { spotlight: 1, category: 3, collection: 3, auto: 3, cards: 2, expert: 1, poll: 2, articles: 2 };
const PAGES = ['mushaf', 'hajj-umrah'];
const OVERLAYS = ['live', 'haram-map'];
const ICONS = [
  'ambulance', 'languages', 'bus', 'train-front', 'map-pin', 'book-open',
  'heart-pulse', 'file-check', 'compass', 'moon-star', 'phone', 'circle-help',
];
export const CATEGORY_ICONS: Record<string, string> = {
  'hady-and-adahi': 'moon-star',
  'health-and-emergencies': 'ambulance',
  'languages-and-translation': 'languages',
  'permits-and-pilgrim-services': 'file-check',
  'quran-learning-and-review': 'book-open',
  'rituals-and-guidance': 'compass',
  'transport-and-mobility': 'bus',
};

export function appsCountKey(count: number, lang: string, of: 'appList' | 'articles' = 'appList'): string {
  return `${of}.count.${count === 0 ? 'zero' : new Intl.PluralRules(lang).select(count)}`;
}

export function viewApp(app: QuranApp, lang: Lang): AppView {
  return {
    app,
    name: (lang === 'en' ? app.Name_En : (lang === 'ur' && app.Name_Ur) || app.Name_Ar) || app.Name_En,
    description:
      (lang === 'en'
        ? app.Short_Description_En
        : (lang === 'ur' && app.Short_Description_Ur) || app.Short_Description_Ar || app.Short_Description_En) || '',
  };
}

export function resolveSections(sections: HomeSection[], apps: QuranApp[], lang: Lang): SectionView[] {
  const text = (texts: Texts) => texts[lang] || texts.ar || '';
  const bySlug = new Map(apps.map((app) => [app.slug, app]));
  const categories = new Set(apps.flatMap((app) => app.categories));
  const linkTo = (type: string, target: string): string[] | null => {
    if (type === 'app' && bySlug.has(target)) return ['/', lang, 'app', target];
    if (type === 'category' && categories.has(target)) return ['/', lang, target];
    if (type === 'page' && PAGES.includes(target)) return ['/', lang, target];
    return null;
  };

  const viewSlides = (section: HomeSection, first?: QuranApp): SectionView['slides'] =>
    (section.slides ?? section.apps.map((app) => ({ app }))).flatMap((slide): SectionView['slides'] => {
      if ('app' in slide) {
        const app = bySlug.get(slide.app);
        if (!app) return [];
        const view = viewApp(app, lang);
        // The line of the section says why its first app was picked
        return [{ app: { ...view, description: (app === first && text(section.subtitle)) || view.description } }];
      }
      const { link_type, target } = slide;
      const banner: BannerView = {
        title: text(slide.title),
        subtitle: text(slide.subtitle),
        button: text(slide.button),
        badge: slide.badge,
        showText: slide.show_text,
        imageWide: slide.image_wide,
        imagePhone: slide.image_phone,
        link: linkTo(link_type, target),
        url: link_type === 'url' && target.startsWith('https://') ? target : '',
        overlay: link_type === 'page' && OVERLAYS.includes(target) ? target : '',
      };
      return !link_type || banner.link || banner.url || banner.overlay ? [{ banner }] : [];
    });

  return sections
    .map((section) => {
      const known = section.apps.flatMap((slug) => bySlug.get(slug) ?? []);
      const articles = (lang === 'ar' && section.articles) || [];
      return {
        id: String(section.id),
        type: section.type,
        title: text(section.title),
        subtitle: text(section.subtitle),
        category: section.category,
        visibleCount: section.visible_count,
        countKey: articles.length ? appsCountKey(articles.length, lang, 'articles') : appsCountKey(known.length, lang),
        apps: known.map((app) => viewApp(app, lang)),
        cards: section.cards
          .map((card) => ({
            title: text(card.title),
            icon: ICONS.includes(card.icon) ? card.icon : 'circle-help',
            link: linkTo(card.link_type, card.target),
            target: card.target,
          }))
          .filter((card) => card.link || OVERLAYS.includes(card.target)),
        slides: section.type === 'spotlight' ? viewSlides(section, known[0]) : [],
        articles,
      };
    })
    .filter(
      ({ type, apps, cards, slides, articles }) =>
        ({ cards, articles, spotlight: slides }[type] ?? apps).length >= LEAST_ITEMS[type],
    );
}

function sectionsFromApps(apps: QuranApp[], categories: Category[], say: (key: string) => Texts): HomeSection[] {
  const base = { subtitle: {}, category: null, visible_count: 6, apps: [], cards: [] };
  const groups = categories
    .map(({ slug, name_ar, name_en, name_ur }) => ({
      slug,
      title: { ar: name_ar, en: name_en, ur: name_ur },
      apps: apps.filter((app) => app.categories.includes(slug)).map((app) => app.slug),
    }))
    .filter((group) => group.apps.length > 0)
    .sort((a, b) => b.apps.length - a.apps.length);
  const isRow = (group: { apps: string[] }) => group.apps.length >= LEAST_ITEMS['category'];
  const rows = groups.filter(isRow).map(({ slug, title, apps }) => ({ ...base, id: slug, type: 'category', title, category: slug, apps }));

  return [
    {
      ...base,
      id: 'spotlight',
      type: 'spotlight',
      title: say('home.spotlight'),
      apps: apps.filter((app) => app.featured).slice(0, 1).map((app) => app.slug),
    },
    // Without categories (their request failed) one row with everything
    ...(rows.length ? rows : [{ ...base, id: 'all', type: 'auto', title: say('appList.filter.allApps'), apps: apps.map((app) => app.slug) }]),
    {
      ...base,
      id: 'needs',
      type: 'cards',
      title: say('home.needs'),
      cards: groups
        .filter((group) => !isRow(group))
        .map(({ slug, title }) => ({ title, icon: CATEGORY_ICONS[slug], link_type: 'category', target: slug })),
    },
  ];
}

function savedSections(apps: QuranApp[], lang: Lang): HomeSection[] {
  try {
    const sections = JSON.parse(localStorage.getItem(SAVED_KEY)!);
    return resolveSections(sections, apps, lang).length ? sections : [];
  } catch {
    return [];
  }
}

@Injectable({ providedIn: 'root' })
export class HomeService {
  /** Undefined until decided. Decided once per visit: a later answer would move the page under the reader. */
  readonly sections: Signal<HomeSection[] | undefined>;

  constructor() {
    const api = inject(ApiService);
    const translate = inject(TranslateService);
    const lang = translate.currentLang as Lang;
    const preview = new URLSearchParams(inject(DOCUMENT).location.search).get('preview');

    const apps$: Observable<QuranApp[]> = api.apps$.pipe(
      filter((apps) => apps.length > 0),
      map((apps) => apps.map((app) => api.formatAppForDisplay(app))),
    );
    const answer$ = inject(HttpClient)
      .get<{ sections: HomeSection[] }>(`${environment.apiUrl}/home/`, { params: preview ? { preview } : {} })
      .pipe(shareReplay(1));
    // A malformed answer throws in here, and counts as no answer
    const server$ = combineLatest([answer$, apps$]).pipe(
      map(([{ sections }, apps]) => (resolveSections(sections, apps, lang).length ? sections : [])),
    );
    // Its own subscription: an answer too late for this visit serves the next one
    if (!preview) {
      answer$.pipe(catchError(() => EMPTY)).subscribe((answer) => {
        try {
          // Without the advertisements, which may have ended by then
          const sections = answer.sections.map((section) => ({ ...section, slides: undefined }));
          localStorage.setItem(SAVED_KEY, JSON.stringify(sections));
        } catch {
          // A private window or a malformed answer: nothing is saved
        }
      });
    }
    const inTime = <T>(source$: Observable<T[]>): Observable<T[]> =>
      merge(source$.pipe(catchError(() => of([]))), apps$.pipe(take(1), delay(MAX_WAIT_MS), map(() => []))).pipe(take(1));

    this.sections = toSignal(
      combineLatest([apps$, inTime(server$), inTime(api.categories$.pipe(filter((list) => list.length > 0)))]).pipe(
        take(1),
        map(
          ([apps, sections, categories]) =>
            [sections, savedSections(apps, lang)].find((list) => list.length) ??
            sectionsFromApps(apps, categories, (key) => ({ [lang]: translate.instant(key) })),
        ),
      ),
    );
  }
}
