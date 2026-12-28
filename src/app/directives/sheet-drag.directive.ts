import { Directive, ElementRef, inject, output } from '@angular/core';

const CLOSE_AFTER_PX = 110;

/** On the header of a sheet: the finger moves the whole <dialog> (its `--drag`), and far enough down asks to close it. */
@Directive({
  selector: 'header[appSheetDrag]',
  standalone: true,
  host: {
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'end($event)',
    '(pointercancel)': 'end($event)',
  },
})
export class SheetDragDirective {
  readonly draggedAway = output<void>();
  private readonly header = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private from: number | null = null;

  protected start(event: PointerEvent): void {
    if ((event.target as HTMLElement).closest('button')) return;
    this.from = event.clientY;
    this.header.setPointerCapture(event.pointerId);
  }

  protected move(event: PointerEvent): void {
    if (this.from === null) return;
    this.moveBy(Math.max(0, event.clientY - this.from));
  }

  protected end(event: PointerEvent): void {
    if (this.from === null) return;
    const distance = event.clientY - this.from;
    this.from = null;
    if (distance > CLOSE_AFTER_PX) this.draggedAway.emit();
    else this.moveBy(0);
  }

  private moveBy(px: number): void {
    this.header.closest('dialog')!.style.setProperty('--drag', `${px}px`);
  }
}
