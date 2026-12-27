import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { DAY_MS, PRAYER_KEYS, PrayerDay, PrayerKey, makkahNow, prayerDay } from './prayer-times';
import { skyScene } from './sky-scene';

type Lang = 'ar' | 'en' | 'ur';
type Person = { ar: string; en: string } | null;
/** What /makkah-roster answers (functions/makkah-roster.ts), by date */
type Roster = Record<string, Partial<Record<PrayerKey, { minute: number; imam: Person; muezzin: Person }>>>;

const LOCALES: Record<Lang, string> = { ar: 'ar-SA', en: 'en-GB', ur: 'ur-PK' };
const JUST_CALLED_MINUTES = 10;
const HORIZON_FROM_ARC_BOTTOM = 62;
// Official times are within a minute or two of ours; a bigger gap is a typing mistake at the source
const MAX_OFFICIAL_GAP_MINUTES = 10;
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
const duration = (seconds: number) => [seconds / 3600, (seconds / 60) % 60, seconds % 60].map(pad).join(':');

/** Home page hero: the live Makkah sky behind the search, opening into a prayer times panel. */
@Component({
  selector: 'app-prayer-hero',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './prayer-hero.component.html',
  styleUrls: ['./prayer-hero.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
})
export class PrayerHeroComponent {
  readonly lang = input.required<Lang>();

  protected readonly keys = PRAYER_KEYS;
  protected readonly isOpen = signal(false);
  private readonly offset = signal(0);
  /** Minute of the day the visitor is exploring, or null while following the clock. */
  private readonly explored = signal<number | null>(null);
  private readonly picked = signal<PrayerKey | null>(null);
  private readonly now = signal(makkahNow());
  private readonly roster = signal<Roster>({});

  private readonly section = viewChild.required<ElementRef<HTMLElement>>('section');
  private readonly scene = viewChild.required<ElementRef<SVGElement>>('scene');
  private readonly arc = viewChild.required<ElementRef<HTMLElement>>('arc');
  private readonly slider = viewChild.required<ElementRef<HTMLInputElement>>('slider');
  private readonly pill = viewChild.required<ElementRef<HTMLElement>>('pill');
  private readonly closeButton = viewChild.required<ElementRef<HTMLElement>>('closeButton');

  private readonly translate = inject(TranslateService);
  private readonly zone = inject(NgZone);

  /** Minute the sun is drawn at; it travels, so it can differ from the explored minute. */
  private shown = 0;
  private expanded = 0;
  private sunFrame = 0;
  private openFrame = 0;
  private byKeyboard = false;
  private reducedMotion = false;

  private readonly today = computed(() => Math.floor(this.now() / DAY_MS));
  private readonly minute = computed(() => (this.now() % DAY_MS) / 6e4);
  protected readonly day = computed(() => this.dayAt(this.today() + this.offset()));
  private readonly nextToday = computed(() => {
    const times = this.dayAt(this.today());
    return PRAYER_KEYS.find((key) => key !== 'sunrise' && times[key] > this.minute()) ?? null;
  });
  protected readonly isExploring = computed(() => this.explored() !== null || this.offset() !== 0);

  /** Countdown to the next prayer, whatever day is being explored. */
  protected readonly countdown = computed(() => {
    const next = this.nextToday();
    const at = next ? this.dayAt(this.today())[next] : this.dayAt(this.today() + 1).fajr + 1440;
    return {
      key: next ?? ('fajr' as const),
      dayNumber: this.today() + (next ? 0 : 1),
      name: this.nameKey(next ?? 'fajr', prayerDay(this.today()).date),
      left: duration(Math.max(0, Math.ceil((at - this.minute()) * 60))),
      at: at % 1440,
    };
  });

  protected readonly headline = computed(() => {
    const day = this.day();
    if (this.isExploring()) {
      const minute = Math.round(this.explored() ?? this.minute()) % 1440;
      const exact = PRAYER_KEYS.find((key) => day[key] === minute);
      const last = PRAYER_KEYS.filter((key) => day[key] <= minute).length - 1;
      return exact
        ? { kind: exact === 'sunrise' ? 'sunrise' : 'adhan', key: exact, name: this.nameKey(exact, day.date), minute }
        : {
            kind: 'between',
            from: this.nameKey(PRAYER_KEYS[(last + 6) % 6], day.date),
            to: this.nameKey(PRAYER_KEYS[(last + 1) % 6], day.date),
            minute,
          };
    }
    const minute = this.minute();
    const called = PRAYER_KEYS.find(
      (key) => key !== 'sunrise' && minute >= day[key] && minute < day[key] + JUST_CALLED_MINUTES,
    );
    return called
      ? { kind: 'called', key: called, name: this.nameKey(called, day.date), count: duration((minute - day[called]) * 60) }
      : { ...this.countdown(), kind: 'next', count: this.countdown().left, minute: this.countdown().at };
  });

  /** Imam and muezzin of the prayer in the headline, or null when the roster does not cover it */
  protected readonly people = computed(() => {
    const view: { key?: PrayerKey; dayNumber?: number } = this.headline();
    const prayer = view.key && this.rosterOf(view.dayNumber ?? this.today() + this.offset())?.[view.key];
    if (!prayer) return null;
    const name = (person: Person) => person && person[this.lang() === 'en' ? 'en' : 'ar'];
    return [
      { role: 'prayer.imam', name: name(prayer.imam) },
      { role: 'prayer.muezzin', name: name(prayer.muezzin) },
    ];
  });
  protected readonly isOfficial = computed(() => !!this.rosterOf(this.today() + this.offset()));

  protected readonly clock = computed(() => {
    const [time] = this.clockParts(Math.floor(this.minute()));
    return `${time}:${pad((this.now() / 1000) % 60)}`;
  });

  protected readonly dates = computed(() => {
    const format = (calendar: string, options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(`${LOCALES[this.lang()]}-u-nu-latn-ca-${calendar}`, {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        ...options,
      }).format(this.day().date);
    return {
      hijri: format('islamic-umalqura', { weekday: 'long' }),
      gregorian: format('gregory', {}),
      relative: ({ '-1': 'yesterday', '0': 'today', '1': 'tomorrow' } as Record<string, string>)[this.offset()],
    };
  });

  protected readonly tabs = computed(() => {
    const day = this.day();
    const isToday = this.offset() === 0;
    return PRAYER_KEYS.map((key) => {
      const [time, period] = this.clockParts(day[key]);
      return {
        key,
        name: this.nameKey(key, day.date),
        time,
        period,
        isNext: isToday && key === this.nextToday(),
        isPast: isToday && day[key] < this.minute(),
        isPicked: this.explored() === day[key],
      };
    });
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = motion.matches;
      this.shown = this.reducedMotion ? this.minute() : this.day().fajr - 60;

      this.zone.runOutsideAngular(() => {
        const observer = new ResizeObserver(() => this.draw());
        observer.observe(this.section().nativeElement);
        const timer = setInterval(() => this.tick(), 1000);
        // Fonts change the height of the hero, and the names drawn in the scene
        document.fonts.ready.then(() => this.draw());
        destroyRef.onDestroy(() => {
          observer.disconnect();
          clearInterval(timer);
          cancelAnimationFrame(this.sunFrame);
          cancelAnimationFrame(this.openFrame);
        });
        this.travelTo(null, 2200);
        // Without the roster the hero keeps its own calculated times, and shows no names
        fetch('/makkah-roster')
          .then((response) => (response.ok ? response.json() : {}))
          .then((roster: Roster) => {
            this.roster.set(roster);
            this.draw();
          })
          .catch(() => {});
      });
    });
  }

  open(moveFocus = true): void {
    this.setOpen(true, moveFocus);
  }

  close(): void {
    this.setOpen(false, true);
  }

  protected pick(key: PrayerKey): void {
    this.open(false);
    this.picked.set(key);
    this.explored.set(this.day()[key]);
    this.travelTo(this.day()[key]);
  }

  protected backToNow(): void {
    this.follow();
    this.slider().nativeElement.focus({ preventScroll: true });
  }

  protected moveDay(by: number): void {
    cancelAnimationFrame(this.sunFrame);
    this.sunFrame = 0;
    const explored = this.explored() ?? Math.round(this.shown);
    this.offset.update((offset) => offset + by);
    const picked = this.picked();
    this.shown = picked ? this.day()[picked] : explored;
    this.explored.set(this.shown);
    this.draw();
  }

  protected onSlide(event: Event): void {
    this.open(false);
    cancelAnimationFrame(this.sunFrame);
    this.sunFrame = 0;
    const minute = +(event.target as HTMLInputElement).value;
    const day = this.day();
    // A dragged sun snaps to a prayer; arrow keys keep moving minute by minute
    const near = this.byKeyboard ? undefined : PRAYER_KEYS.find((key) => Math.abs(day[key] - minute) <= 4);
    this.byKeyboard = false;
    this.shown = near ? day[near] : minute;
    this.explored.set(this.shown);
    this.picked.set(PRAYER_KEYS.find((key) => day[key] === this.shown) ?? null);
    this.draw();
  }

  protected onSliderKey(): void {
    this.byKeyboard = true;
  }

  protected draw(): void {
    const section = this.section().nativeElement.getBoundingClientRect();
    if (!section.width) return;
    const day = this.day();
    const slider = this.slider().nativeElement;
    const { svg, ink } = skyScene({
      day,
      minute: this.shown,
      next: this.offset() === 0 ? this.nextToday() : null,
      expanded: this.expanded,
      width: section.width,
      height: section.height,
      horizon: this.arc().nativeElement.getBoundingClientRect().bottom - section.top - HORIZON_FROM_ARC_BOTTOM,
      rtl: this.lang() !== 'en',
      focused: document.activeElement === slider && slider.matches(':focus-visible'),
      names: Object.fromEntries(
        PRAYER_KEYS.map((key) => [key, this.translate.instant(this.nameKey(key, day.date))]),
      ) as Record<PrayerKey, string>,
    });
    this.scene().nativeElement.innerHTML = svg;
    this.section().nativeElement.style.setProperty('--ink', ink);
    slider.value = String(Math.round(this.shown));
    slider.setAttribute('aria-valuetext', this.formatTime(Math.round(this.shown) % 1440));
  }

  protected formatTime(minute: number): string {
    const [time, period] = this.clockParts(minute);
    return `${time} ${this.translate.instant(period)}`;
  }

  /** 12-hour time, and the translation key of its am/pm mark */
  private clockParts(minute: number): [time: string, period: string] {
    return [`${Math.floor(minute / 60) % 12 || 12}:${pad(minute % 60)}`, minute < 720 ? 'prayer.am' : 'prayer.pm'];
  }

  private rosterOf(dayNumber: number): Roster[string] | undefined {
    return this.roster()[new Date(dayNumber * DAY_MS).toISOString().slice(0, 10)];
  }

  /** Calculated times, replaced by the official ones where the roster has them */
  private dayAt(dayNumber: number): PrayerDay {
    const day = { ...prayerDay(dayNumber) };
    const official = this.rosterOf(dayNumber);
    for (const key of PRAYER_KEYS) {
      const minute = official?.[key]?.minute;
      if (minute !== undefined && Math.abs(minute - day[key]) <= MAX_OFFICIAL_GAP_MINUTES) day[key] = minute;
    }
    return day;
  }

  private nameKey(key: PrayerKey, date: Date): string {
    return `prayer.names.${key === 'dhuhr' && date.getUTCDay() === 5 ? 'jumuah' : key}`;
  }

  private follow(): void {
    this.offset.set(0);
    this.explored.set(null);
    this.picked.set(null);
    this.travelTo(null);
  }

  private tick(): void {
    const next = this.nextToday();
    this.now.set(makkahNow());
    if (this.isExploring() || this.sunFrame) return;
    if (next !== this.nextToday() || Math.abs(this.minute() - this.shown) > 0.25) {
      this.shown = this.minute();
      this.draw();
    }
  }

  /** Moves the sun to a minute of the day, or to the current time for null. */
  private travelTo(target: number | null, duration = 750): void {
    cancelAnimationFrame(this.sunFrame);
    const from = this.shown;
    this.animate(
      duration,
      (progress) => {
        this.shown = from + ((target ?? this.minute()) - from) * progress;
        this.draw();
      },
      (frame) => (this.sunFrame = frame),
    );
  }

  private setOpen(open: boolean, moveFocus: boolean): void {
    if (this.isOpen() === open) return;
    this.isOpen.set(open);
    if (!open) this.follow();
    if (moveFocus) {
      // After the target view has stopped being visibility: hidden
      setTimeout(() => (open ? this.closeButton() : this.pill()).nativeElement.focus({ preventScroll: true }), 60);
    }
    cancelAnimationFrame(this.openFrame);
    const from = this.expanded;
    this.animate(
      650,
      (progress) => {
        this.expanded = from + (Number(open) - from) * progress;
        this.draw();
      },
      (frame) => (this.openFrame = frame),
    );
  }

  private animate(duration: number, step: (progress: number) => void, track: (frame: number) => void): void {
    if (this.reducedMotion || document.hidden) {
      track(0);
      step(1);
      return;
    }
    this.zone.runOutsideAngular(() => {
      let start = 0;
      const frame = (time: number) => {
        start ||= time;
        const t = Math.min(1, (time - start) / duration);
        step(1 - (1 - t) ** 3);
        track(t < 1 ? requestAnimationFrame(frame) : 0);
      };
      track(requestAnimationFrame(frame));
    });
  }
}
