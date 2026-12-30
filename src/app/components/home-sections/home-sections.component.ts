import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Location, NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import type { QuranApp } from '../../services/app.service';
import { BagService } from '../../services/bag.service';
import { HomeService, Lang, appsCountKey, resolveSections } from '../../services/home.service';
import { HaramMapService } from '../haram-map/haram-map.component';
import { LiveSheetService } from '../live-sheet/live-sheet.component';
import { ArticlesRowComponent } from './articles-row.component';
import { BannerComponent } from './banner.component';
import { PollComponent } from './poll.component';
import { SectionRowComponent } from './section-row.component';
import { SectionSheetComponent } from './section-sheet.component';
import { SiteOpinionComponent, isOpinionDue } from './site-opinion.component';

/** The home as the admin arranges it: a large banner, rows of covers, articles, shortcut cards, experts and polls. */
@Component({
  selector: 'app-home-sections',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TranslateModule,
    LucideAngularModule,
    ArticlesRowComponent,
    BannerComponent,
    PollComponent,
    SectionRowComponent,
    SectionSheetComponent,
    SiteOpinionComponent,
  ],
  templateUrl: './home-sections.component.html',
  styleUrls: ['./home-sections.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSectionsComponent {
  readonly apps = input.required<QuranApp[]>();
  readonly lang = input.required<Lang>();

  private readonly bag = inject(BagService);
  private readonly home = inject(HomeService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly liveSheet = inject(LiveSheetService);
  private readonly haramMap = inject(HaramMapService);

  protected readonly sections = computed(() => {
    const sections = this.home.sections();
    return sections && resolveSections(sections, this.apps(), this.lang());
  });

  /** "Help me choose" and "my bag" come after it, or first without one */
  protected readonly spotlight = computed(() => this.sections()?.find(({ type }) => type === 'spotlight'));
  protected readonly bagCount = computed(() => {
    const apps = this.apps();
    return this.bag.slugs().filter((slug) => !apps.length || apps.some((app) => app.slug === slug)).length;
  });
  protected readonly bagCountKey = computed(() => appsCountKey(this.bagCount(), this.lang()));
  /** Decided once, so that the thanks stay on the screen */
  protected readonly asksOpinion = isOpinionDue();

  private readonly address = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  /** The category also names its section, so links shared from the fallback stay valid */
  protected readonly openSection = computed(() => {
    const id = this.address().get('section');
    if (!id) return undefined;
    return this.sections()?.find(
      (section) => ['category', 'collection', 'auto', 'expert'].includes(section.type) && (section.id === id || section.category === id),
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
