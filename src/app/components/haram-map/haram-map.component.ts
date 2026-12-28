import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';

/** The official 3D map of the General Authority for the Two Holy Mosques; 3 is Al-Masjid Al-Haram */
const MAP = 'https://maps.alharamain.gov.sa/navQ/default-kiosk/3?lang=';

@Injectable({ providedIn: 'root' })
export class HaramMapService {
  readonly isOpen = signal(false);
}

@Component({
  selector: 'app-haram-map',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule],
  templateUrl: './haram-map.component.html',
  styleUrls: ['./haram-map.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HaramMapComponent {
  protected readonly map = inject(HaramMapService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly translate = inject(TranslateService);

  /** Only while the map is open: it is heavy, and a new language needs a new address */
  protected readonly url = computed(() =>
    this.map.isOpen() ? this.sanitizer.bypassSecurityTrustResourceUrl(MAP + this.translate.currentLang) : null,
  );

  constructor() {
    afterRenderEffect(() => {
      if (this.map.isOpen()) this.dialog().nativeElement.showModal();
    });
  }

  protected closeOnBackdrop(event: MouseEvent): void {
    const dialog = this.dialog().nativeElement;
    if (event.target === dialog) dialog.close();
  }
}
