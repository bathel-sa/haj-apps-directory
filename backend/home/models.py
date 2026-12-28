import uuid

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from apps.validators import validate_image_file
from core.models import BaseModel
from core.storage import R2Storage
from core.utils.image_processing import process_main_image


# Labels are Arabic here, not only in config/admin_locale.py: Django takes list
# headers, delete pages and the change log from the model.
class SectionType(models.TextChoices):
    SPOTLIGHT = 'spotlight', 'بنر (تطبيق الأسبوع وإعلانات)'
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


class Badge(models.TextChoices):
    AD = 'ad', 'إعلان'
    NEW = 'new', 'جديد'
    INITIATIVE = 'initiative', 'مبادرة'


# Default sort_order: what an editor adds goes to the end, not above the rest.
LAST = 100


class Scheduled(models.Model):
    """Shown while active, and between its dates if it has them."""
    is_active = models.BooleanField('نشط', default=True)
    starts_at = models.DateTimeField(
        'يبدأ في', null=True, blank=True,
        help_text='بتوقيت مكة المكرمة. اتركه فارغًا للظهور فورًا.'
    )
    ends_at = models.DateTimeField(
        'ينتهي في', null=True, blank=True,
        help_text='بتوقيت مكة المكرمة. اتركه فارغًا للبقاء دون نهاية.'
    )

    class Meta:
        abstract = True

    def date_errors(self):
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            return {'ends_at': 'يجب أن يكون وقت الانتهاء بعد وقت البدء.'}
        return {}


class HomeSection(Scheduled, BaseModel):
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
        help_text='في «بنر»: سبب اختيار التطبيق الأول في سطر واحد. في «ترشيحات خبير»: من هو الخبير.'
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

    class Meta:
        db_table = 'home_sections'
        ordering = ['sort_order', 'id']
        verbose_name = 'قسم'
        verbose_name_plural = 'أقسام الصفحة الرئيسية'

    def __str__(self):
        return self.title_ar or (self.category.name_ar if self.category else self.get_type_display())

    def clean(self):
        errors = self.date_errors()
        if self.type == SectionType.CATEGORY:
            if not self.category_id:
                errors['category'] = 'اختر التصنيف الذي يعرضه هذا القسم.'
        else:
            # A leftover category would delete this section together with it.
            self.category = None
            if not self.title_ar:
                errors['title_ar'] = 'اكتب عنوان القسم بالعربية.'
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


def banner_upload_path(instance, filename):
    # A new name each time: browsers and Cloudflare keep an image for a year.
    return f'banners/{uuid.uuid4().hex}.webp'


class HomeBanner(Scheduled):
    """
    An advertisement in the banner of a spotlight section, beside its apps.
    """
    section = models.ForeignKey(HomeSection, on_delete=models.CASCADE, related_name='banners')
    sort_order = models.PositiveIntegerField(
        'ترتيب العرض', default=LAST, help_text='الأصغر أولًا، مع تطبيقات القسم في ترتيب واحد.'
    )
    badge = models.CharField(
        'الوسم', max_length=20, choices=Badge.choices, blank=True, default=Badge.AD,
        help_text='اختر «إعلان» لكل ما له مقابل، حتى يعرف الزائر أنه إعلان.'
    )
    title_ar = models.CharField(
        'العنوان بالعربية', max_length=80,
        help_text='مطلوب حتى لو كان النص داخل الصورة، لأن قارئ الشاشة يقرؤه للمكفوفين.'
    )
    title_en = models.CharField('العنوان بالإنجليزية', max_length=80, blank=True)
    title_ur = models.CharField('العنوان بالأردية', max_length=80, blank=True)
    subtitle_ar = models.CharField('سطر تحت العنوان بالعربية', max_length=140, blank=True)
    subtitle_en = models.CharField('سطر تحت العنوان بالإنجليزية', max_length=140, blank=True)
    subtitle_ur = models.CharField('سطر تحت العنوان بالأردية', max_length=140, blank=True)
    button_ar = models.CharField(
        'نص الزر بالعربية', max_length=30, blank=True, help_text='مثل: سجّل الآن. اتركه فارغًا لإعلان بلا زر.'
    )
    button_en = models.CharField('نص الزر بالإنجليزية', max_length=30, blank=True)
    button_ur = models.CharField('نص الزر بالأردية', max_length=30, blank=True)
    show_text = models.BooleanField(
        'أظهر النص فوق الصورة', default=True,
        help_text='ألغه إذا كان التصميم جاهزًا والنص مكتوبًا داخل الصورة.'
    )
    image_wide = models.ImageField(
        'صورة الكمبيوتر', upload_to=banner_upload_path, storage=R2Storage(),
        validators=[validate_image_file], blank=True,
        help_text='2560×640 بكسل، حتى 5 ميجابايت. اجعل المهم في الوسط، فالشاشات الأصغر تقص الجانبين. '
                  'بلا صورة يظهر النص على خلفية داكنة.'
    )
    image_phone = models.ImageField(
        'صورة الجوال', upload_to=banner_upload_path, storage=R2Storage(),
        validators=[validate_image_file], blank=True,
        help_text='1200×760 بكسل، حتى 5 ميجابايت. إذا تركتها فارغة تظهر صورة الكمبيوتر مقصوصة.'
    )
    link = models.URLField(
        'رابط خارجي', max_length=500, blank=True,
        help_text='رابط آمن (https)، ويفتح في صفحة جديدة. اختر وجهة واحدة، أو اترك الكل فارغًا لإعلان بلا رابط.'
    )
    app = models.ForeignKey(
        'apps.App', verbose_name='التطبيق', on_delete=models.CASCADE,
        related_name='home_banners', null=True, blank=True
    )
    category = models.ForeignKey(
        'categories.Category', verbose_name='التصنيف', on_delete=models.CASCADE,
        related_name='home_banners', null=True, blank=True
    )
    page = models.CharField('صفحة في الموقع', max_length=20, choices=SitePage.choices, blank=True)

    class Meta:
        db_table = 'home_banners'
        ordering = ['sort_order', 'id']
        verbose_name = 'إعلان'
        verbose_name_plural = 'إعلانات البنر'

    def __str__(self):
        return self.title_ar

    def clean(self):
        errors = self.date_errors()
        if not self.show_text and not self.image_wide:
            errors['image_wide'] = 'أضف الصورة، أو أظهر النص.'
        if self.image_phone and not self.image_wide:
            errors['image_wide'] = 'أضف صورة الكمبيوتر أيضًا.'
        if self.button_ar and not (self.link or self.app_id or self.category_id or self.page):
            errors['button_ar'] = 'اختر وجهة للزر، أو اترك نصه فارغًا.'
        if self.link and not self.link.startswith('https://'):
            errors['link'] = 'اكتب رابطًا آمنًا يبدأ بـ https'
        if sum(map(bool, (self.link, self.app_id, self.category_id, self.page))) > 1:
            errors['link'] = 'اختر وجهة واحدة فقط: رابطًا أو تطبيقًا أو تصنيفًا أو صفحة.'
        for name in ('image_wide', 'image_phone'):
            image = getattr(self, name)
            if image and not image._committed:  # a new upload
                small = process_main_image(image)
                if small:
                    image.file = small
                else:
                    errors[name] = 'تعذّرت قراءة هذه الصورة. جرّب حفظها من جديد بصيغة PNG أو JPG.'
        if errors:
            raise ValidationError(errors)
