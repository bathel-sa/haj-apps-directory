import type { QuranApp } from '../../services/app.service';

/** As the server orders them: this many ratings at the mean of all are added to each app, so that 5 ratings do not beat 500 */
const PRIOR_RATINGS = 20;

export function topRatedFirst(apps: QuranApp[]): (a: QuranApp, b: QuranApp) => number {
  let stars = 0;
  let count = 0;
  for (const { Apps_Avg_Rating: average, Review_Count: ratings = 0 } of apps) {
    stars += average * ratings;
    count += ratings;
  }
  const score = ({ Apps_Avg_Rating: average, Review_Count: ratings }: QuranApp) =>
    ratings ? ((PRIOR_RATINGS * stars) / count + average * ratings) / (PRIOR_RATINGS + ratings) : 0;
  return (a, b) => score(b) - score(a);
}
