import { Injectable, Inject, DOCUMENT } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { fitTitle } from './summary';

type Lang = 'ar' | 'en' | 'ur';

/** What search engines read. functions/[[path]].ts puts the same title and description into the HTML of the page. */
@Injectable({
  providedIn: 'root'
})
export class SeoService {
  constructor(
    @Inject(DOCUMENT) private document: Document,
    private title: Title,
    private meta: Meta,
    private translate: TranslateService
  ) { }

  /** The title and the description of a page, from its texts under "seo" in the translations */
  setPage(page: string, values: Record<string, string | null> = {}): void {
    const key = `seo.${page}`;
    this.translate.get([`${key}.title`, `${key}.description`], values).subscribe((texts) => {
      const title = fitTitle(texts[`${key}.title`]);
      const description = texts[`${key}.description`];
      this.title.setTitle(title);
      this.meta.updateTag({ name: 'description', content: description });
      this.meta.updateTag({ property: 'og:title', content: title });
      this.meta.updateTag({ property: 'og:description', content: description });
    });
  }

  /**
   * Add JSON-LD structured data to the page
   * @param data The structured data object
   */
  addStructuredData(data: any): void {
    const script = this.document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo-type', 'structured-data');
    script.textContent = JSON.stringify(data);

    // Remove existing structured data script if exists
    const existingScript = this.document.querySelector('script[data-seo-type="structured-data"]');
    if (existingScript) {
      existingScript.remove();
    }

    this.document.head.appendChild(script);
  }

  /** For the page of the app alone, and only with a public rating */
  private aggregateRating(app: any): any {
    return app.Review_Count ? {
      "@type": "AggregateRating",
      "ratingValue": app.Apps_Avg_Rating,
      "ratingCount": app.Review_Count,
      "bestRating": 5,
      "worstRating": 1
    } : undefined;
  }

  private text(app: any, field: string, lang: Lang): string {
    return app[`${field}_${{ ar: 'Ar', en: 'En', ur: 'Ur' }[lang]}`] || app[`${field}_Ar`];
  }

  /** The apps of a page, in their order */
  generateItemListStructuredData(apps: any[], lang: Lang): any {
    return {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "numberOfItems": apps.length,
      "itemListElement": apps.map((app, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": this.text(app, 'Name', lang),
        "url": `https://hajapps.org/${lang}/app/${app.slug}`
      }))
    };
  }

  /**
   * Generate structured data for individual app page
   */
  generateAppStructuredData(app: any, lang: Lang): any {
    return {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": this.text(app, 'Name', lang),
      "description": this.text(app, 'Description', lang) || this.text(app, 'Short_Description', lang),
      "url": `https://hajapps.org/${lang}/app/${app.slug}`,
      "image": app.applicationIcon,
      "screenshot": lang === 'en' ? app.screenshots_en : app.screenshots_ar,
      "applicationCategory": "MobileApplication",
      "operatingSystem": [
        app.Google_Play_Link && "Android",
        app.AppStore_Link && "iOS"
      ].filter(Boolean).join(', ') || undefined,
      "aggregateRating": this.aggregateRating(app),
      "author": app.Developer_Name_Ar || app.Developer_Name_En ? {
        "@type": "Organization",
        "name": this.text(app, 'Developer_Name', lang) || app.Developer_Name_En,
        "url": app.Developer_Website || undefined
      } : undefined,
      "downloadUrl": [
        app.Google_Play_Link,
        app.AppStore_Link,
        app.App_Gallery_Link
      ].filter(Boolean)
    };
  }

  /**
   * Generate BreadcrumbList structured data
   */
  generateBreadcrumbStructuredData(breadcrumbs: Array<{name: string, url: string}>): any {
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": breadcrumbs.map((crumb, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": crumb.name,
        "item": crumb.url
      }))
    };
  }
}
