import { Component, ElementRef, ViewChild, ViewEncapsulation } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import type { LatLngBoundsLiteral, LatLngTuple } from 'leaflet';

const KAABA: LatLngTuple = [21.42251, 39.8262];
// Al-Masjid Al-Haram with its expansions and courtyards
const HARAM_BOUNDS: LatLngBoundsLiteral = [
  [21.418, 39.8195],
  [21.429, 39.831],
];

@Component({
  selector: 'app-haram-map',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule],
  templateUrl: './haram-map.component.html',
  styleUrls: ['../../../../node_modules/leaflet/dist/leaflet.css', './haram-map.component.scss'],
  // Leaflet creates its own elements, which scoped styles would not reach
  encapsulation: ViewEncapsulation.None,
})
export class HaramMapComponent {
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('mapEl') private mapEl!: ElementRef<HTMLElement>;
  private hasMap = false;

  async open(): Promise<void> {
    this.dialog.nativeElement.showModal();
    if (this.hasMap) return;

    const { default: L } = await import('leaflet');
    if (this.hasMap) return;
    this.hasMap = true;

    const map = L.map(this.mapEl.nativeElement, {
      maxBounds: HARAM_BOUNDS,
      maxBoundsViscosity: 1,
      maxZoom: 19,
    });
    map.attributionControl.setPrefix(false);
    // Smallest zoom at which the view still shows nothing outside the Haram
    const minZoom = map.getBoundsZoom(HARAM_BOUNDS, true);
    map.setMinZoom(minZoom).setView(KAABA, minZoom);
    // shortcut: OSM's public tiles have no uptime guarantee, use a paid tile provider if map traffic grows
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
  }

  closeOnBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog.nativeElement) this.dialog.nativeElement.close();
  }
}
