import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AppView, Lang } from '../../services/home.service';
import { RatingMarkComponent } from '../app-rating/rating-mark.component';

/** One app as a row in a list of chats; what stands in it comes after the texts */
@Component({
  selector: 'li[appRow]',
  standalone: true,
  imports: [RouterLink, RatingMarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a [routerLink]="['/', lang(), 'app', item().app.slug]">
      @if (item().app.applicationIcon; as icon) {
        <img alt="" width="56" height="56" loading="lazy" decoding="async" [src]="icon" />
      }
      <span class="text">
        <strong>{{ item().name }}</strong>
        <span [class.note]="note()">{{ note() || item().description }}</span>
        @if (!note()) {
          <app-rating-mark [app]="item().app" />
        }
      </span>
    </a>
    <ng-content />
  `,
  styleUrl: './app-row.component.scss',
})
export class AppRowComponent {
  readonly item = input.required<AppView>();
  readonly lang = input.required<Lang>();
  /** Instead of the description, and shown whole */
  readonly note = input<string>();
}
