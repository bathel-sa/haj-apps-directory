import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleCard } from '../../services/article.service';
import { ArticleBylineComponent } from './article-byline.component';

/** An article in a list: a small square image beside its words. The `lead` one is large. */
@Component({
  selector: 'app-article-card',
  standalone: true,
  imports: [RouterLink, ArticleBylineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.lead]': 'isLead()' },
  template: `
    <a routerLink="/ar/articles/{{ article().slug }}" queryParamsHandling="preserve">
      <span class="picture">
        @if (article().image; as image) {
          <img
            alt=""
            decoding="async"
            [src]="image"
            [attr.loading]="isLead() ? 'eager' : 'lazy'"
            [style.object-position]="article().focus[0] + '% ' + article().focus[1] + '%'"
          />
        }
      </span>
      <span class="words">
        <h2>{{ article().title }}</h2>
        <span class="summary">{{ article().summary }}</span>
        <app-article-byline [date]="article().date" />
      </span>
    </a>
  `,
  styleUrl: './article-card.component.scss',
})
export class ArticleCardComponent {
  readonly article = input.required<ArticleCard>();
  readonly isLead = input(false);
}
