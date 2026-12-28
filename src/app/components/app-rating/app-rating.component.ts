import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import type { QuranApp } from '../../services/app.service';
import { FeedbackService, RATING_TAGS, RatingSummary, RatingTag } from '../../services/feedback.service';
import type { Lang } from '../../services/home.service';
import { myRating, rememberRating } from './ratings';

/** Asks the visitor to rate the app, and shows what the others said. One instance for each app. */
@Component({
  selector: 'app-rating',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TranslateModule],
  templateUrl: './app-rating.component.html',
  styleUrls: ['./app-rating.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppRatingComponent {
  readonly app = input.required<QuranApp>();
  readonly lang = input.required<Lang>();

  private readonly feedback = inject(FeedbackService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly thanks = viewChild<ElementRef<HTMLElement>>('thanks');
  private readonly sendButton = viewChild<ElementRef<HTMLElement>>('sendButton');

  protected readonly allTags = RATING_TAGS;
  protected readonly mine = linkedSignal(() => myRating(this.app().slug));
  protected readonly stars = linkedSignal(() => this.mine()?.stars ?? 0);
  protected readonly tags = linkedSignal(() => this.mine()?.tags ?? []);
  protected readonly isEditing = linkedSignal(() => !this.mine());
  protected readonly status = signal<'' | 'sending' | 'failed' | 'sent'>('');

  private readonly answer = signal<RatingSummary | undefined>(undefined);
  protected readonly hasNoDetails = signal(false);
  /** The app itself carries a public rating, so its box has its place before the details arrive */
  protected readonly summary = computed<RatingSummary>(() => {
    const { Review_Count: count = 0, Apps_Avg_Rating: average } = this.app();
    return this.answer() ?? { count, average: count ? average : null, tags: [] };
  });
  protected readonly countKey = computed(() => this.plural('rating.count', this.summary().count));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer.disconnect();
          this.load();
        },
        { rootMargin: '400px' },
      );
      observer.observe(host);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected load(): void {
    this.hasNoDetails.set(false);
    this.feedback
      .ratings(this.app().slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // The visitor may have rated before this answer came: then theirs is newer
        next: (summary) => this.answer.update((newer) => newer ?? summary),
        error: () => this.hasNoDetails.set(true),
      });
  }

  protected plural(key: string, count: number): string {
    return `${key}.${new Intl.PluralRules(this.lang()).select(count)}`;
  }

  protected choose(stars: number): void {
    this.stars.set(stars);
    this.isEditing.set(true);
    afterNextRender(() => this.sendButton()?.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), {
      injector: this.injector,
    });
  }

  /** Browsers take the right arrow for "next" in Arabic too, where the next star is on the left */
  protected onArrow(event: KeyboardEvent): void {
    const step = ({ ArrowLeft: 1, ArrowRight: -1 } as Record<string, number>)[event.key];
    if (!step || this.lang() === 'en') return;
    event.preventDefault();
    const stars = Array.from((event.currentTarget as HTMLElement).querySelectorAll('input'));
    const next = stars.at((stars.indexOf(event.target as HTMLInputElement) + step) % stars.length)!;
    next.focus();
    next.click();
  }

  protected toggle(tag: RatingTag): void {
    this.tags.update((tags) => (tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag]));
  }

  protected send(): void {
    if (this.status() === 'sending') return;
    this.status.set('sending');
    const { slug } = this.app();
    const rating = { stars: this.stars(), tags: this.tags() };
    this.feedback.rate(slug, rating.stars, rating.tags, this.lang()).subscribe({
      next: (summary) => {
        rememberRating(slug, rating);
        this.answer.set(summary);
        this.mine.set(rating);
        this.status.set('sent');
        afterNextRender(() => this.thanks()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
      },
      error: () => this.status.set('failed'),
    });
  }
}
