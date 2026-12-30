import { AfterViewInit, Component, HostListener, Inject, OnInit, OnDestroy, PLATFORM_ID, inject } from "@angular/core";
import { isPlatformBrowser, CommonModule } from "@angular/common";
import { RouterOutlet, RouterLink, ActivatedRoute, Router, ActivatedRouteSnapshot, NavigationEnd } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { NzLayoutModule } from "ng-zorro-antd/layout";
import { NzButtonModule } from "ng-zorro-antd/button";
import { NzSpaceModule } from "ng-zorro-antd/space";
import { NzDividerModule } from "ng-zorro-antd/divider";
import { TranslateModule, TranslateService } from "@ngx-translate/core";
import { NzIconModule } from "ng-zorro-antd/icon";
import { LanguageService } from "./services/language.service";
import { ThemeService } from "./services/theme.service";
import { ThemeToggleComponent } from "./components/theme-toggle/theme-toggle.component";
import { PerformanceService } from "./services/performance.service";
import { Http2OptimizationService } from "./services/http2-optimization.service";
import { NavbarScrollService, NavbarSearchState } from "./services/navbar-scroll.service";
import { LinkService } from "./services/link.service";
import { Category } from "./services/api.service";
import { filter, Subject, takeUntil } from "rxjs";
import { LucideAngularModule, Menu, X, Globe, Home, Info, Mail, Users, PlusCircle, ExternalLink, ChevronRight, Search } from 'lucide-angular';
import { SafeHtmlPipe } from "./pipes/safe-html.pipe";
import { HaramMapComponent } from "./components/haram-map/haram-map.component";
import { LiveSheetComponent, LiveSheetService } from "./components/live-sheet/live-sheet.component";
import { environment } from "../environments/environment";


// Icons globally registered in main.ts

/** This year in Makkah, for the line of rights */
const hijriYear = (digits: string) =>
  new Intl.DateTimeFormat(`en-u-ca-islamic-umalqura-nu-${digits}`, { timeZone: "Asia/Riyadh", year: "numeric" })
    .formatToParts()
    .find(({ type }) => type === "year")!.value;

@Component({
  selector: "app-root",
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.scss"],
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    FormsModule,
    NzLayoutModule,
    NzButtonModule,
    NzSpaceModule,
    NzDividerModule,
    TranslateModule,
    NzIconModule,
    // ThemeToggleComponent,
    LucideAngularModule,
    SafeHtmlPipe,
    HaramMapComponent,
    LiveSheetComponent,
  ],
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  protected readonly liveSheet = inject(LiveSheetService);
  public isRtl: boolean;
  public isMobileMenuVisible = false;
  public currentLang: 'en' | 'ar' | 'ur' = 'en';
  public isLangDropdownOpen = false;

  // Hide header for internal tool pages
  public hideChrome = false;
  /** The function that writes the page, functions/[[path]].ts, says whether any are published */
  protected readonly hasArticles = isPlatformBrowser(this.platformId) && document.documentElement.hasAttribute('data-articles');
  /** Where its button would cover the buttons of a list */
  public hideMap = false;

  // Navbar compact mode with inline search
  public isNavbarCompact = false;
  public navbarSearchQuery = '';
  public navbarSearchType: 'traditional' | 'smart' = 'traditional';
  public navbarCategories: Category[] = [];
  public navbarSelectedCategory = 'all';
  public isNavbarSearching = false;
  public isCategoryDropdownOpen = false;
  public visibleChipsCount = 5;
  private destroy$ = new Subject<void>();
  private isFirstPage = true;

  constructor(
    @Inject(PLATFORM_ID) private readonly platformId: Object,
    private translate: TranslateService,
    private route: ActivatedRoute,
    private router: Router,
    private languageService: LanguageService,
    private themeService: ThemeService,
    private performanceService: PerformanceService,
    private http2Optimization: Http2OptimizationService,
    private navbarScrollService: NavbarScrollService,
    private linkService: LinkService
  ) {
    // Icons are globally registered in main.ts
    // Translations are initialized via APP_INITIALIZER in main.ts (ensures they load before render)

    // Get current language from TranslateService (already set by APP_INITIALIZER)
    const currentLang = this.translate.currentLang || this.translate.getDefaultLang() || 'ar';
    this.currentLang = currentLang as 'en' | 'ar' | 'ur';
    this.isRtl = this.currentLang === 'ar' || this.currentLang === 'ur';
  }

  getCurrentRouteParams(): any {
    const snapshot = this.router.routerState.snapshot.root;
    return this.extractParams(snapshot);
  }

  private extractParams(route: ActivatedRouteSnapshot): any {
    let params = { ...route.params };
    while (route.firstChild) {
      route = route.firstChild;
      params = { ...params, ...route.params };
    }
    return params;
  }

  ngOnInit() {
    console.log('🚀 AppComponent ngOnInit - listening to router events');
    this.updateVisibleChipsCount();

    // Subscribe to language changes from the single source of truth (LanguageService)
    // This replaces the previous competing onLangChange + NavigationEnd language handlers
    this.languageService.currentLang$
      .pipe(takeUntil(this.destroy$))
      .subscribe((lang) => {
        this.currentLang = lang as 'en' | 'ar' | 'ur';
        this.isRtl = lang === 'ar' || lang === 'ur';
        this.updateAddresses();
      });

    // Listen for route changes to update chrome visibility only (NOT language)
    // Language is handled exclusively by LanguageService
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntil(this.destroy$)
    ).subscribe(() => {
      const { hideChrome, hideMap } = this.route.snapshot.firstChild?.data ?? {};
      this.hideChrome = !!hideChrome;
      this.hideMap = !!(hideChrome || hideMap);
      this.updateAddresses();
      this.logVisit();
    });

    // Subscribe to navbar compact mode changes (desktop only)
    this.navbarScrollService.compactMode$
      .pipe(takeUntil(this.destroy$))
      .subscribe(isCompact => {
        this.isNavbarCompact = isCompact;
      });

    // Subscribe to search state changes for navbar
    this.navbarScrollService.searchState$
      .pipe(takeUntil(this.destroy$))
      .subscribe(state => {
        this.navbarSearchQuery = state.searchQuery;
        this.navbarSearchType = state.searchType;
        this.navbarCategories = state.categories;
        this.navbarSelectedCategory = state.selectedCategory;
        this.isNavbarSearching = state.isSearching;
      });
  }

  /** Tells our server which page is open, for the numbers in the admin; previews and other copies of the site do not */
  private logVisit(): void {
    if (location.origin !== environment.appUrl) return;
    const site = this.isFirstPage && (document.referrer ? new URL(document.referrer).hostname : '');
    this.isFirstPage = false;
    void fetch(`${environment.apiUrl}/visits/`, {
      method: 'POST',
      credentials: 'include', // the visits of the team, signed in to the admin, are not counted
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        page: this.router.url.split(/[?#]/)[0].replace(/^\/\w\w(\/|$)/, '') || '/',
        referrer: site === false || site === location.hostname ? null : site,
      }),
    }).catch(() => {});
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  ngAfterViewInit() {
    // Initialize performance monitoring
    setTimeout(() => {
      this.performanceService.measurePerformance();
      this.performanceService.optimizeImages();

      // Initialize HTTP/2 optimization monitoring
      this.http2Optimization.generateHTTP2Report();
      this.http2Optimization.monitorHTTP2Usage();
    }, 1000);
  }

  readonly hijriYear = { arab: hijriYear('arab'), latn: hijriYear('latn') };

  readonly languages = [
    { code: 'ar', label: 'العربية', flagCode: 'sa' },
    { code: 'en', label: 'English', flagCode: 'gb' },
    { code: 'ur', label: 'اردو', flagCode: 'pk' },
  ];

  get currentLangMeta() {
    return this.languages.find(l => l.code === this.currentLang) ?? this.languages[0];
  }

  toggleLangDropdown(event: Event) {
    event.stopPropagation();
    this.isLangDropdownOpen = !this.isLangDropdownOpen;
  }

  selectLanguage(lang: string, event?: Event) {
    event?.stopPropagation();
    this.isLangDropdownOpen = false;
    this.isMobileMenuVisible = false;
    this.languageService.changeLanguage(lang);
  }

  toggleMobileMenu() {
    this.isMobileMenuVisible = !this.isMobileMenuVisible;
  }

  onNavbarSearchInput() {
    this.navbarScrollService.updateSearchState({ searchQuery: this.navbarSearchQuery });
  }

  onNavbarSearch() {
    if (!this.navbarSearchQuery.trim()) return;
    this.isNavbarSearching = true;
    this.navbarScrollService.updateSearchState({ isSearching: true });
    // Navigate to home with smart search query
    this.router.navigate(['/', this.currentLang], {
      queryParams: { smart_search: this.navbarSearchQuery.trim() }
    });
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.isCategoryDropdownOpen = false;
    this.isLangDropdownOpen = false;
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateVisibleChipsCount();
  }

  private updateVisibleChipsCount(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const w = window.innerWidth;
    if (w >= 1500) this.visibleChipsCount = 5;
    else if (w >= 1300) this.visibleChipsCount = 4;
    else if (w >= 1100) this.visibleChipsCount = 3;
    else this.visibleChipsCount = 2;
  }

  toggleCategoryDropdown(event: Event): void {
    event.stopPropagation();
    this.isCategoryDropdownOpen = !this.isCategoryDropdownOpen;
  }

  isDropdownCategorySelected(): boolean {
    if (this.navbarSelectedCategory === 'all') return false;
    const index = this.navbarCategories.findIndex(c => c.slug === this.navbarSelectedCategory);
    return index >= this.visibleChipsCount;
  }

  getSelectedCategoryName(): string {
    const cat = this.navbarCategories.find(c => c.slug === this.navbarSelectedCategory);
    if (!cat) return '';
    if (this.currentLang === 'ur') return cat.name_ur || cat.name_ar;
    return this.currentLang === 'ar' ? cat.name_ar : cat.name_en;
  }

  onNavbarCategoryClick(categorySlug: string) {
    this.navbarSelectedCategory = categorySlug;
    this.navbarScrollService.updateSearchState({ selectedCategory: categorySlug });

    const route = categorySlug === 'all'
      ? ['/', this.currentLang]
      : ['/', this.currentLang, categorySlug];
    this.router.navigate(route, { state: { keepScroll: true } });
  }

  /** The address of this page for search engines, in one spelling: no query, and an app by its slug alone */
  private updateAddresses() {
    const [path] = this.router.url.split(/[?#]/);
    this.linkService.setCanonical(`https://hajapps.org${path.replace(/_(\d+|[0-9a-f-]{36})$/i, '')}`);

    // Add alternate language tags (hreflang)
    // Extract base URL without language prefix (e.g. https://hajapps.org/app/1)
    const urlTree = this.router.parseUrl(this.router.url);
    // The segments are ['ar', 'app', '1']. We want to drop the first one.
    const segments = urlTree.root.children['primary']?.segments.slice(1).map(s => s.path) || [];
    const basePath = segments.length > 0 ? '/' + segments.join('/') : '';
    const baseUrl = `https://hajapps.org`;
    
    const languages = segments[0] === 'articles' ? ['ar'] : ['ar', 'en', 'ur']; // the articles are in Arabic alone
    this.linkService.setHreflang([
      ...languages.map((lang) => ({ hreflang: lang, href: `${baseUrl}/${lang}${basePath}` })),
      { hreflang: 'x-default', href: `${baseUrl}/ar${basePath}` }
    ]);
  }
}
