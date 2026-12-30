import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ArticleCard } from '../../services/article.service';

/** Sends an article to others: one button, or with `isFull` the block that closes the article */
@Component({
  selector: 'app-article-share',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.full]': 'isFull()' },
  template: `
    @if (isFull()) {
      <h2>{{ "articles.shareTitle" | translate }}</h2>
      <a target="_blank" rel="noopener" [href]="whatsapp()">{{ "articles.whatsapp" | translate }}</a>
      <a target="_blank" rel="noopener" [href]="x()">{{ "articles.x" | translate }}</a>
    }
    <button type="button" (click)="share()">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path [attr.d]="hasSheet ? 'M12 15V4M8 7.5 12 3.5l4 4M5 12v7.5h14V12' : 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1'" />
      </svg>
      <span role="status">{{ (isCopied() ? "articles.copied" : hasSheet ? "articles.share" : "articles.copy") | translate }}</span>
    </button>
    @if (hasFailed()) {
      <p role="alert">{{ "articles.copyFailed" | translate }} <bdi>{{ url() }}</bdi></p>
    }
  `,
  styleUrl: './article-share.component.scss',
})
export class ArticleShareComponent {
  readonly article = input.required<ArticleCard>();
  readonly isFull = input(false);
  /** The sheet of the phone, with all its apps; without it the button copies the link */
  protected readonly hasSheet = !!navigator.share;
  protected readonly isCopied = signal(false);
  protected readonly hasFailed = signal(false);
  /** Not the address of this page, which in a preview holds the key to the drafts */
  protected readonly url = computed(() => `https://hajapps.org/ar/articles/${this.article().slug}`);
  protected readonly whatsapp = computed(() => `https://wa.me/?text=${encodeURIComponent(`${this.article().title}\n${this.url()}`)}`);
  protected readonly x = computed(
    () => `https://x.com/intent/post?text=${encodeURIComponent(this.article().title)}&url=${encodeURIComponent(this.url())}`,
  );

  protected async share(): Promise<void> {
    try {
      if (this.hasSheet) {
        await navigator.share({ title: this.article().title, url: this.url() });
      } else {
        await navigator.clipboard.writeText(this.url());
        this.isCopied.set(true);
        setTimeout(() => this.isCopied.set(false), 3000);
      }
    } catch (error) {
      this.hasFailed.set((error as Error).name !== 'AbortError'); // the reader closed the sheet
    }
  }
}
