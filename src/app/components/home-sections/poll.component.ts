import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subscription, map, tap } from 'rxjs';
import { FeedbackService, PollResult } from '../../services/feedback.service';
import type { SectionView } from '../../services/home.service';
import { recall, remember } from '../../services/memory';

/** This browser's votes: the app by the id of the section */
const KEY = 'qad-votes';
/** As for ratings: one vote is not 100% */
const MIN_VOTES = 5;

/** "Which one is best?": a tap votes and shows the percents, another tap changes the vote */
@Component({
  selector: 'app-poll',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-labelledby]="'home-' + section().id">
      <h2 [id]="'home-' + section().id">{{ section().title }}</h2>
      @if (section().subtitle) {
        <p>{{ section().subtitle }}</p>
      }
      <ul>
        @for (item of section().apps; track item.app.slug) {
          @let percent = percents()?.get(item.app.slug);
          <li>
            <button type="button" [attr.aria-pressed]="choice() === item.app.slug" (click)="vote(item.app.slug)">
              <span class="fill" [style.inline-size.%]="percent ?? 0"></span>
              <img alt="" width="40" height="40" loading="lazy" decoding="async" [attr.src]="item.app.applicationIcon" />
              <strong>{{ item.name }}</strong>
              @if (choice() === item.app.slug) {
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m4 10.5 4 4 8-9" />
                </svg>
              }
              @if (percent != null) {
                <span class="percent">{{ percent }}%</span>
              }
            </button>
          </li>
        }
      </ul>
      <!-- Always there, so that the page below does not move -->
      <p class="status" role="status">
        @if (hasEnded()) {
          {{ "poll.ended" | translate }}
        } @else if (hasFailed()) {
          {{ "poll.failed" | translate }}
          <button type="button" (click)="vote(choice()!)">{{ "poll.retry" | translate }}</button>
        } @else {
          {{ (!choice() ? "poll.hint" : percents() === null ? "poll.few" : "poll.voted") | translate }}
        }
      </p>
    </section>
  `,
  styleUrl: './poll.component.scss',
})
export class PollComponent implements OnInit {
  readonly section = input.required<SectionView>();

  private readonly feedback = inject(FeedbackService);
  protected readonly choice = signal<string | undefined>(undefined);
  /** Null while there are too few votes */
  protected readonly percents = signal<Map<string, number> | null | undefined>(undefined);
  protected readonly hasEnded = signal(false);
  protected readonly hasFailed = signal(false);
  private request?: Subscription;

  ngOnInit(): void {
    const { id, apps } = this.section();
    const saved = apps.find(({ app }) => app.slug === recall(KEY)?.[id])?.app.slug;
    if (!saved) return;
    this.choice.set(saved);
    this.show(this.feedback.pollResult(id));
  }

  protected vote(slug: string): void {
    const { id } = this.section();
    this.choice.set(slug);
    this.show(this.feedback.vote(id, slug).pipe(tap(() => remember(KEY, { ...recall(KEY), [id]: slug }))));
  }

  private show(result$: Observable<PollResult>): void {
    this.request?.unsubscribe(); // only the last answer counts
    this.hasFailed.set(false);
    // A malformed answer throws in the map, and counts as a failure
    this.request = result$
      .pipe(map(({ total, options }) => (total < MIN_VOTES ? null : new Map(options.map(({ app, percent }) => [app, percent])))))
      .subscribe({
        next: (percents) => this.percents.set(percents),
        error: ({ status }) => (status === 404 ? this.hasEnded : this.hasFailed).set(true),
      });
  }
}
