from django.contrib import admin
from django.forms import BaseInlineFormSet
from apps.models import App
from config.admin_locale import ArabicAdminLabels
from .api import make_preview_token
from .models import HomeSection, HomeSectionItem, SectionType


class HomeSectionItemFormSet(BaseInlineFormSet):
    """
    Checks here and not in the model: the needs depend on the type being submitted.
    """

    def clean(self):
        super().clean()
        for form in self.forms:
            data = getattr(form, 'cleaned_data', None)
            if not data or self._should_delete_form(form):
                continue
            if self.instance.type in (SectionType.SPOTLIGHT, SectionType.COLLECTION):
                if not data.get('app'):
                    form.add_error('app', 'اختر التطبيق.')
            elif self.instance.type == SectionType.CARDS:
                if not data.get('title_ar'):
                    form.add_error('title_ar', 'اكتب عنوان البطاقة بالعربية.')
                if not data.get('icon'):
                    form.add_error('icon', 'اختر أيقونة البطاقة.')
                if sum(bool(data.get(target)) for target in ('app', 'category', 'page')) != 1:
                    form.add_error(None, 'اختر وجهة واحدة فقط للبطاقة: تطبيقًا أو تصنيفًا أو صفحة.')


class HomeSectionItemInline(ArabicAdminLabels, admin.TabularInline):
    model = HomeSectionItem
    formset = HomeSectionItemFormSet
    fields = ['sort_order', 'title_ar', 'title_en', 'title_ur', 'icon', 'app', 'category', 'page']
    autocomplete_fields = ['app', 'category']
    extra = 1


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
    inlines = [HomeSectionItemInline]

    fieldsets = [
        ('Basic Information', {
            'fields': [
                'type',
                'title_ar', 'title_en', 'title_ur',
                'subtitle_ar', 'subtitle_en', 'subtitle_ur',
                'category', 'auto_rule',
            ],
            'description': (
                'يظهر القسم في الموقع إذا كان فيه 3 تطبيقات منشورة على الأقل، '
                'أو تطبيق واحد في «تطبيق بارز»، أو بطاقتان في «بطاقات اختصار».'
            ),
        }),
        ('Display', {
            'fields': ['visible_count', 'sort_order', 'is_active', 'starts_at', 'ends_at'],
        }),
    ]

    class Media:
        css = {'all': ['home/section_form.css']}
        js = ['home/section_form.js']

    @admin.display(description='عدد التطبيقات المنشورة أو البطاقات')
    def content_count(self, obj):
        if obj.type == SectionType.CARDS:
            return obj.items.count()
        if obj.type == SectionType.CATEGORY:
            return obj.category.apps.filter(status='published').count()
        if obj.type == SectionType.AUTO:
            return App.objects.filter(status='published').count()
        return obj.items.filter(app__status='published').count()

    def changelist_view(self, request, extra_context=None):
        preview_url = f'https://hajapps.org/ar?preview={make_preview_token()}'
        return super().changelist_view(
            request, {**(extra_context or {}), 'preview_url': preview_url}
        )
