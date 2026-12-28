import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';

/** The official 3D map of the General Authority for the Two Holy Mosques; 3 is Al-Masjid Al-Haram */
const MAP = 'https://maps.alharamain.gov.sa/navQ/default-kiosk/3?lang=';

@Component({
  selector: 'app-haram-map',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule],
  templateUrl: './haram-map.component.html',
  styleUrls: ['./haram-map.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HaramMapComponent {
  /** Only while the map is open: it is heavy, and a new language needs a new address */
  protected readonly url = signal<SafeResourceUrl | null>(null);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly translate = inject(TranslateService);

  protected open(): void {
    this.url.set(this.sanitizer.bypassSecurityTrustResourceUrl(MAP + this.translate.currentLang));
    this.dialog().nativeElement.showModal();
  }

  protected closeOnBackdrop(event: MouseEvent): void {
    const dialog = this.dialog().nativeElement;
    if (event.target === dialog) dialog.close();
  }
}
