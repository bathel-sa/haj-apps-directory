from django.contrib import admin, messages
from django.core.exceptions import ValidationError
from django.db import models
from django.forms import BaseInlineFormSet, HiddenInput
from django.shortcuts import redirect
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html
from apps.models import App
from apps.widgets import AdminImageWithPreview
from config.admin_locale import ArabicAdminLabels
from home.api import make_preview_token
from .models import Article, ArticlePart, Status


def preview_url(path=''):
    return f'https://hajapps.org/ar/articles{path}?preview={make_preview_token()}'


class CoverWidget(AdminImageWithPreview):
    template_name = 'admin/articles/cover.html'


class ArticlePartFormSet(BaseInlineFormSet):

    def clean(self):
        super().clean()
        if any('id' in form.errors for form in self.forms):
            raise ValidationError('تغيّر هذا المقال في نافذة أخرى. انسخ ما كتبته، ثم حدّث الصفحة.')
        # A form with errors has no cleaned_data for its type, and its own message
        parts = [form for form in self.forms if form.has_changed() or form.instance.pk]
        if self.instance.status == Status.PUBLISHED and all(self._should_delete_form(form) for form in parts):
            raise ValidationError('أضف محتوى المقال قبل نشره، أو احفظه مسودة.')


class ArticlePartInline(ArabicAdminLabels, admin.StackedInline):
    model = ArticlePart
    formset = ArticlePartFormSet
    fields = ['type', 'title', 'rows', 'image', 'sort_order']
    extra = 0
    formfield_overrides = {models.ImageField: {'widget': AdminImageWithPreview(preview_height=120)}}


@admin.register(Article)
class ArticleAdmin(ArabicAdminLabels, admin.ModelAdmin):
    """
    Admin interface for writing and ordering the articles. articles/admin.js draws the parts and the dragging.
    """
    list_display = ['thumbnail', 'title', 'state', 'published_at', 'sort_order']
    list_display_links = ['thumbnail', 'title']
    list_editable = ['sort_order']
    sortable_by = []
    list_per_page = 200
    inlines = [ArticlePartInline]
    fieldsets = [
        ('Basic Information', {'fields': ['title', 'summary', 'slug', 'reviewer']}),
        ('Cover', {'fields': ['image', 'focus_x', 'focus_y']}),
        ('Publishing', {'classes': ['article-publishing'], 'fields': ['status', 'published_at']}),
    ]
    formfield_overrides = {models.ImageField: {'widget': CoverWidget}}

    class Media:
        css = {'all': ['articles/admin.css']}
        js = ['articles/admin.js']

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        if db_field.name in ('focus_x', 'focus_y'):
            kwargs['widget'] = HiddenInput
        return super().formfield_for_dbfield(db_field, request, **kwargs)

    @admin.display(description='الصورة')
    def thumbnail(self, obj):
        if not obj.image:
            return format_html('<span class="thumb"></span>')
        return format_html(
            '<img class="thumb" alt="" src="{}" style="object-position:{}% {}%">',
            obj.image.url, obj.focus_x, obj.focus_y
        )

    @admin.display(description='الحالة')
    def state(self, obj):
        if obj.status == Status.PUBLISHED and obj.published_at > timezone.localdate():
            return format_html('<span class="state">مجدول</span>')
        return format_html('<span class="state {}">{}</span>', obj.status, obj.get_status_display())

    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(request, {**(extra_context or {}), 'preview_url': preview_url()})

    def render_change_form(self, request, context, add=False, change=False, form_url='', obj=None):
        context['article_apps'] = list(
            App.objects.filter(status='published').order_by('name_ar').values_list('slug', 'name_ar')
        )
        context['show_save_and_add_another'] = False
        if request.FILES:  # something was wrong, and a browser does not send a chosen file twice
            messages.warning(request, 'لم تُحفظ الصور التي اخترتها. اخترها من جديد قبل الحفظ.')
        if obj:
            context['preview_url'] = preview_url(f'/{obj.slug}')
        return super().render_change_form(request, context, add, change, form_url, obj)

    def _after_save(self, request, obj, response):
        """"Save and preview" comes back to the form, which opens the preview beside it."""
        if '_preview' not in request.POST:
            return response
        return redirect(reverse('admin:articles_article_change', args=[obj.pk]) + '#preview')

    def response_add(self, request, obj, post_url_continue=None):
        return self._after_save(request, obj, super().response_add(request, obj, post_url_continue))

    def response_change(self, request, obj):
        return self._after_save(request, obj, super().response_change(request, obj))
