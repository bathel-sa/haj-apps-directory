"""
What visitors tell us, without an account: ratings, votes, an opinion on the site
and the answers of "help me choose".
"""
import hmac
from contextlib import contextmanager

from django.conf import settings
from django.db import models, transaction
from django.db.models import Avg, Count, OuterRef, Subquery
from django.db.models.functions import Coalesce
from apps.models import App, AppStage

# An app has no public rating until this many ratings count.
MIN_RATINGS = 5


class Language(models.TextChoices):
    ARABIC = 'ar', 'العربية'
    ENGLISH = 'en', 'الإنجليزية'
    URDU = 'ur', 'الأردية'


class RatingTag(models.TextChoices):
    EASY = 'easy', 'سهل الاستخدام'
    OFFLINE = 'offline', 'يعمل بدون إنترنت'
    MY_LANGUAGE = 'my_language', 'يدعم لغتي'
    ELDERLY = 'elderly', 'مناسب لكبار السن'


class RatingStatus(models.TextChoices):
    COUNTED = 'counted', 'محتسب'
    HELD = 'held', 'بانتظار الاعتماد'


class SiteReason(models.TextChoices):
    MISSING_APP = 'missing_app', 'لم أجد التطبيق'
    MISSING_INFO = 'missing_info', 'معلومات ناقصة'
    HARD_TO_USE = 'hard_to_use', 'الموقع صعب'
    MY_LANGUAGE = 'my_language', 'لغتي غير متوفرة'


def hash_device(device):
    """The only form in which the random number of a browser is stored."""
    return hmac.new(settings.SECRET_KEY.encode(), device.bytes, 'sha256').hexdigest()


class AppRating(models.Model):
    """
    One rating per app and device. Change ratings only inside recounted().
    """
    app = models.ForeignKey(
        'apps.App', verbose_name='التطبيق', on_delete=models.CASCADE, related_name='ratings'
    )
    device = models.CharField(max_length=64, editable=False)
    stars = models.PositiveSmallIntegerField('النجوم')
    tags = models.JSONField('المزايا', default=list, blank=True)
    lang = models.CharField('اللغة', max_length=2, choices=Language.choices)
    ip_hash = models.CharField(max_length=64, editable=False)
    status = models.CharField(
        'الحالة', max_length=10, choices=RatingStatus.choices, default=RatingStatus.COUNTED
    )
    created_at = models.DateTimeField('التاريخ', auto_now_add=True)
    updated_at = models.DateTimeField('آخر تعديل', auto_now=True)

    class Meta:
        db_table = 'app_ratings'
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(fields=['device', 'app'], name='one_rating_per_device_and_app'),
        ]
        indexes = [models.Index(fields=['ip_hash', 'created_at'], name='app_ratings_ip_created')]
        verbose_name = 'تقييم'
        verbose_name_plural = 'تقييمات التطبيقات'

    def __str__(self):
        return f'{self.app.name_ar}: {self.stars} من 5'


@contextmanager
def recounted(apps):
    """Hold these apps while their ratings change, then set their public rating."""
    with transaction.atomic():
        # Before the change: ratings sent at the same moment wait here, then count each other.
        list(apps.select_for_update(no_key=True).order_by('pk').values_list('pk'))
        yield
        public = (
            AppRating.objects.filter(app=OuterRef('pk'), status=RatingStatus.COUNTED)
            .order_by().values('app').annotate(count=Count('pk'), average=Avg('stars'))
            .filter(count__gte=MIN_RATINGS)
        )
        apps.update(
            avg_rating=Coalesce(
                Subquery(public.values('average')), 0, output_field=models.DecimalField()
            ),
            review_count=Coalesce(Subquery(public.values('count')), 0),
        )


class PollVote(models.Model):
    """
    One vote per poll section and device.
    """
    section = models.ForeignKey('home.HomeSection', on_delete=models.CASCADE, related_name='votes')
    app = models.ForeignKey('apps.App', on_delete=models.CASCADE, related_name='poll_votes')
    device = models.CharField(max_length=64, editable=False)

    class Meta:
        db_table = 'poll_votes'
        constraints = [
            models.UniqueConstraint(
                fields=['device', 'section'], name='one_vote_per_device_and_section'
            ),
        ]
        verbose_name = 'صوت'
        verbose_name_plural = 'أصوات'

    def __str__(self):
        return 'صوت في تصويت'


class SiteFeedback(models.Model):
    """
    The answer to "did you find what you need?", one per device.
    """
    device = models.CharField(max_length=64, unique=True, editable=False)
    found = models.BooleanField('وجد ما يحتاجه')
    reasons = models.JSONField('الأسباب', default=list, blank=True)
    lang = models.CharField('اللغة', max_length=2, choices=Language.choices)
    created_at = models.DateTimeField('التاريخ', auto_now_add=True)
    updated_at = models.DateTimeField('آخر تعديل', auto_now=True)

    class Meta:
        db_table = 'site_feedback'
        ordering = ['-created_at']
        verbose_name = 'رأي في الموقع'
        verbose_name_plural = 'الآراء في الموقع'

    def __str__(self):
        return 'وجد ما يحتاجه' if self.found else 'لم يجد ما يحتاجه'


class MessageTopic(models.TextChoices):
    APP = 'app', 'اقتراح تطبيق'
    MISTAKE = 'mistake', 'معلومة تحتاج تصحيحًا'
    PROBLEM = 'problem', 'مشكلة في الموقع'
    IDEA = 'idea', 'فكرة أو اقتراح'
    PARTNER = 'partner', 'شراكة أو تعاون'
    OTHER = 'other', 'موضوع آخر'


class MessageStatus(models.TextChoices):
    NEW = 'new', 'جديدة'
    READ = 'read', 'قُرئت'
    DONE = 'done', 'انتهت'


class Message(models.Model):
    """
    What a visitor wrote in "contact us".
    """
    topic = models.CharField('الموضوع', max_length=10, choices=MessageTopic.choices)
    text = models.TextField('الرسالة', max_length=2000)
    contact = models.CharField('وسيلة الرد', max_length=120, blank=True)
    lang = models.CharField('اللغة', max_length=2, choices=Language.choices)
    ip_hash = models.CharField(max_length=64, editable=False)
    status = models.CharField(
        'الحالة', max_length=10, choices=MessageStatus.choices, default=MessageStatus.NEW
    )
    note = models.TextField('ملاحظة الفريق', blank=True, help_text='لا يراها الزائر.')
    created_at = models.DateTimeField('التاريخ', auto_now_add=True)

    class Meta:
        db_table = 'visitor_messages'
        ordering = ['-created_at']
        indexes = [models.Index(fields=['ip_hash', 'created_at'], name='messages_ip_created')]
        verbose_name = 'رسالة'
        verbose_name_plural = 'رسائل الزوار'

    def __str__(self):
        return self.get_topic_display()


class ChooserAnswer(models.Model):
    """
    What a visitor looked for in "help me choose"; nothing says who it was.
    """
    # The value of `need` for "I am not sure"; the others are category slugs.
    UNSURE = 'unsure'

    stage = models.CharField('المرحلة', max_length=20, choices=AppStage.choices)
    need = models.CharField('الاحتياج', max_length=120)
    first_time = models.BooleanField('أول مرة')
    lang = models.CharField('اللغة', max_length=2, choices=Language.choices)
    created_at = models.DateTimeField('التاريخ', auto_now_add=True)

    class Meta:
        db_table = 'chooser_answers'
        ordering = ['-created_at']
        verbose_name = 'إجابة'
        verbose_name_plural = 'إجابات «ساعدني أختار»'

    def __str__(self):
        return f'{self.get_stage_display()}: {self.need}'
