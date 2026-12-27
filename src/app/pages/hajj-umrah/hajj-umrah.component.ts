import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
// shortcut: a copy of the platform's list from its `checked` date, refresh it when they add material
import library from '../../../assets/hajj-library.json';
import { LiveSheetService } from '../../components/live-sheet/live-sheet.component';

type Talk = (typeof library.talks)[number];
const FIRST_LANGUAGES = 8;
const TALKS_STEP = 8;

/** 3762 as 1:02:42 */
const clock = (seconds: number) => {
  const [h, m, s] = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map(Math.floor);
  const tail = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`;
};

/** Hajj and Umrah guides in 39 languages, and lessons and sermons from the two Holy Mosques. */
@Component({
  selector: 'app-hajj-umrah',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './hajj-umrah.component.html',
  styleUrls: ['./hajj-umrah.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HajjUmrahComponent {
  protected readonly library = library;
  protected readonly clock = clock;
  protected readonly lang = toSignal(inject(ActivatedRoute).params.pipe(map((params) => params['lang'] as string)), {
    initialValue: 'ar',
  });

  private readonly picked = signal<string | null>(null);
  protected readonly language = computed(() => this.picked() ?? this.lang());
  protected readonly showsAll = signal(false);
  protected readonly languages = computed(() =>
    library.languages
      .filter(({ code }, i) => this.showsAll() || i < FIRST_LANGUAGES || code === this.language())
      .map((language) => ({ ...language, count: library.books.filter((book) => book.language === language.code).length })),
  );
  protected readonly books = computed(() =>
    library.books
      .filter((book) => book.language === this.language())
      .map((book) => ({ ...book, url: library.media + book.pdf, size: (book.bytes / 1e6).toFixed(1) })),
  );

  protected readonly kind = signal('lesson');
  private readonly limit = signal(TALKS_STEP);
  private readonly allTalks = computed(() => library.talks.filter((talk) => talk.kind === this.kind()));
  protected readonly talks = computed(() => this.allTalks().slice(0, this.limit()));
  protected readonly hasMore = computed(() => this.allTalks().length > this.limit());

  private readonly audio = new Audio();
  protected readonly talk = signal<Talk | null>(null);
  protected readonly isPlaying = signal(false);
  protected readonly hasFailed = signal(false);
  protected readonly time = signal(0);

  constructor() {
    const title = inject(Title);
    const translate = inject(TranslateService);
    const liveSheet = inject(LiveSheetService);
    effect(() => {
      this.lang();
      translate.get('hajj.title').subscribe((name) => title.setTitle(name));
    });
    this.audio.onplay = () => this.isPlaying.set(true);
    this.audio.onpause = () => this.isPlaying.set(false);
    this.audio.ontimeupdate = () => this.time.set(this.audio.currentTime);
    this.audio.onerror = () => this.fail();
    // The live broadcast has its own sound
    effect(() => liveSheet.isOpen() && this.audio.pause());
    inject(DestroyRef).onDestroy(() => {
      this.audio.onerror = null;
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    });
  }

  protected pickLanguage(code: string): void {
    this.picked.set(code);
    this.showsAll.set(false);
  }

  protected pickKind(kind: string): void {
    this.kind.set(kind);
    this.limit.set(TALKS_STEP);
  }

  protected showMore(): void {
    this.limit.update((limit) => limit + TALKS_STEP);
  }

  protected toggle(talk: Talk): void {
    if (talk === this.talk() && this.isPlaying()) {
      this.audio.pause();
      return;
    }
    if (talk !== this.talk() || this.hasFailed()) {
      this.audio.src = library.media + talk.audio;
      this.talk.set(talk);
      this.time.set(0);
      this.hasFailed.set(false);
    }
    // Picking another talk stops this one with an AbortError
    this.audio.play().catch((error: Error) => error.name !== 'AbortError' && this.fail());
  }

  protected seek(event: Event): void {
    this.audio.currentTime = Number((event.target as HTMLInputElement).value);
  }

  private fail(): void {
    this.isPlaying.set(false);
    this.hasFailed.set(true);
  }
}
