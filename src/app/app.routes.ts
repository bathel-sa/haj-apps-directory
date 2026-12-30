import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { RAMADAN_MODE } from './guards/ramadan-redirect.guard';

/** Matches /:lang, /:lang/apps (all the apps) and /:lang/:category */
function homeOrCategory(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length < 1 || segments.length > 2) return null;
  const [lang, category] = segments;
  return { consumed: segments, posParams: category ? { lang, category } : { lang } };
}

export const routes: Routes = [
  // Not left to the "not found" page: that one asks search engines to forget the address
  { path: '', pathMatch: 'full', redirectTo: 'ar' },

  // Specific routes MUST come before generic category route
  // Use exact path matching to prevent `:lang/:category` from matching developer routes
  {
    path: ':lang/developer/:developer',
    data: { title: 'Developer' },
    loadComponent: () => {
      console.log('⭐ Loading developer component');
      return import('./pages/developer/developer.component').then(m => {
        console.log('⭐ Developer component loaded successfully');
        return m.DeveloperComponent;
      }).catch(err => {
        console.error('❌ Failed to load developer component:', err);
        throw err;
      });
    }
  },
  {
    path: ':lang/app/:id',
    data: { title: 'App Detail' },
    loadComponent: () => import('./pages/app-detail/app-detail.component').then(m => m.AppDetailComponent)
  },
  {
    path: ':lang/request',
    data: { title: 'Request Form' },
    loadComponent: () => import('./pages/request-form/request-form.component').then(m => m.RequestFormComponent)
  },
  {
    path: ':lang/about-us',
    data: { title: 'About Us' },
    loadComponent: () => import('./pages/about-us/about-us.component').then(m => m.AboutUsComponent)
  },
  {
    path: ':lang/mushaf',
    data: { title: 'Mushaf' },
    loadComponent: () => import('./pages/mushaf/mushaf.component').then(m => m.MushafComponent)
  },
  {
    path: ':lang/hajj-umrah',
    data: { title: 'Hajj and Umrah' },
    loadComponent: () => import('./pages/hajj-umrah/hajj-umrah.component').then(m => m.HajjUmrahComponent)
  },
  // The articles are in Arabic alone: another language chosen there leads to its home page
  {
    path: 'ar/articles',
    data: { title: 'Articles' },
    loadComponent: () => import('./pages/articles/articles.component').then(m => m.ArticlesComponent)
  },
  {
    path: 'ar/articles/:slug',
    data: { title: 'Article' },
    loadComponent: () => import('./pages/article/article.component').then(m => m.ArticleComponent)
  },
  { path: ':lang/articles', pathMatch: 'full', redirectTo: ':lang' },
  { path: ':lang/articles/:slug', redirectTo: ':lang' },
  {
    path: ':lang/choose',
    data: { title: 'Help me choose', hideMap: true },
    loadComponent: () => import('./pages/choose/choose.component').then(m => m.ChooseComponent)
  },
  {
    path: ':lang/bag',
    data: { title: 'My bag', hideMap: true },
    loadComponent: () => import('./pages/bag/bag.component').then(m => m.BagComponent)
  },
  {
    path: ':lang/contact-us',
    data: { title: 'Contact Us' },
    loadComponent: () => import('./pages/contact-us/contact-us.component').then(m => m.ContactUsComponent)
  },
  {
    path: ':lang/privacy',
    data: { title: 'Privacy' },
    loadComponent: () => import('./pages/privacy/privacy.component').then(m => m.PrivacyComponent)
  },
  /*
  {
    path: ':lang/submit-app',
    data: { title: 'Submit App' },
    loadComponent: () => import('./pages/submit-app/submit-app.component').then(m => m.SubmitAppComponent)
  },
  {
    path: ':lang/track-submission',
    data: { title: 'Track Submission' },
    loadComponent: () => import('./pages/track-submission/track-submission.component').then(m => m.TrackSubmissionComponent)
  },
  */
  {
    path: ':lang/search-comparison',
    data: { title: 'Search Comparison', hideChrome: true },
    loadComponent: () => import('./pages/search-comparison/search-comparison.component').then(m => m.SearchComparisonComponent)
  },
  {
    path: ':lang/ramadan',
    data: { title: 'Ramadan 1447' },
    loadComponent: () => import('./pages/ramadan/ramadan.component').then(m => m.RamadanComponent)
  },

  ...(RAMADAN_MODE
    ? [
        {
          path: ':lang',
          pathMatch: 'full' as const,
          data: { title: 'Home', hideLanguageToggle: true },
          loadComponent: () => import('./pages/ramadan/ramadan.component').then(m => m.RamadanComponent)
        }
      ]
    : []),

  // Home, all apps and category pages (must come AFTER all specific routes).
  // One route for them, so choosing a category filters the list without rebuilding the page.
  {
    matcher: homeOrCategory,
    data: { title: 'Home' },
    loadComponent: () => import('./pages/app-list/app-list.component').then(m => m.AppListComponent)
  },
  { path: '**', loadComponent: () => import('./pages/not-found/not-found.component').then(m => m.NotFoundComponent) }
];