import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import { AppRowComponent } from '../../components/app-row/app-row.component';
import { BagButtonComponent } from '../../components/bag-button/bag-button.component';
import { BagService } from '../../services/bag.service';
import { CatalogService } from '../../services/catalog.service';
import { FeedbackService } from '../../services/feedback.service';
import { CATEGORY_ICONS } from '../../services/home.service';
import { setUpPage } from '../page-setup';
import { STAGES, Stage, UNSURE, suggest } from './app-stages';

interface Option {
  value: string;
  /** A text key, or the name of a category */
  label: string;
  /** What a tap adds to the address */
  params: Record<string, string>;
  icon?: string;
  /** Drawn here, since Lucide has no Kaaba */
  path?: string;
}

const PATHS: Record<string, string> = {
  prepare: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  makkah: 'm4 9 8-4 8 4v10H4zM4 12.5h16',
  mashair: 'M12 5 3 19h18zM12 5v14',
  madinah: 'M6 20v-7a6 6 0 0 1 12 0v7zM12 7V3M10 20v-4h4v4',
  home: 'm4 11 8-7 8 7v9H4zM10 20v-6h4v6',
  yes: 'm5 12.5 5 5 9-11',
  no: 'm6 6 12 12M18 6 6 18',
};

/** Three questions, then the apps that suit the answers. The answers are in the address, so Back goes one question back. */
@Component({
  selector: 'app-choose',
  standalone: true,
  imports: [RouterLink, TranslateModule, LucideAngularModule, AppRowComponent, BagButtonComponent],
  templateUrl: './choose.component.html',
  styleUrls: ['../column-page.scss', './choose.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChooseComponent {
  protected readonly catalog = inject(CatalogService);
  private readonly bag = inject(BagService);
  private readonly feedback = inject(FeedbackService);
  protected readonly lang = this.catalog.lang;
  protected readonly unsure = UNSURE;

  private readonly address = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  protected readonly isReady = computed(() => !!this.catalog.apps().length && !!this.catalog.categories().length);

  protected readonly questions = computed<{ param: string; options: Option[] }[]>(() => [
    {
      param: 'stage',
      options: STAGES.map((stage) => ({ value: stage, label: `choose.stages.${stage}`, params: { stage }, path: PATHS[stage] })),
    },
    {
      param: 'first',
      options: ['yes', 'no'].map((first) => ({ value: first, label: `choose.${first}`, params: { first }, path: PATHS[first] })),
    },
    {
      param: 'need',
      options: [
        ...this.catalog
          .categories()
          .filter(({ slug }) => this.catalog.apps().some(({ app }) => app.categories.includes(slug)))
          .map(({ slug, name_ar, name_en, name_ur }) => ({
            value: slug,
            label: (this.lang === 'en' ? name_en : this.lang === 'ur' && name_ur) || name_ar,
            params: { need: slug },
            icon: CATEGORY_ICONS[slug] ?? 'circle-help',
          })),
        { value: UNSURE, label: 'choose.unsure', params: { need: UNSURE }, icon: 'circle-help' },
      ],
    },
  ]);

  /** The first question without a valid answer; -1 when all have one */
  protected readonly step = computed(() =>
    this.questions().findIndex(({ param, options }) => {
      const answer = this.address().get(param);
      const isLoading = param === 'need' && !this.isReady();
      return isLoading ? !answer : !options.some(({ value }) => value === answer);
    }),
  );
  /** Takes the last answer out of the address */
  protected readonly withoutLast = computed(() => ({ [this.questions()[this.step() - 1]?.param]: null }));
  protected readonly answers = computed(() => ({
    stage: this.address().get('stage') as Stage,
    isFirstTime: this.address().get('first') === 'yes',
    need: this.address().get('need')!,
  }));
  protected readonly knowsNeed = computed(() => this.answers().need in CATEGORY_ICONS);
  protected readonly suggestions = computed(() =>
    suggest(this.catalog.apps(), this.answers()).map(({ item, reason }) => {
      const category = this.categoryName(item.app.categories[0]);
      // Without a reason the row shows the description of the app
      return { item, category, reason: reason === 'fromCategory' && !category ? '' : `choose.${reason}` };
    }),
  );
  protected readonly hasNoMatch = computed(
    () =>
      this.answers().need !== UNSURE &&
      !this.suggestions().some(({ item }) => item.app.categories.includes(this.answers().need)),
  );
  protected readonly bagCount = computed(() => this.catalog.apps().filter(({ app }) => this.bag.has(app.slug)).length);

  constructor() {
    setUpPage('choose');
  }

  protected categoryName(slug: string): string | undefined {
    return this.questions()[2].options.find(({ value }) => value === slug)?.label;
  }

  /** Counts a choice when its last question is answered here, not when a link to the result is opened */
  protected log(params: Record<string, string>): void {
    const [stage, first, need] = this.questions().map(
      ({ param, options }) => options.find(({ value }) => value === (params[param] ?? this.address().get(param)))?.value,
    );
    if (!stage || !first || !need) return;
    this.feedback
      .logChoice({ stage, need, first_time: first === 'yes', lang: this.lang })
      .subscribe({ error: () => undefined });
  }
}
