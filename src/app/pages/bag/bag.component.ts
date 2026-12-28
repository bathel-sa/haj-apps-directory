import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AppRowComponent } from '../../components/app-row/app-row.component';
import { BagService } from '../../services/bag.service';
import { CatalogService } from '../../services/catalog.service';
import { setUpPage } from '../page-setup';

/** The apps a visitor keeps, or with `?apps=` in the address the ones somebody shared */
@Component({
  selector: 'app-bag',
  standalone: true,
  imports: [RouterLink, TranslateModule, AppRowComponent],
  templateUrl: './bag.component.html',
  styleUrls: ['../column-page.scss', './bag.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BagComponent {
  protected readonly catalog = inject(CatalogService);
  protected readonly bag = inject(BagService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  protected readonly lang = this.catalog.lang;

  private readonly address = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  /** The slugs that somebody shared, or null on the visitor's own bag */
  protected readonly shared = computed(() => this.address().get('apps')?.split(',') ?? null);

  /** What is taken out keeps its place until the page is left, so that it can be put back */
  private readonly shown = linkedSignal<string[], string[]>({
    source: this.bag.slugs,
    computation: (slugs, previous) => [...new Set([...(previous?.value ?? []), ...slugs])],
  });
  protected readonly items = computed(() =>
    [...new Set(this.shared() ?? this.shown())].flatMap((slug) => this.catalog.apps().find(({ app }) => app.slug === slug) ?? []),
  );
  private readonly slugs = computed(() => this.items().map(({ app }) => app.slug).filter((slug) => this.bag.has(slug)));
  protected readonly count = computed(() => this.slugs().length);

  /** The link, when it could be neither shared nor copied */
  protected readonly link = signal('');
  protected readonly isCopied = signal(false);

  constructor() {
    setUpPage('bag');
    const meta = inject(Meta);
    const robots = meta.getTag('name="robots"')?.content ?? 'index, follow';
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.updateTag({ name: 'robots', content: robots }));
  }

  /** Takes an app out, or puts it back where it was */
  protected toggle(slug: string): void {
    this.bag.set(this.shown().filter((other) => this.bag.has(other) !== (other === slug)));
    this.isCopied.set(false);
    this.link.set('');
  }

  protected save(): void {
    this.bag.set([...this.bag.slugs(), ...this.items().map(({ app }) => app.slug)]);
    this.router.navigate(['/', this.lang, 'bag'], { replaceUrl: true }); // Back would only offer to save again
  }

  protected async share(): Promise<void> {
    const url = `${location.origin}/${this.lang}/bag?apps=${this.slugs().join()}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: this.translate.instant('bag.shareTitle'), url });
      } else {
        await navigator.clipboard.writeText(url);
        this.isCopied.set(true);
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') this.link.set(url);
    }
  }
}
