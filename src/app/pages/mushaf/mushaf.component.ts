import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { LiveSheetService } from '../../components/live-sheet/live-sheet.component';
import { MushafPageComponent } from './mushaf-page.component';
import { LAST_PAGE, MushafStore } from './mushaf-store';
import { HARAM_RECITERS, Recitation, Reciter, otherReciters } from './recitation';

/** Verses about Hajj, Umrah and the Sacred House; titles in the translations under mushaf.hajj */
const HAJJ_VERSES = [
  { id: 'safa', surah: 2, verses: '158' },
  { id: 'rulings', surah: 2, verses: '196-203' },
  { id: 'house', surah: 3, verses: '96-97' },
  { id: 'game', surah: 5, verses: '95-97' },
  { id: 'call', surah: 22, verses: '26-37' },
  { id: 'entry', surah: 48, verses: '27' },
];
const BOOKMARK_KEY = 'mushaf-bookmark';
const RECITER_KEY = 'mushaf-reciter';
const SWIPE_PX = 50;
const LAST_STEP = 3;

const mediaQuery = (query: string) => {
  const media = matchMedia(query);
  const matches = signal(media.matches);
  const update = () => matches.set(media.matches);
  media.addEventListener('change', update);
  inject(DestroyRef).onDestroy(() => media.removeEventListener('change', update));
  return matches.asReadonly();
};
const pageNumber = (value: unknown): number | null => {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : null;
};
const readReciter = (): Reciter | null => {
  try {
    const { id, name } = JSON.parse(localStorage.getItem(RECITER_KEY)!);
    return Number.isInteger(id) && typeof name === 'string' ? { id, name } : null;
  } catch {
    return null;
  }
};
/** Letters that people type in more than one way become one, so a search finds them all */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u064b-\u0652\s'’-]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىی]/g, 'ي');
const readBookmark = () => {
  try {
    return pageNumber(localStorage.getItem(BOOKMARK_KEY));
  } catch {
    return null;
  }
};

@Component({
  selector: 'app-mushaf',
  standalone: true,
  imports: [TranslateModule, MushafPageComponent],
  templateUrl: './mushaf.component.html',
  styleUrls: ['./mushaf.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.focused]': 'isFocused()',
    '[attr.dir]': "lang() === 'en' ? 'ltr' : 'rtl'",
    '(document:keydown)': 'onKey($event)',
  },
})
export class MushafComponent {
  protected readonly lastPage = LAST_PAGE;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly store = inject(MushafStore);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  protected readonly lang = toSignal(this.route.params.pipe(map((params) => params['lang'] as string)), {
    initialValue: 'ar',
  });
  protected readonly isPhone = mediaQuery('(max-width: 820px), (max-height: 520px)');
  private readonly isWide = mediaQuery('(min-width: 1180px)');

  protected readonly bookmark = signal(readBookmark());
  protected readonly page = signal(pageNumber(this.route.snapshot.queryParams['page']) ?? this.bookmark() ?? 1);
  protected readonly step = signal(0);
  protected readonly hasTajweed = signal(false);
  /** Phones: nothing on screen but the page */
  protected readonly isFocused = signal(false);
  /** A short message that goes away by itself: a key under mushaf in the translations */
  protected readonly hint = signal<'focusHint' | 'savedHint' | 'removedHint' | null>(null);
  protected readonly isIndexOpen = signal(false);
  protected readonly isMenuOpen = signal(false);
  /** The page under the slider while it moves, before the mushaf goes there */
  protected readonly dragged = signal<number | null>(null);
  protected readonly shownPage = computed(() => this.dragged() ?? this.page());
  protected readonly tab = signal<'hajj' | 'surahs' | 'juz'>('hajj');
  protected readonly query = signal('');
  private readonly reciter = signal<Reciter>(readReciter() ?? { id: HARAM_RECITERS[0].id, name: '' });
  protected readonly reciterName = computed(() => this.haramReciters().find(({ id }) => id === this.reciter().id)?.name ?? this.reciter().name);
  /** The index gives its place to the list of reciters */
  protected readonly isPickingReciter = signal(false);
  protected readonly hasRecitersFailed = signal(false);
  private readonly others = signal<Reciter[]>([]);
  private readonly haramReciters = computed(() => HARAM_RECITERS.map(({ id, ar, en }) => ({ id, name: this.lang() === 'en' ? en : ar })));
  protected readonly reciterGroups = computed(() => {
    const query = plain(this.query());
    return [
      { title: 'mushaf.haramReciters', reciters: this.haramReciters() },
      { title: 'mushaf.otherReciters', reciters: this.others() },
    ]
      .map((group) => ({ ...group, reciters: group.reciters.filter(({ name }) => plain(name).includes(query)) }))
      .filter(({ reciters }) => reciters.length);
  });

  protected readonly recitation = new Recitation();
  private readonly picked = signal<string | null>(null);
  protected readonly marked = computed(() => this.recitation.verse() ?? this.picked());

  private readonly atlas = signal<any>(null);
  protected readonly legend = signal<{ label: { ar: string; en: string }; color: string }[]>([]);

  /** The open pages, right to left: an odd page is always on the right */
  protected readonly pages = computed(() => {
    const page = this.page();
    if (!this.isWide() || this.step()) return [page];
    const right = page % 2 ? page : page - 1;
    return [right, right + 1];
  });

  protected readonly isSaved = computed(() => this.pages().includes(this.bookmark()!));

  protected readonly surahs = computed(() => {
    const atlas = this.atlas();
    if (!atlas) return [];
    const query = this.query().trim();
    return (query ? atlas.searchSurahs(query) : atlas.surahs()).map((surah: any) => ({
      number: surah.number,
      name: this.surahName(surah),
      page: surah.page,
      count: surah.ayahCount,
    }));
  });
  /** The page a typed number asks for */
  protected readonly askedPage = computed(() => {
    const digits = this.query().trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
    return digits ? pageNumber(digits) : null;
  });
  protected readonly juz = computed(() => {
    const atlas = this.atlas();
    return atlas ? Array.from({ length: 30 }, (_, i) => ({ number: i + 1, page: atlas.juz(i + 1).page })) : [];
  });
  protected readonly hajj = computed(() => {
    const atlas = this.atlas();
    return HAJJ_VERSES.map(({ id, surah, verses }) => ({
      id,
      target: `${surah}:${verses}`,
      place: atlas ? `${this.surahName(atlas.surah(surah))} ${verses.replace('-', '–')}` : '',
      page: atlas ? (atlas.pageOf(surah, parseInt(verses, 10)) as number) : null,
    }));
  });

  private swipeFrom: { x: number; y: number } | null = null;
  private hintTimer = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const title = inject(Title);
    const translate = inject(TranslateService);

    this.store.atlas().then((atlas) => this.atlas.set(atlas)).catch(() => {});

    effect(() => {
      this.location.replaceState(this.location.path().split('?')[0], `page=${this.page()}`);
    });
    effect(() => {
      this.lang();
      const at = this.placeOf(this.page());
      translate.get('mushaf.title').subscribe((name) => title.setTitle(at ? `${name} · ${at.surah}` : name));
    });
    // The page follows the reciter, unless the reader has moved elsewhere
    let last: string | null = null;
    effect(() => {
      const verse = this.recitation.verse();
      untracked(() => {
        const wasShown = !last || this.pages().includes(this.pageOf(last)!);
        last = verse;
        if (verse && wasShown) this.show(this.pageOf(verse));
      });
    });
    // The live broadcast has its own sound
    const liveSheet = inject(LiveSheetService);
    effect(() => liveSheet.isOpen() && this.recitation.pause());
    // On phones the mushaf covers the site, which must not scroll behind it
    effect(() => (document.documentElement.style.overflow = this.isPhone() ? 'hidden' : ''));
    destroyRef.onDestroy(() => {
      document.documentElement.style.overflow = '';
      clearTimeout(this.hintTimer);
      this.recitation.destroy();
    });
  }

  protected placeOf(page: number): { surah: string; juz: number } | null {
    const atlas = this.atlas();
    if (!atlas) return null;
    const [surah, verse] = atlas.pageRange(page).first;
    return { surah: this.surahName(atlas.surah(surah)), juz: atlas.juzOf(surah, verse) };
  }

  protected go(page: number): void {
    const next = Math.min(LAST_PAGE, Math.max(1, page));
    if (this.pages().includes(next)) {
      this.page.set(next);
      return;
    }
    const isForward = next > this.page();
    this.page.set(next);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // A mushaf turns to the right, in every language of the site
    this.stage().nativeElement.animate(
      [{ transform: `translateX(${isForward ? -48 : 48}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  protected turn(by: 1 | -1): void {
    this.go(by > 0 ? this.pages().at(-1)! + 1 : this.pages()[0] - 1);
  }

  protected onLoaded(): void {
    const pages = this.pages();
    this.store.trim(pages);
    for (const near of [pages.at(-1)! + 1, pages[0] - 1]) {
      if (pageNumber(near)) this.store.page(near).catch(() => {});
    }
  }

  protected onTap(verse: string | null): void {
    if (this.isMenuOpen()) this.isMenuOpen.set(false);
    else if (this.isPhone()) this.setFocus(!this.isFocused());
    else if (verse) this.pick(verse);
  }

  protected onHold(verse: string): void {
    this.setFocus(false);
    if (this.marked() !== verse) this.pick(verse);
  }

  private pick(verse: string): void {
    if (this.recitation.isPlaying()) {
      this.recite(verse);
      return;
    }
    const isSame = this.marked() === verse;
    this.recitation.stop();
    this.picked.set(isSame ? null : verse);
  }

  private setFocus(isFocused: boolean): void {
    this.isFocused.set(isFocused);
    this.isMenuOpen.set(false);
    this.showHint(isFocused ? 'focusHint' : null);
  }

  private showHint(hint: ReturnType<typeof this.hint>): void {
    clearTimeout(this.hintTimer);
    this.hint.set(hint);
    if (hint) this.hintTimer = window.setTimeout(() => this.hint.set(null), hint === 'focusHint' ? 1800 : 4000);
  }

  protected openIndex(isPickingReciter = false): void {
    this.isMenuOpen.set(false);
    this.query.set('');
    this.isPickingReciter.set(isPickingReciter);
    this.isIndexOpen.set(true);
    if (isPickingReciter) this.loadReciters();
  }

  protected closeIndex(): void {
    this.isIndexOpen.set(false);
    this.query.set('');
    this.isPickingReciter.set(false);
  }

  protected loadReciters(): void {
    this.hasRecitersFailed.set(false);
    otherReciters(this.lang()).then(
      (reciters) => this.others.set(reciters),
      () => this.hasRecitersFailed.set(true),
    );
  }

  protected isReciter(id: number): boolean {
    return id === this.reciter().id;
  }

  protected openFrom(page: number | null, target: string | null = null): void {
    if (!page) return;
    this.recitation.stop();
    this.picked.set(target);
    this.closeIndex();
    this.go(page);
  }

  protected toggleRecitation(): void {
    const { isPlaying, verse } = this.recitation;
    if (isPlaying()) this.recitation.pause();
    else if (verse()) {
      this.show(this.pageOf(verse()!));
      this.recitation.resume();
    } else {
      const first = this.atlas()?.pageRange(this.pages()[0]).first.join(':');
      const start = this.picked() ?? first;
      if (start) this.recite(start);
    }
  }

  protected pickReciter(reciter: Reciter): void {
    this.reciter.set(reciter);
    try {
      localStorage.setItem(RECITER_KEY, JSON.stringify(reciter));
    } catch {
      // Private windows: the choice lasts until the page closes
    }
    this.closeIndex();
    const verse = this.recitation.verse();
    if (!verse) return;
    if (this.recitation.isPlaying()) this.recite(verse);
    else {
      this.recitation.stop();
      this.picked.set(verse);
    }
  }

  private recite(target: string): void {
    const [surah, verse] = target.split(':').map((part) => parseInt(part, 10));
    this.picked.set(null);
    this.recitation.play(this.reciter().id, surah, verse);
  }

  protected toggleBookmark(): void {
    const page = this.isSaved() ? null : this.page();
    this.bookmark.set(page);
    this.showHint(page ? 'savedHint' : 'removedHint');
    try {
      if (page) localStorage.setItem(BOOKMARK_KEY, String(page));
      else localStorage.removeItem(BOOKMARK_KEY);
    } catch {
      // Private windows: the bookmark lasts until the page closes
    }
  }

  protected toggleTajweed(): void {
    this.hasTajweed.update((isOn) => !isOn);
    if (!this.legend().length) {
      this.store.tajweed().then((scheme) => this.legend.set(scheme.header.legend)).catch(() => {});
    }
  }

  protected zoom(): void {
    this.step.update((step) => (step + 1) % (LAST_STEP + 1));
  }

  protected onKey(event: KeyboardEvent): void {
    if ((event.target as HTMLElement).closest?.('input, select, textarea, dialog')) return;
    if (event.key === 'ArrowLeft') this.turn(1);
    else if (event.key === 'ArrowRight') this.turn(-1);
    else if (event.key === 'Escape') {
      this.closeIndex();
      this.setFocus(false);
    }
  }

  protected onSwipeStart(event: PointerEvent): void {
    this.swipeFrom = event.pointerType === 'mouse' ? null : { x: event.clientX, y: event.clientY };
  }

  protected onSwipeEnd(event: PointerEvent): void {
    if (!this.swipeFrom) return;
    const dx = event.clientX - this.swipeFrom.x;
    const dy = event.clientY - this.swipeFrom.y;
    this.swipeFrom = null;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 1.5 * Math.abs(dy)) this.turn(dx > 0 ? 1 : -1);
  }

  protected swipeCancel(): void {
    this.swipeFrom = null;
  }

  protected leave(): void {
    this.router.navigate(['/', this.lang()]);
  }

  private pageOf(verse: string): number | null {
    const [surah, number] = verse.split(':').map(Number);
    return this.atlas()?.pageOf(surah, number) ?? null;
  }

  private show(page: number | null): void {
    if (page && !this.pages().includes(page)) this.go(page);
  }

  private surahName(surah: any): string {
    return this.lang() === 'en' ? surah.latin : surah.arabic;
  }
}
