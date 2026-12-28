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
      <button type="button" class="wide" [class.in]="isIn" (click)="bag.toggle(slug())">
        {{ (isIn ? "bag.added" : "bag.add") | translate }}
      </button>
      @if (isIn) {
        <a [routerLink]="['/', lang, 'bag']">{{ "bag.open" | translate }}</a>
      }
    }
  `,
  styleUrl: './bag-button.component.scss',
})
export class BagButtonComponent {
  protected readonly bag = inject(BagService);
  protected readonly lang = inject(TranslateService).currentLang;
  readonly slug = input.required<string>();
  /** In a list of apps: a round + for the app with this name */
  readonly name = input<string>();
}
