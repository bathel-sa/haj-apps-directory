import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ArticleCardComponent } from '../../components/article-card/article-card.component';
import { ArticleService } from '../../services/article.service';
import { setUpPage } from '../page-setup';

/** All the articles, in the order of the admin: the first is large */
@Component({
  selector: 'app-articles',
  standalone: true,
  imports: [TranslateModule, ArticleCardComponent],
  templateUrl: './articles.component.html',
  styleUrls: ['../article-page.scss', './articles.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticlesComponent {
  private readonly service = inject(ArticleService);
  private readonly preview = inject(ActivatedRoute).snapshot.queryParamMap.get('preview');

  protected readonly articles = this.service.articles;
  protected readonly hasFailed = signal(false);

  constructor() {
    setUpPage('articles');
    this.load();
  }

  protected load(): void {
    this.hasFailed.set(false);
    this.service.load(this.preview).subscribe({ error: () => this.hasFailed.set(true) });
  }
}
