import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

const DAY = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Who wrote an article and when, and who reviewed it */
@Component({
  selector: 'app-article-byline',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="mark" aria-hidden="true">
      <svg width="15" height="16" viewBox="0 0 24 26" fill="none" stroke="#dfc27d" stroke-width="4" stroke-linejoin="round"><path d="M12 3l9 5v10l-9 5-9-5V8z" /></svg>
    </span>
    <b>{{ "articles.author" | translate }}</b>
    @if (day(); as day) {
      <time [attr.datetime]="date()">{{ day }}</time>
    }
    @if (reviewer()) {
      <span class="reviewer">{{ "articles.reviewer" | translate: { name: reviewer() } }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 0 7px;
      align-items: center;
      font-size: 14.5px;
      line-height: 1.7;
    }

    time,
    .reviewer {
      color: var(--muted) !important;
    }

    b {
      color: var(--link) !important;
      font-weight: 700;
    }

    .mark {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      margin-inline-end: 2px;
      border-radius: 50%;
      background: #0d0b09;
      box-shadow: 0 0 0 1px var(--line);
    }

    .reviewer {
      flex-basis: 100%;
      padding-inline-start: 35px;
    }
  `,
})
export class ArticleBylineComponent {
  readonly date = input.required<string | null>();
  readonly reviewer = input('');
  protected readonly day = computed(() => (this.date() ? DAY.format(new Date(this.date()!)) : ''));
}
