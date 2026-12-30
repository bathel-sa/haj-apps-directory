import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import type { SectionView } from '../../services/home.service';

const SHOWN = 4;

/** The first articles of the list: a large one, and small ones beside it. The articles are in Arabic alone. */
@Component({
  selector: 'app-articles-row',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-labelledby]="'home-' + section().id">
      <header>
        <div class="titles">
          <h2 [id]="'home-' + section().id">{{ section().title }}</h2>
          <span class="count">{{ section().countKey | translate: { count: section().articles.length } }}</span>
          @if (section().subtitle; as subtitle) {
            <p>{{ subtitle }}</p>
          }
        </div>
        <a
          class="show-all"
          routerLink="/ar/articles"
          queryParamsHandling="preserve"
          [attr.aria-label]="('home.showAll' | translate) + ': ' + section().title"
          >{{ "home.showAll" | translate }}</a
        >
      </header>
      <ul>
        @for (article of shown(); track article.slug) {
          <li>
            <a class="card" routerLink="/ar/articles/{{ article.slug }}" queryParamsHandling="preserve">
              <span class="picture">
                @if (article.image; as image) {
                  <img
                    alt=""
                    loading="lazy"
                    decoding="async"
                    [src]="image"
                    [style.object-position]="article.focus[0] + '% ' + article.focus[1] + '%'"
                  />
                }
              </span>
              <span>
                <strong>{{ article.title }}</strong>
                <span class="summary">{{ article.summary }}</span>
              </span>
            </a>
          </li>
        }
      </ul>
    </section>
  `,
  styleUrls: ['./row-header.scss', './articles-row.component.scss'],
})
export class ArticlesRowComponent {
  readonly section = input.required<SectionView>();
  protected readonly shown = computed(() => this.section().articles.slice(0, SHOWN));
}
