import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import type { BannerView, Lang, SectionView } from '../../services/home.service';
import { AppCoverComponent } from '../app-cover/app-cover.component';

const TURN_SECONDS = 7;

/** The large banner: the app of the week and advertisements, which take turns when there is more than one. */
@Component({
  selector: 'app-banner',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, TranslateModule, LucideAngularModule, AppCoverComponent],
  templateUrl: './banner.component.html',
  styleUrl: './banner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BannerComponent {
  readonly section = input.required<SectionView>();
  readonly lang = input.required<Lang>();
  /** The live broadcast or the map, which open over the page */
  readonly overlay = output<string>();

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly items = viewChildren<ElementRef<HTMLElement>>('item');
  protected readonly isMany = computed(() => this.section().slides.length > 1);
  protected readonly current = signal(0);
  protected readonly isPaused = signal(matchMedia('(prefers-reduced-motion: reduce)').matches);
  protected readonly broken = signal<BannerView[]>([]);

  constructor() {
    afterRenderEffect((onCleanup) => {
      const items = this.items().map((item) => item.nativeElement);
      const observer = new IntersectionObserver(
        (entries) => {
          const shown = entries.find((entry) => entry.isIntersecting);
          if (shown) this.current.set(items.indexOf(shown.target as HTMLElement));
        },
        { root: this.list().nativeElement, threshold: 0.6 },
      );
      items.forEach((item) => observer.observe(item));
      onCleanup(() => observer.disconnect());
    });

    effect((onCleanup) => {
      const next = (this.current() + 1) % this.section().slides.length;
      if (!this.isMany() || this.isPaused()) return;
      let seconds = 0;
      const timer = setInterval(() => {
        seconds = this.isWatched() ? seconds + 1 : 0;
        if (seconds === TURN_SECONDS) this.show(next);
      }, 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  /** Its middle is on the screen with nothing over it, and neither the mouse nor the keyboard is using it */
  private isWatched(): boolean {
    const list = this.list().nativeElement;
    const { left, top, width, height } = list.getBoundingClientRect();
    return (
      !document.hidden &&
      list.contains(document.elementFromPoint(left + width / 2, top + height / 2)) &&
      // A finger leaves :hover behind it
      !(matchMedia('(hover: hover)').matches && list.matches(':hover')) &&
      !list.parentElement!.querySelector(':focus-visible')
    );
  }

  protected show(index: number): void {
    const list = this.list().nativeElement;
    // Not scrollIntoView: it would also move the page
    list.scrollBy({ left: this.items()[index].nativeElement.getBoundingClientRect().left - list.getBoundingClientRect().left });
  }
}
