import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import type { QuranApp } from '../../services/app.service';
import { HomeService, Lang, resolveSections } from '../../services/home.service';
import { AppCoverComponent } from '../app-cover/app-cover.component';
import { HaramMapService } from '../haram-map/haram-map.component';
import { LiveSheetService } from '../live-sheet/live-sheet.component';
import { SectionRowComponent } from './section-row.component';
import { SectionSheetComponent } from './section-sheet.component';

/** The home as the admin arranges it: one highlighted app, rows of covers and shortcut cards. */
@Component({
  selector: 'app-home-sections',
  standalone: true,
  imports: [RouterLink, TranslateModule, LucideAngularModule, AppCoverComponent, SectionRowComponent, SectionSheetComponent],
  templateUrl: './home-sections.component.html',
  styleUrls: ['./home-sections.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSectionsComponent {
  readonly apps = input.required<QuranApp[]>();
  readonly lang = input.required<Lang>();

  private readonly home = inject(HomeService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly liveSheet = inject(LiveSheetService);
  private readonly haramMap = inject(HaramMapService);

  protected readonly sections = computed(() => {
    const sections = this.home.sections();
    return sections && resolveSections(sections, this.apps(), this.lang());
  });

  private readonly address = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  /** The category also names its section, so links shared from the fallback stay valid */
  protected readonly openSection = computed(() => {
    const id = this.address().get('section');
    if (!id) return undefined;
    return this.sections()?.find(
      (section) => ['category', 'collection', 'auto'].includes(section.type) && (section.id === id || section.category === id),
    );
  });

  protected openOverlay(target: string): void {
    (target === 'live' ? this.liveSheet : this.haramMap).isOpen.set(true);
  }

  protected closeSheet(): void {
    // Opened on this page: step back, so no step is added. Opened by a shared link: there is no step to go back to.
    if (history.state?.sheet) this.location.back();
    else this.router.navigate([], { queryParams: { section: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
