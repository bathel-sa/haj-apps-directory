from django.contrib import admin
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.forms import BaseInlineFormSet
from django.utils.html import format_html_join
from apps.models import App
from apps.widgets import AdminImageWithPreview
from articles.api import shown as shown_articles
from config.admin_locale import ArabicAdminLabels
from feedback.api import poll_result
from .api import make_preview_token, shown
from .models import AutoRule, HomeBanner, HomeSection, HomeSectionItem, SectionType

APP_TYPES = (SectionType.SPOTLIGHT, SectionType.COLLECTION, SectionType.EXPERT, SectionType.POLL)


class HomeSectionItemFormSet(BaseInlineFormSet):
    """
    Checks here and not in the model: the needs depend on the type being submitted.
    """

    def clean(self):
        super().clean()
        apps = set()
        for form in self.forms:
            data = getattr(form, 'cleaned_data', None)
            if not data or self._should_delete_form(form):
                continue
            if self.instance.type in APP_TYPES:
                if not data.get('app'):
                    form.add_error('app', 'اختر التطبيق.')
                apps.add(data.get('app'))
            elif self.instance.type == SectionType.CARDS:
                if not data.get('title_ar'):
                    form.add_error('title_ar', 'اكتب عنوان البطاقة بالعربية.')
                if not data.get('icon'):
                    form.add_error('icon', 'اختر أيقونة البطاقة.')
                if sum(bool(data.get(target)) for target in ('app', 'category', 'page')) != 1:
                    form.add_error(None, 'اختر وجهة واحدة فقط للبطاقة: تطبيقًا أو تصنيفًا أو صفحة.')

        if self.instance.type == SectionType.EXPERT and not 1 <= len(apps) <= 6:
            raise ValidationError('اختر للخبير من تطبيق واحد إلى 6 تطبيقات.')
        if self.instance.type == SectionType.POLL and not 2 <= len(apps) <= 4:
            raise ValidationError('اختر للتصويت من تطبيقين إلى 4 تطبيقات مختلفة.')


class HomeSectionItemInline(ArabicAdminLabels, admin.TabularInline):
    model = HomeSectionItem
    formset = HomeSectionItemFormSet
    fields = ['sort_order', 'title_ar', 'title_en', 'title_ur', 'icon', 'app', 'category', 'page']
    autocomplete_fields = ['app', 'category']
    extra = 1


class HomeBannerInline(ArabicAdminLabels, admin.StackedInline):
    model = HomeBanner
    autocomplete_fields = ['app', 'category']
    extra = 0
    max_num = 8
    formfield_overrides = {models.ImageField: {'widget': AdminImageWithPreview(preview_height=90)}}
    fieldsets = [
        (None, {'fields': [
            ('sort_order', 'badge', 'is_active'),
            ('title_ar', 'title_en', 'title_ur'),
        ]}),
        ('سطر إضافي وزر', {'classes': ['collapse'], 'fields': [
            ('subtitle_ar', 'subtitle_en', 'subtitle_ur'),
            ('button_ar', 'button_en', 'button_ur'),
        ]}),
        ('الصورة', {'fields': ['image_wide', 'image_phone', 'show_text']}),
        ('الوجهة عند الضغط', {'fields': ['link', ('app', 'category', 'page')]}),
        ('مدة الإعلان', {'fields': [('starts_at', 'ends_at')]}),
    ]


@admin.register(HomeSection)
class HomeSectionAdmin(ArabicAdminLabels, admin.ModelAdmin):
    """
    Admin interface for building the home page.
    """
    list_display = [
        '__str__', 'type', 'content_count', 'sort_order', 'is_active', 'starts_at', 'ends_at',
    ]
    list_editable = ['sort_order', 'is_active']
    list_select_related = ['category']
    autocomplete_fields = ['category']
    inlines = [HomeSectionItemInline, HomeBannerInline]
    readonly_fields = ['poll_result']

    fieldsets = [
        ('Basic Information', {
            'fields': [
                'type',
                'title_ar', 'title_en', 'title_ur',
                'subtitle_ar', 'subtitle_en', 'subtitle_ur',
                'category', 'auto_rule',
            ],
            'description': '''
                يظهر القسم في الموقع إذا اكتمل ما يحتاجه نوعه من التطبيقات المنشورة:
                <ul>
                <li>بنر: تطبيق أو إعلان واحد على الأقل، وما زاد يتقلّب تلقائيًا.
                    التطبيقات في الجدول، والإعلانات تحته في «إعلانات البنر».</li>
                <li>تصنيف أو مجموعة مختارة: 3 تطبيقات على الأقل.</li>
                <li>قائمة تلقائية: 3 تطبيقات على الأقل. ولا يدخل «الأعلى تقييمًا»
                    إلا تطبيق له 5 تقييمات محتسبة أو أكثر.</li>
                <li>بطاقات اختصار: بطاقتان على الأقل.</li>
                <li>ترشيحات خبير: من تطبيق إلى 6. العنوان هو اسم الخبير، والسطر الفرعي يعرّف به.
                    <strong>لا تضف إلا شخصًا حقيقيًا وافق كتابةً على نشر اسمه وترشيحاته.</strong></li>
                <li>تصويت الزوار: من تطبيقين إلى 4. العنوان هو السؤال.
                    الأصوات تبقى مع القسم، فأضف قسمًا جديدًا لكل سؤال جديد.</li>
                <li>المقالات: مقالان منشوران على الأقل، بترتيبها في صفحة «المقالات»: الأول كبير والباقي أصغر.
                    يظهر في الصفحة العربية فقط.</li>
                </ul>
            ''',
        }),
        ('Display', {
            'fields': ['visible_count', 'sort_order', 'is_active', 'starts_at', 'ends_at'],
        }),
    ]

    class Media:
        css = {'all': ['home/section_form.css']}
        js = ['home/section_form.js']

    def get_fieldsets(self, request, obj=None):
        fieldsets = super().get_fieldsets(request, obj)
        if obj and obj.type == SectionType.POLL:
            fieldsets.append(('نتيجة التصويت', {'fields': ['poll_result']}))
        return fieldsets

    @admin.display(description='الأصوات')
    def poll_result(self, obj):
        result = poll_result(obj)
        names = dict(App.objects.values_list('slug', 'name_ar'))
        return format_html_join('', '<div>{}: {}</div>', [
            ('عدد الأصوات', result['total']),
            *((names[option['app']], f"{option['percent']}%") for option in result['options']),
        ])

    @admin.display(description='عدد المحتوى المنشور')
    def content_count(self, obj):
        if obj.type == SectionType.CARDS:
            return obj.items.count()
        if obj.type == SectionType.ARTICLES:
            return shown_articles().count()
        if obj.type == SectionType.CATEGORY:
            return obj.category.apps.filter(status='published').count()
        if obj.type == SectionType.AUTO:
            published = App.objects.filter(status='published')
            if obj.auto_rule == AutoRule.TOP_RATED:
                published = published.filter(review_count__gt=0)
            return published.count()
        count = obj.items.filter(app__status='published').count()
        if obj.type == SectionType.SPOTLIGHT:
            count += shown(obj.banners).filter(
                Q(app=None) | Q(app__status='published'), Q(category=None) | Q(category__is_active=True)
            ).count()
        return count

    def changelist_view(self, request, extra_context=None):
        preview_url = f'https://hajapps.org/ar?preview={make_preview_token()}'
        return super().changelist_view(
            request, {**(extra_context or {}), 'preview_url': preview_url}
        )
