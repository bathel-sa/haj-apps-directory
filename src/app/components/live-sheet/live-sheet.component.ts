import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { MakkahPrayersService } from '../prayer-hero/makkah-prayers.service';

const LAST_KNOWN_ID = 'IsJTAdC3-Jw';
const CLOSE_AFTER_PX = 110;

@Injectable({ providedIn: 'root' })
export class LiveSheetService {
  readonly isOpen = signal(false);
}

/** The live broadcast from Al-Masjid Al-Haram, in a sheet that slides up over the page. */
@Component({
  selector: 'app-live-sheet',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './live-sheet.component.html',
  styleUrls: ['./live-sheet.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveSheetComponent {
  readonly lang = input.required<string>();
  protected readonly url = signal<SafeResourceUrl | null>(null);
  protected readonly isClosing = signal(false);

  private readonly sheet = inject(LiveSheetService);
  private readonly prayers = inject(MakkahPrayersService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private dragFrom: number | null = null;

  protected readonly countdown = this.prayers.countdown;
  protected readonly people = computed(() => {
    const { key, dayNumber } = this.countdown();
    return this.prayers.people(key, dayNumber, this.lang());
  });

  constructor() {
    const sanitizer = inject(DomSanitizer);
    afterNextRender(async () => {
      this.dialog().nativeElement.showModal();
      const id: unknown = await fetch('/makkah-live')
        .then((response) => response.json())
        .then((live) => live.id)
        .catch(() => null);
      const video = typeof id === 'string' && /^[\w-]{11}$/.test(id) ? id : LAST_KNOWN_ID;
      this.url.set(
        sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${video}?autoplay=1&playsinline=1&rel=0`),
      );
    });
  }

  protected close(event?: Event): void {
    event?.preventDefault();
    this.isClosing.set(true);
  }

  protected onClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }

  protected onAnimationEnd(event: AnimationEvent): void {
    if (this.isClosing() && event.target === this.dialog().nativeElement) this.onClosed();
  }

  protected onClosed(): void {
    this.sheet.isOpen.set(false);
  }

  protected onDragStart(event: PointerEvent): void {
    if ((event.target as HTMLElement).closest('button')) return;
    this.dragFrom = event.clientY;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected onDrag(event: PointerEvent): void {
    if (this.dragFrom === null) return;
    this.moveBy(Math.max(0, event.clientY - this.dragFrom));
  }

  protected onDragEnd(event: PointerEvent): void {
    if (this.dragFrom === null) return;
    const distance = event.clientY - this.dragFrom;
    this.dragFrom = null;
    if (distance > CLOSE_AFTER_PX) this.close();
    else this.moveBy(0);
  }

  private moveBy(px: number): void {
    this.dialog().nativeElement.style.setProperty('--drag', `${px}px`);
  }
}
