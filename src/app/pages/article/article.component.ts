import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { map } from 'rxjs';
import { ArticleBylineComponent } from '../../components/article-card/article-byline.component';
import { ArticleCardComponent } from '../../components/article-card/article-card.component';
import { RichTextComponent } from '../../components/rich-text/rich-text.component';
import { Article, ArticlePart, ArticleService } from '../../services/article.service';
import { CatalogService } from '../../services/catalog.service';
import { recall, remember } from '../../services/memory';
import { SeoService } from '../../services/seo.service';
import { setUpPage } from '../page-setup';

const MORE = 2;
/** Emergency, ambulance, civil defence and police in Saudi Arabia */
const URGENT_NUMBERS = ['911', '997', '998', '999'];

/** One article: its parts are in the order and of the types that the admin gives them */
@Component({
  selector: 'app-article',
  standalone: true,
  imports: [RouterLink, TranslateModule, ArticleBylineComponent, ArticleCardComponent, RichTextComponent],
  templateUrl: './article.component.html',
  styleUrls: ['../article-page.scss', './article.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleComponent {
  private readonly service = inject(ArticleService);
  private readonly catalog = inject(CatalogService);
  private readonly seo = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly preview = this.route.snapshot.queryParamMap.get('preview');
  private readonly slug = toSignal(this.route.paramMap.pipe(map((params) => params.get('slug')!)), { requireSync: true });

  protected readonly urgent = URGENT_NUMBERS;
  protected readonly article = signal<Article | null>(null);
  /** From the list, what stands above the parts is there before them */
  protected readonly head = computed(() => this.article() ?? this.service.articles()?.find(({ slug }) => slug === this.slug()) ?? null);
  protected readonly reviewer = computed(() => this.article()?.reviewer ?? '');
  protected readonly problem = signal<'missing' | 'failed' | null>(null);
  /** The next ones in the list, and from its start again after the last */
  protected readonly more = computed(() => {
    const all = this.service.articles() ?? [];
    const place = all.findIndex(({ slug }) => slug === this.slug());
    return [...all.slice(place + 1), ...all.slice(0, Math.max(place, 0))].slice(0, MORE);
  });
  /** The lines of the checklists that this reader has ticked */
  private readonly ticked = signal<string[]>([]);

  constructor() {
    setUpPage('articles');
    effect(() => this.load(this.slug()));
    if (!this.service.articles()) this.service.load(this.preview).subscribe({ error: () => undefined }); // only "read also" needs it
  }

  protected load(slug = this.slug()): void {
    this.article.set(this.service.opened.get(slug) ?? null);
    this.problem.set(null);
    const kept = recall(this.ticksKey);
    this.ticked.set(Array.isArray(kept) ? kept : []);
    this.service.get(slug, this.preview).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (article) => {
        if (slug !== this.slug()) return; // the reader has gone on to another
        this.article.set(article);
        this.seo.setPage('article', { title: article.title, summary: article.summary });
        this.seo.addStructuredData({
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: article.title,
          description: article.summary,
          image: article.image || undefined,
          datePublished: article.date ?? undefined,
          inLanguage: 'ar',
          mainEntityOfPage: `https://hajapps.org/ar/articles/${article.slug}`,
          author: { '@type': 'Organization', name: 'قاصد', url: 'https://hajapps.org' },
          publisher: { '@type': 'Organization', name: 'قاصد', url: 'https://hajapps.org' },
        });
      },
      error: ({ status }) => {
        if (slug !== this.slug()) return;
        if (status === 404) this.problem.set('missing');
        else if (!this.article()) this.problem.set('failed');
      },
    });
  }

  /** The apps of a part, without those that have left the directory */
  protected appsOf({ rows }: ArticlePart) {
    return rows.flatMap(([slug, why]) => {
      const item = this.catalog.apps().find(({ app }) => app.slug === slug);
      return item ? [{ ...item, description: why || item.description }] : [];
    });
  }

  protected isTicked(line: string): boolean {
    return this.ticked().includes(line);
  }

  protected tick(line: string): void {
    this.ticked.update((lines) => (lines.includes(line) ? lines.filter((other) => other !== line) : [...lines, line]));
    remember(this.ticksKey, this.ticked());
  }

  private get ticksKey(): string {
    return `qad-checklist-${this.slug()}`;
  }
}
