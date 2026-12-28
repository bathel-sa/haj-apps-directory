from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from core.models import BaseModel


# Labels are Arabic here, not only in config/admin_locale.py: Django takes list
# headers, delete pages and the change log from the model.
class SectionType(models.TextChoices):
    SPOTLIGHT = 'spotlight', 'تطبيق بارز (بطاقة كبيرة)'
    CATEGORY = 'category', 'تصنيف'
    COLLECTION = 'collection', 'مجموعة مختارة'
    AUTO = 'auto', 'قائمة تلقائية'
    CARDS = 'cards', 'بطاقات اختصار'
    EXPERT = 'expert', 'ترشيحات خبير'
    POLL = 'poll', 'تصويت الزوار'


class AutoRule(models.TextChoices):
    NEWEST = 'newest', 'الأحدث إضافة'
    MOST_VIEWED = 'most_viewed', 'الأكثر مشاهدة'
    TOP_RATED = 'top_rated', 'الأعلى تقييمًا'


class CardIcon(models.TextChoices):
    AMBULANCE = 'ambulance', 'إسعاف'
    LANGUAGES = 'languages', 'ترجمة'
    BUS = 'bus', 'حافلة'
    TRAIN = 'train-front', 'قطار'
    MAP_PIN = 'map-pin', 'موقع على الخريطة'
    BOOK = 'book-open', 'كتاب مفتوح'
    HEART = 'heart-pulse', 'صحة'
    FILE_CHECK = 'file-check', 'تصريح'
    COMPASS = 'compass', 'بوصلة'
    MOON = 'moon-star', 'هلال'
    PHONE = 'phone', 'هاتف'
    HELP = 'circle-help', 'مساعدة'


class SitePage(models.TextChoices):
    MUSHAF = 'mushaf', 'المصحف'
    HAJJ_UMRAH = 'hajj-umrah', 'الحج والعمرة'
    HARAM_MAP = 'haram-map', 'خريطة الحرم'
    LIVE = 'live', 'البث المباشر'


# Default sort_order: what an editor adds goes to the end, not above the rest.
LAST = 100


class HomeSection(BaseModel):
    """
    One section of the home page, built by the content team in the admin.
    """
    type = models.CharField('نوع القسم', max_length=20, choices=SectionType.choices)
    title_ar = models.CharField(
        'العنوان بالعربية', max_length=100, blank=True,
        help_text='يمكن تركه فارغًا في قسم التصنيف فقط، فيظهر اسم التصنيف.'
    )
    title_en = models.CharField('العنوان بالإنجليزية', max_length=100, blank=True)
    title_ur = models.CharField('العنوان بالأردية', max_length=100, blank=True)
    subtitle_ar = models.CharField(
        'السطر الفرعي بالعربية', max_length=200, blank=True,
        help_text='في «تطبيق بارز»: سبب الاختيار في سطر واحد. في «ترشيحات خبير»: من هو الخبير.'
    )
    subtitle_en = models.CharField('السطر الفرعي بالإنجليزية', max_length=200, blank=True)
    subtitle_ur = models.CharField('السطر الفرعي بالأردية', max_length=200, blank=True)
    category = models.ForeignKey(
        'categories.Category', verbose_name='التصنيف', on_delete=models.CASCADE,
        related_name='home_sections', null=True, blank=True,
        help_text='لقسم التصنيف فقط: تظهر كل تطبيقاته المنشورة.'
    )
    auto_rule = models.CharField(
        'طريقة الترتيب', max_length=20, choices=AutoRule.choices, default=AutoRule.NEWEST,
        help_text='للقائمة التلقائية فقط.'
    )
    visible_count = models.PositiveSmallIntegerField(
        'عدد التطبيقات الظاهرة', default=6,
        validators=[
            MinValueValidator(3, 'أقل عدد هو 3.'),
            MaxValueValidator(12, 'أكبر عدد هو 12.'),
        ],
        help_text='من 3 إلى 12، والباقي يظهر عند الضغط على «عرض الكل».'
    )
    sort_order = models.PositiveIntegerField(
        'ترتيب العرض', default=LAST, help_text='الرقم الأصغر يظهر أولًا.'
    )
    is_active = models.BooleanField('نشط', default=True)
    starts_at = models.DateTimeField(
        'يبدأ في', null=True, blank=True,
        help_text='بتوقيت مكة المكرمة. اتركه فارغًا ليظهر القسم فورًا.'
    )
    ends_at = models.DateTimeField(
        'ينتهي في', null=True, blank=True,
        help_text='بتوقيت مكة المكرمة. اتركه فارغًا ليبقى القسم دون نهاية.'
    )

    class Meta:
        db_table = 'home_sections'
        ordering = ['sort_order', 'id']
        verbose_name = 'قسم'
        verbose_name_plural = 'أقسام الصفحة الرئيسية'

    def __str__(self):
        return self.title_ar or (self.category.name_ar if self.category else self.get_type_display())

    def clean(self):
        errors = {}
        if self.type == SectionType.CATEGORY:
            if not self.category_id:
                errors['category'] = 'اختر التصنيف الذي يعرضه هذا القسم.'
        else:
            # A leftover category would delete this section together with it.
            self.category = None
            if not self.title_ar:
                errors['title_ar'] = 'اكتب عنوان القسم بالعربية.'
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            errors['ends_at'] = 'يجب أن يكون وقت الانتهاء بعد وقت البدء.'
        if errors:
            raise ValidationError(errors)


class HomeSectionItem(models.Model):
    """
    An app of a spotlight, collection, expert or poll section, or a card of a cards section.
    What each type needs is checked in HomeSectionItemFormSet (home/admin.py).
    """
    section = models.ForeignKey(HomeSection, on_delete=models.CASCADE, related_name='items')
    sort_order = models.PositiveIntegerField('ترتيب العرض', default=LAST)
    app = models.ForeignKey(
        'apps.App', verbose_name='التطبيق', on_delete=models.CASCADE,
        related_name='home_items', null=True, blank=True
    )
    title_ar = models.CharField('العنوان بالعربية', max_length=100, blank=True)
    title_en = models.CharField('العنوان بالإنجليزية', max_length=100, blank=True)
    title_ur = models.CharField('العنوان بالأردية', max_length=100, blank=True)
    icon = models.CharField('الأيقونة', max_length=20, choices=CardIcon.choices, blank=True)
    category = models.ForeignKey(
        'categories.Category', verbose_name='التصنيف', on_delete=models.CASCADE,
        related_name='home_items', null=True, blank=True
    )
    page = models.CharField('الصفحة', max_length=20, choices=SitePage.choices, blank=True)

    class Meta:
        db_table = 'home_section_items'
        ordering = ['sort_order', 'id']
        verbose_name = 'عنصر'
        verbose_name_plural = 'تطبيقات القسم أو بطاقاته'

    def __str__(self):
        return self.title_ar or str(self.app or self.category or self.get_page_display())
