import { Injectable, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { forkJoin, map } from 'rxjs';
import { ApiService } from './api.service';
import { Lang, viewApp } from './home.service';

/** The apps and the categories for "help me choose" and "my bag" */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly api = inject(ApiService);
  readonly lang = inject(TranslateService).currentLang as Lang;

  /** Both are empty until they are here */
  readonly apps = toSignal(
    this.api.apps$.pipe(map((apps) => apps.map((app) => viewApp(this.api.formatAppForDisplay(app), this.lang)))),
    { requireSync: true },
  );
  readonly categories = toSignal(this.api.categories$, { requireSync: true });
  readonly hasFailed = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.hasFailed.set(false);
    // Both answer with an empty list when they fail
    forkJoin([this.api.getApps(), this.api.getCategories()]).subscribe(([{ results }, categories]) =>
      this.hasFailed.set(!results.length || !categories.length),
    );
  }
}
