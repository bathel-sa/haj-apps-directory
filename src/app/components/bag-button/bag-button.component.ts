import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BagService } from '../../services/bag.service';

/** Puts an app into the bag, or takes it out */
@Component({
  selector: 'app-bag-button',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let isIn = bag.has(slug());
    @if (name(); as name) {
      <button
        type="button"
        class="round"
        [class.in]="isIn"
        [attr.aria-label]="'bag.addNamed' | translate: { name }"
        [attr.aria-pressed]="isIn"
        (click)="bag.toggle(slug())"
      >
        <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path [attr.d]="isIn ? 'm4 10.5 4 4 8-9' : 'M10 4v12M4 10h12'" />
        </svg>
      </button>
    } @else {
      @let action = (isIn ? "bag.added" : "bag.add") | translate;
      <button type="button" class="wide tool" [class.in]="isIn" [attr.aria-label]="action" (click)="bag.toggle(slug())">
        <svg class="short" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
          <path [attr.d]="isIn ? 'm8.5 13.5 2.5 2.5 4.5-5' : 'M12 10.5v6M9 13.5h6'" />
        </svg>
        <span class="long">{{ action }}</span>
        <span class="short">{{ "bag.title" | translate }}</span>
      </button>
      @if (isIn) {
        <a [routerLink]="['/', lang, 'bag']">{{ "bag.open" | translate }}</a>
      }
    }
  `,
  styleUrls: ['./bag-button.component.scss', '../icon-tool.scss'],
})
export class BagButtonComponent {
  protected readonly bag = inject(BagService);
  protected readonly lang = inject(TranslateService).currentLang;
  readonly slug = input.required<string>();
  /** In a list of apps: a round + for the app with this name */
  readonly name = input<string>();
}
