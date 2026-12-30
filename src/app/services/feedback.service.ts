import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import type { Lang } from './home.service';

export const RATING_TAGS = ['easy', 'offline', 'my_language', 'elderly'] as const;
export type RatingTag = (typeof RATING_TAGS)[number];

export interface RatingSummary {
  count: number;
  /** Null until there are 5 ratings */
  average: number | null;
  /** Empty until there are 5 ratings */
  tags: { tag: RatingTag; percent: number }[];
}

export interface PollResult {
  total: number;
  options: { app: string; percent: number }[];
}

const DEVICE_KEY = 'qad-device';

/** Phones from before 2022 have no randomUUID, but their blob addresses end with one */
function randomId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const url = URL.createObjectURL(new Blob());
  URL.revokeObjectURL(url);
  return url.slice(-36);
}

/** What visitors tell us, without an account: ratings, votes and an opinion on the site */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/feedback`;
  /** For a private window, where nothing is saved */
  private unsavedDevice?: string;

  /** A random number, made with the first answer, so that a second answer replaces the first */
  private get device(): string {
    try {
      const saved = localStorage.getItem(DEVICE_KEY);
      if (saved) return saved;
      const device = randomId();
      localStorage.setItem(DEVICE_KEY, device);
      return device;
    } catch {
      return (this.unsavedDevice ??= randomId());
    }
  }

  ratings(slug: string): Observable<RatingSummary> {
    return this.http.get<RatingSummary>(`${this.url}/apps/${slug}/`);
  }

  rate(slug: string, stars: number, tags: RatingTag[], lang: Lang): Observable<RatingSummary> {
    return this.http.put<RatingSummary>(`${this.url}/apps/${slug}/`, { device: this.device, stars, tags, lang });
  }

  pollResult(sectionId: string): Observable<PollResult> {
    return this.http.get<PollResult>(`${this.url}/polls/${sectionId}/`);
  }

  vote(sectionId: string, slug: string): Observable<PollResult> {
    return this.http.put<PollResult>(`${this.url}/polls/${sectionId}/`, { device: this.device, app: slug });
  }

  answerSite(found: boolean, reasons: string[], lang: Lang): Observable<unknown> {
    return this.http.put(`${this.url}/site/`, { device: this.device, found, reasons, lang });
  }

  /** What visitors look for in "help me choose"; carries no device number */
  logChoice(choice: { stage: string; need: string; first_time: boolean; lang: Lang }): Observable<unknown> {
    return this.http.post(`${this.url}/choices/`, choice);
  }

  /** "Contact us"; carries no device number */
  send(message: { topic: string; text: string; contact: string; website: string; lang: Lang }): Observable<unknown> {
    return this.http.post(`${this.url}/messages/`, message);
  }

  /** Whether this browser has ever answered */
  get hasDevice(): boolean {
    try {
      return !!(this.unsavedDevice ?? localStorage.getItem(DEVICE_KEY));
    } catch {
      return false;
    }
  }

  /** Deletes every answer of this browser from the server, and its number */
  forget(): Observable<unknown> {
    return this.http
      .delete(`${this.url}/devices/${this.device}/`)
      .pipe(
        tap(() => {
          if (this.unsavedDevice) this.unsavedDevice = undefined;
          else localStorage.removeItem(DEVICE_KEY);
        }),
      );
  }
}
