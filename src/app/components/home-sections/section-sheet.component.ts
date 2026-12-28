import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { SheetDragDirective } from '../../directives/sheet-drag.directive';
import type { Lang, SectionView } from '../../services/home.service';
import { topRatedFirst } from '../app-rating/top-rated';
import { AppRowComponent } from '../app-row/app-row.component';

type Sort = 'suggested' | 'rating' | 'newest' | 'name';

/** All the apps of a section, in a sheet that slides up. The address decides: it is open while there is a `section`. */
@Component({
  selector: 'app-section-sheet',
  standalone: true,
  imports: [TranslateModule, SheetDragDirective, AppRowComponent],
  templateUrl: './section-sheet.component.html',
  styleUrls: ['./section-sheet.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionSheetComponent {
  readonly section = input<SectionView>();
  readonly lang = input.required<Lang>();
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  /** Keeps the last section on the screen while the sheet slides down */
  protected readonly shown = linkedSignal<SectionView | undefined, SectionView | undefined>({
    source: this.section,
    computation: (section, previous) => section ?? previous?.value,
  });
  protected readonly isClosing = linkedSignal(() => !!this.shown() && !this.section());

  protected readonly sorts = computed<{ value: Sort; label: string }[]>(() => [
    { value: 'suggested', label: 'home.suggested' },
    ...(this.shown()?.apps.some(({ app }) => app.Review_Count) ? [{ value: 'rating' as const, label: 'rating.top' }] : []),
    { value: 'newest', label: 'appList.filter.newest' },
    { value: 'name', label: 'appList.filter.name' },
  ]);
  protected readonly sort = signal<Sort>('suggested');
  protected readonly sorted = computed(() => {
    const apps = this.shown()?.apps ?? [];
    switch (this.sort()) {
      case 'rating': {
        const compare = topRatedFirst(apps.map(({ app }) => app));
        return [...apps].sort((a, b) => compare(a.app, b.app));
      }
      case 'newest':
        return [...apps].sort((a, b) => (b.app.created_at || '').localeCompare(a.app.created_at || ''));
      case 'name':
        return [...apps].sort((a, b) => a.name.localeCompare(b.name, this.lang()));
      default:
        return apps;
    }
  });

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.shown() && !dialog.open) dialog.showModal();
    });
  }

  protected close(event?: Event): void {
    event?.preventDefault();
    if (this.isClosing()) return;
    this.isClosing.set(true);
    this.closed.emit();
  }

  protected onClick(event: MouseEvent): void {
    // The second click of a double click on "show all" lands here
    if (event.target === this.dialog().nativeElement && event.detail < 2) this.close();
  }

  protected onAnimationEnd(event: AnimationEvent): void {
    const dialog = this.dialog().nativeElement;
    if (this.isClosing() && event.target === dialog) dialog.close();
  }

  /** Also when the browser closes it by itself, on a second Escape */
  protected onClosed(): void {
    this.close();
    this.shown.set(undefined);
    this.sort.set('suggested');
    this.dialog().nativeElement.style.removeProperty('--drag');
  }
}
