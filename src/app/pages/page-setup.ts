import { ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { SeoService } from '../services/seo.service';

/** Where each address was scrolled to when it was left */
const leftAt = new Map<string, number>();

/**
 * Sets the title and the description of a page from its block of texts. Opens it, and each of its steps, at the top
 * with the focus on the heading, where a screen reader goes on; Back returns to the place that was left.
 */
export function setUpPage(name: 'choose' | 'bag' | 'articles'): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const router = inject(Router);

  inject(SeoService).setPage(name);

  router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
    if (event instanceof NavigationStart) leftAt.set(router.url, window.scrollY);
    if (event instanceof NavigationEnd) {
      const isBack = router.getCurrentNavigation()?.trigger === 'popstate';
      // After the page has drawn its new content
      setTimeout(() => {
        window.scrollTo(0, (isBack && leftAt.get(router.url)) || 0);
        if (event.id > 1) host.querySelector('h1')?.focus({ preventScroll: true });
      });
    }
  });
}
