import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import type { Lang, SectionView } from '../../services/home.service';
import { AppCoverComponent } from '../app-cover/app-cover.component';
import { RatingMarkComponent } from '../app-rating/rating-mark.component';

/** A heading and a row of covers to scroll sideways; without a section it draws the loading placeholder. */
@Component({
  selector: 'app-section-row',
  standalone: true,
  imports: [RouterLink, TranslateModule, LucideAngularModule, AppCoverComponent, RatingMarkComponent],
  templateUrl: './section-row.component.html',
  styleUrls: ['./row-header.scss', './section-row.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionRowComponent {
  /** How far each row was swiped when an app was opened, so that Back shows the same cards */
  private static readonly swipes = new Map<string, number>();

  readonly section = input<SectionView>();
  readonly lang = input.required<Lang>();

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly items = viewChildren<ElementRef<HTMLElement>>('item');
  protected readonly hasPrevious = signal(false);
  protected readonly hasNext = signal(false);

  constructor() {
    afterRenderEffect((onCleanup) => {
      const items = this.items().map((item) => item.nativeElement);
      if (!items.length) return;
      const list = this.list()!.nativeElement;
      list.scrollTo({ left: SectionRowComponent.swipes.get(this.section()!.id) ?? 0, behavior: 'instant' });
      const observer = new IntersectionObserver(
        (entries) => {
          for (const { target, intersectionRatio } of entries) {
            const isHidden = intersectionRatio < 0.98;
            if (target === items[0]) this.hasPrevious.set(isHidden);
            if (target === items.at(-1)) this.hasNext.set(isHidden);
          }
        },
        { root: list, threshold: 0.98 },
      );
      observer.observe(items[0]);
      observer.observe(items.at(-1)!);
      onCleanup(() => observer.disconnect());
    });
  }

  protected remember(): void {
    SectionRowComponent.swipes.set(this.section()!.id, this.list()!.nativeElement.scrollLeft);
  }

  protected scroll(steps: 1 | -1): void {
    const list = this.list()!.nativeElement;
    const forward = getComputedStyle(list).direction === 'rtl' ? -1 : 1;
    list.scrollBy({ left: steps * forward * list.clientWidth * 0.8 });
  }
}
