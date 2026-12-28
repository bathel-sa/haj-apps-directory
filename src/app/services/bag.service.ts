import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { recall, remember } from './memory';

const KEY = 'qad-bag';

function saved(): string[] {
  const slugs = recall(KEY);
  return Array.isArray(slugs) ? slugs.filter((slug) => typeof slug === 'string') : [];
}

/** The apps a visitor keeps, on this device only */
@Injectable({ providedIn: 'root' })
export class BagService {
  private readonly current = signal(saved());
  /** In the order they were added; may hold an app that no longer exists */
  readonly slugs = this.current.asReadonly();

  constructor() {
    // Changed in another tab; without a key the whole storage was cleared
    inject(DOCUMENT).defaultView?.addEventListener('storage', ({ key }) => {
      if (key === KEY || key === null) this.current.set(saved());
    });
  }

  has(slug: string): boolean {
    return this.current().includes(slug);
  }

  set(slugs: string[]): void {
    this.current.set([...new Set(slugs)]);
    remember(KEY, this.current());
  }

  toggle(slug: string): void {
    this.set(this.has(slug) ? this.current().filter((other) => other !== slug) : [...this.current(), slug]);
  }
}
