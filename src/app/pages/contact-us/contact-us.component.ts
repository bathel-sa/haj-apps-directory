import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, signal } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeedbackService } from '../../services/feedback.service';
import type { Lang } from '../../services/home.service';
import { SeoService } from '../../services/seo.service';

/** One form for everything a visitor wants to tell us; the messages are read in the admin */
@Component({
  selector: 'app-contact-us',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './contact-us.component.html',
  styleUrls: ['../column-page.scss', './contact-us.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactUsComponent {
  private readonly feedback = inject(FeedbackService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected readonly topics = ['app', 'mistake', 'problem', 'idea', 'partner', 'other'];
  protected readonly lang = inject(TranslateService).currentLang as Lang;
  protected readonly topic = signal('');
  protected readonly state = signal<'writing' | 'sending' | 'failed' | 'tooMany' | 'done'>('writing');

  constructor() {
    const translate = inject(TranslateService);
    const seo = inject(SeoService);
    seo.setPage('contact-us');
    const home = `https://hajapps.org/${this.lang}`;
    const breadcrumbs = [
      { name: translate.instant('header.home'), url: home },
      { name: translate.instant('contactUs.title'), url: `${home}/contact-us` },
    ];
    seo.addStructuredData([seo.generateBreadcrumbStructuredData(breadcrumbs)]);
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.state() === 'sending') return;
    const page = event.target as HTMLFormElement;
    const text = page.querySelector('textarea')!;
    text.value = text.value.trim();
    if (!page.reportValidity()) return; // only spaces
    this.state.set('sending');
    const form = new FormData(page);
    const value = (name: string) => String(form.get(name));
    this.feedback
      .send({ topic: value('topic'), text: value('text'), contact: value('contact'), website: value('website'), lang: this.lang })
      .subscribe({
        next: () => this.go('done'),
        error: ({ status }: HttpErrorResponse) => this.state.set(status === 429 ? 'tooMany' : 'failed'),
      });
  }

  /** The form and the thanks replace each other, so the focus goes to the new heading */
  protected go(state: 'done' | 'writing'): void {
    this.state.set(state);
    this.topic.set('');
    afterNextRender(() => this.host.querySelector('h1')?.focus(), { injector: this.injector });
  }
}
