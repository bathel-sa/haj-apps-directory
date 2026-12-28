import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import type { QuranApp } from '../../services/app.service';

/** "★ 4.6" for an app with a public rating, and nothing for the others */
@Component({
  selector: 'app-rating-mark',
  standalone: true,
  imports: [DecimalPipe, TranslateModule],
  template: `
    @if (app().Review_Count) {
      @let average = app().Apps_Avg_Rating | number: '1.1-1';
      <span role="img" [attr.aria-label]="'rating.label' | translate: { average }">★ {{ average }}</span>
    }
  `,
  // themes.scss sets "color: inherit" on every element with a strong selector, hence !important
  styles: `
    :host {
      flex: none;
      color: #8a6414 !important;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.5;
      white-space: nowrap;
    }

    :host-context(.dark-theme) {
      color: #dfc27d !important;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatingMarkComponent {
  readonly app = input.required<QuranApp>();
}
