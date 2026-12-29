import { Component, OnInit } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { SeoService } from '../../services/seo.service';

@Component({
  selector: 'app-about-us',
  standalone: true,
  imports: [TranslateModule, NzIconModule],
  templateUrl: './about-us.component.html',
  styleUrls: ['./about-us.component.scss']
})
export class AboutUsComponent implements OnInit {
  currentLang: 'ar' | 'en' = 'ar';

  constructor(
    private translateService: TranslateService,
    private seoService: SeoService
  ) { }

  ngOnInit() {
    this.currentLang = this.translateService.currentLang as 'ar' | 'en' || 'ar';
    this.updateSeoData();
    
    // Subscribe to language changes
    this.translateService.onLangChange.subscribe((event) => {
      this.currentLang = event.lang as 'ar' | 'en';
      this.updateSeoData();
    });
  }

  private updateSeoData() {
    this.seoService.setPage('about-us');

    // Basic structured data for About page
    const breadcrumbs = [
      { name: this.currentLang === "ar" ? "الرئيسية" : "Home", url: `https://hajapps.org/${this.currentLang}` },
      { name: this.currentLang === "ar" ? "عن قاصد" : "About Qasid", url: `https://hajapps.org/${this.currentLang}/about-us` }
    ];
    
    const breadcrumbData = this.seoService.generateBreadcrumbStructuredData(breadcrumbs);
    this.seoService.addStructuredData([breadcrumbData]);
  }
}
