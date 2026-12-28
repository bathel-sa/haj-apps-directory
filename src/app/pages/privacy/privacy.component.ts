import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forgetMyAnswers } from '../../components/app-rating/ratings';
import { FeedbackService } from '../../services/feedback.service';
import type { Lang } from '../../services/home.service';
import { SeoService } from '../../services/seo.service';

/** What the site stores, and a button that deletes the answers of this browser */
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  templateUrl: './privacy.component.html',
  styleUrls: ['./privacy.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyComponent {
  private readonly feedback = inject(FeedbackService);
  private readonly injector = inject(Injector);
  private readonly focus = viewChild<ElementRef<HTMLElement>>('focus');

  protected readonly lang = inject(TranslateService).currentLang as Lang;
  protected readonly hasAnswers = this.feedback.hasDevice;
  protected readonly step = signal<'start' | 'asking' | 'deleting' | 'failed' | 'done'>('start');

  constructor() {
    const translate = inject(TranslateService);
    const title = translate.instant('privacy.pageTitle');
    const description = translate.instant('privacy.description');
    const meta = inject(Meta);
    const seo = inject(SeoService);
    inject(Title).setTitle(title);
    meta.updateTag({ name: 'description', content: description });
    meta.updateTag({ property: 'og:title', content: title });
    meta.updateTag({ property: 'og:description', content: description });
    const home = `https://hajapps.org/${this.lang}`;
    const breadcrumbs = [
      { name: translate.instant('header.home'), url: home },
      { name: translate.instant('privacy.title'), url: `${home}/privacy` },
    ];
    seo.addStructuredData([seo.generateBreadcrumbStructuredData(breadcrumbs, this.lang)]);
    afterNextRender(() => window.scrollTo(0, 0)); // the links to it stand far down their pages
  }

  /** The focus follows, because each step replaces the button that was pressed */
  protected go(step: ReturnType<typeof this.step>): void {
    this.step.set(step);
    afterNextRender(() => this.focus()?.nativeElement.focus(), { injector: this.injector });
  }

  protected forget(): void {
    if (this.step() === 'deleting') return;
    this.go('deleting');
    this.feedback.forget().subscribe({
      next: () => {
        forgetMyAnswers();
        this.go('done');
      },
      error: () => this.go('failed'),
    });
  }
}
