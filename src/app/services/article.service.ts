import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../environments/environment';

/** An article in the list, as GET /api/articles/ sends it. The articles are in Arabic alone. */
export interface ArticleCard {
  slug: string;
  title: string;
  summary: string;
  image: string;
  /** The important place of the image, in percent from the left and from the top */
  focus: [number, number];
  /** 2026-12-29, or null in a draft */
  date: string | null;
}

export interface Article extends ArticleCard {
  reviewer: string;
  parts: ArticlePart[];
}

/** `rows` are [text], or two values in apps, calls, faq and sources. The texts hold the marks of rich-text.ts. */
export interface ArticlePart {
  type: string;
  title: string;
  rows: string[][];
  image: string;
}

@Injectable({ providedIn: 'root' })
export class ArticleService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/articles/`;

  /** The last list, so that Back draws the page at once. Null until it is here. */
  readonly articles = signal<ArticleCard[] | null>(null);
  /** The articles opened in this visit, for the same reason */
  readonly opened = new Map<string, Article>();

  /** `preview` is the token of the admin, which shows the drafts too */
  load(preview: string | null): Observable<ArticleCard[]> {
    return this.http.get<{ results: ArticleCard[] }>(this.url, { params: preview ? { preview } : {} }).pipe(
      map(({ results }) => results),
      tap((articles) => this.articles.set(articles)),
    );
  }

  get(slug: string, preview: string | null): Observable<Article> {
    return this.http
      .get<Article>(this.url + encodeURIComponent(slug), { params: preview ? { preview } : {} })
      .pipe(tap((article) => this.opened.set(slug, article)));
  }
}
