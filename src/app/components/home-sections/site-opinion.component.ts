import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { FeedbackService } from '../../services/feedback.service';
import type { Lang } from '../../services/home.service';
import { recall, remember } from '../../services/memory';

/** When this browser last answered */
const KEY = 'qad-site-answer';
const PAUSE_MS = 30 * 24 * 3600 * 1000;

export function isOpinionDue(): boolean {
  return !(Date.now() - recall(KEY) < PAUSE_MS);
}

/** "Did you find what you need?", asked at the end of the home */
@Component({
  selector: 'app-site-opinion',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="box" role="group" aria-labelledby="site-opinion" aria-live="polite">
      <p class="about">{{ "opinion.about" | translate }}</p>
      @switch (step()) {
        @case ("ask") {
          <p class="question" id="site-opinion">{{ "opinion.question" | translate }}</p>
          <div class="answers">
            <button type="button" [class.picked]="isSending()" (click)="answer(true)">{{ "opinion.yes" | translate }}</button>
            <button type="button" (click)="askWhy()">{{ "opinion.notYet" | translate }}</button>
          </div>
        }
        @case ("why") {
          <p class="question" id="site-opinion" tabindex="-1" #why>{{ "opinion.why" | translate }}</p>
          <div class="reasons">
            @for (reason of reasons; track reason) {
              <button type="button" [attr.aria-pressed]="picked().includes(reason)" (click)="pick(reason)">
                {{ "opinion.reasons." + reason | translate }}
              </button>
            }
          </div>
          <button type="button" class="send" [class.busy]="isSending()" (click)="answer(false)">{{ "opinion.send" | translate }}</button>
          <a [routerLink]="['/', lang(), 'contact-us']">{{ "opinion.suggest" | translate }}</a>
        }
        @default {
          <p class="question" id="site-opinion">{{ "opinion.thanks" | translate }}</p>
        }
      }
      @if (hasFailed()) {
        <p class="failure">
          {{ "opinion.failed" | translate }}
          <button type="button" (click)="answer(step() === 'ask')">{{ "opinion.retry" | translate }}</button>
        </p>
      }
    </div>
  `,
  styleUrl: './site-opinion.component.scss',
})
export class SiteOpinionComponent {
  readonly lang = input.required<Lang>();

  private readonly feedback = inject(FeedbackService);
  protected readonly reasons = ['missing_app', 'missing_info', 'hard_to_use', 'my_language'];
  protected readonly picked = signal<string[]>([]);
  protected readonly step = signal<'ask' | 'why' | 'thanks'>('ask');
  protected readonly isSending = signal(false);
  protected readonly hasFailed = signal(false);
  private withoutReasons?: Subscription;
  private readonly why = viewChild<ElementRef<HTMLElement>>('why');

  constructor() {
    // The button that had the focus is gone
    afterRenderEffect(() => this.why()?.nativeElement.focus({ preventScroll: true }));
  }

  /** Sent at once, for who leaves without a reason; the answer with the reasons replaces it */
  protected askWhy(): void {
    this.step.set('why');
    this.hasFailed.set(false);
    this.withoutReasons = this.send(false).subscribe({ next: () => this.answered(), error: () => undefined });
  }

  protected pick(reason: string): void {
    this.picked.update((picked) => (picked.includes(reason) ? picked.filter((other) => other !== reason) : [...picked, reason]));
  }

  protected answer(found: boolean): void {
    if (this.isSending()) return;
    this.withoutReasons?.unsubscribe(); // it must not arrive after this one
    this.isSending.set(true);
    this.hasFailed.set(false);
    this.send(found).subscribe({
      next: () => {
        this.answered();
        this.step.set('thanks');
      },
      error: () => {
        this.isSending.set(false);
        this.hasFailed.set(true);
      },
    });
  }

  private send(found: boolean) {
    return this.feedback.answerSite(found, this.picked(), this.lang());
  }

  private answered(): void {
    remember(KEY, Date.now());
  }
}
