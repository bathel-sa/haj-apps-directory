import type { RatingTag } from '../../services/feedback.service';
import { forget, recall, remember } from '../../services/memory';

const KEY = 'qad-ratings';

export interface MyRating {
  stars: number;
  tags: RatingTag[];
}

/** What this browser answered before */
export function myRating(slug: string): MyRating | undefined {
  return recall(KEY)?.[slug];
}

export function rememberRating(slug: string, rating: MyRating): void {
  remember(KEY, { ...recall(KEY), [slug]: rating });
}

/** With the votes and the opinion on the site, which the home page remembers */
export function forgetMyAnswers(): void {
  for (const key of [KEY, 'qad-votes', 'qad-site-answer']) forget(key);
}
