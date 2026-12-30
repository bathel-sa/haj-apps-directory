from django.contrib import admin
from django.contrib.admin.utils import unquote
from django.db.models import Count, OuterRef, Q, Subquery
from django.utils.text import Truncator
from apps.models import App
from categories.models import Category
from config.admin_locale import ArabicAdminLabels
from .models import (
    AppRating, ChooserAnswer, Message, MessageStatus, RatingStatus, RatingTag, SiteFeedback,
    SiteReason, recounted,
)


def _labels(choices, values):
    return '، '.join(choices(value).label for value in values) or '-'


class AnswerAdmin(ArabicAdminLabels, admin.ModelAdmin):
    """What visitors sent: it can be read and deleted, not written."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(AppRating)
class AppRatingAdmin(AnswerAdmin):
    list_display = ['app_name', 'stars', 'tag_names', 'status', 'created_at']
    list_filter = ['status', 'stars', 'created_at', 'lang', 'app']
    fields = ['app', 'stars', 'tag_names', 'lang', 'status', 'created_at', 'updated_at']
    actions = ['approve']

    def get_queryset(self, request):
        return super().get_queryset(request).select_related('app')

    @admin.display(description='التطبيق', ordering='app__name_ar')
    def app_name(self, obj):
        return obj.app.name_ar

    @admin.display(description='المزايا')
    def tag_names(self, obj):
        return _labels(RatingTag, obj.tags)

    def has_approve_permission(self, request):
        # has_change_permission() is always no here: this asks for the user's own.
        return super(AnswerAdmin, self).has_change_permission(request)

    @admin.action(description='اعتماد', permissions=['approve'])
    def approve(self, request, queryset):
        with recounted(App.objects.all()):
            updated = queryset.filter(status=RatingStatus.HELD).update(status=RatingStatus.COUNTED)
        self.message_user(request, f'عدد التقييمات التي اعتُمدت: {updated}')

    def delete_model(self, request, obj):
        with recounted(App.objects.all()):
            super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        with recounted(App.objects.all()):
            super().delete_queryset(request, queryset)


@admin.register(SiteFeedback)
class SiteFeedbackAdmin(AnswerAdmin):
    list_display = ['__str__', 'reason_names', 'lang', 'updated_at']
    list_filter = ['found', 'lang', 'updated_at']
    fields = ['found', 'reason_names', 'lang', 'created_at', 'updated_at']

    @admin.display(description='الأسباب')
    def reason_names(self, obj):
        return _labels(SiteReason, obj.reasons)

    def changelist_view(self, request, extra_context=None):
        answers = SiteFeedback.objects.aggregate(
            yes=Count('pk', filter=Q(found=True)), no=Count('pk', filter=Q(found=False))
        )
        subtitle = f"هل وجدت ما تحتاجه؟ نعم: {answers['yes']}، ليس بعد: {answers['no']}"
        return super().changelist_view(request, {**(extra_context or {}), 'subtitle': subtitle})


@admin.register(Message)
class MessageAdmin(ArabicAdminLabels, admin.ModelAdmin):
    list_display = ['topic', 'excerpt', 'contact', 'status', 'created_at']
    list_display_links = ['topic', 'excerpt']
    list_filter = ['status', 'topic', 'created_at', 'lang']
    search_fields = ['text', 'contact', 'note']
    readonly_fields = ['topic', 'text', 'contact', 'lang', 'created_at']
    fields = ['topic', 'text', 'contact', 'lang', 'created_at', 'status', 'note']

    def has_add_permission(self, request):
        return False

    @admin.display(description='الرسالة')
    def excerpt(self, obj):
        return Truncator(obj.text).chars(90)

    def change_view(self, request, object_id, form_url='', extra_context=None):
        """Opening a new message marks it as read."""
        if request.method == 'GET' and self.has_change_permission(request):
            message = self.get_object(request, unquote(object_id))
            if message and message.status == MessageStatus.NEW:
                message.status = MessageStatus.READ
                message.save(update_fields=['status'])
        return super().change_view(request, object_id, form_url, extra_context)


class NeedFilter(admin.SimpleListFilter):
    title = 'الاحتياج'
    parameter_name = 'need'

    def lookups(self, request, model_admin):
        return [
            (ChooserAnswer.UNSURE, 'لست متأكدًا'), *Category.objects.values_list('slug', 'name_ar')
        ]

    def queryset(self, request, queryset):
        return queryset.filter(need=self.value()) if self.value() else queryset


@admin.register(ChooserAnswer)
class ChooserAnswerAdmin(AnswerAdmin):
    list_display = ['stage', 'need_name', 'first_time', 'lang', 'created_at']
    list_filter = ['stage', NeedFilter, 'first_time', 'lang', 'created_at']
    fields = ['stage', 'need_name', 'first_time', 'lang', 'created_at']

    def get_queryset(self, request):
        category = Category.objects.filter(slug=OuterRef('need')).values('name_ar')
        return super().get_queryset(request).annotate(category=Subquery(category))

    @admin.display(description='الاحتياج', ordering='need')
    def need_name(self, obj):
        return 'لست متأكدًا' if obj.need == ChooserAnswer.UNSURE else obj.category or obj.need
