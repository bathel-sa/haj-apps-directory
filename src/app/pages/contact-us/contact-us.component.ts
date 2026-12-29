import { Component, OnInit } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule } from 'lucide-angular';
import { SeoService } from '../../services/seo.service';

@Component({
  selector: 'app-contact-us',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule],
  templateUrl: './contact-us.component.html',
  styleUrls: ['./contact-us.component.scss']
})
export class ContactUsComponent implements OnInit {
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
    this.seoService.setPage('contact-us');

    const breadcrumbs = [
      { name: this.currentLang === "ar" ? "الرئيسية" : "Home", url: `https://hajapps.org/${this.currentLang}` },
      { name: this.currentLang === "ar" ? "تواصل معنا" : "Contact Us", url: `https://hajapps.org/${this.currentLang}/contact-us` }
    ];
    
    const breadcrumbData = this.seoService.generateBreadcrumbStructuredData(breadcrumbs);
    this.seoService.addStructuredData([breadcrumbData]);
  }
}