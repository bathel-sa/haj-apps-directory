import re
import uuid

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator
from django.db import models
from django.utils import timezone
from apps.models import App
from apps.validators import validate_image_file
from core.models import BaseModel
from core.storage import R2Storage
from core.utils.image_processing import shrink_upload

# shortcut: one size for the page and for the small pictures of the list, add a small one when the list grows long
IMAGE_SIZE = 1600
UNREADABLE_IMAGE = 'تعذّرت قراءة هذه الصورة. جرّب حفظها من جديد بصيغة PNG أو JPG.'


class Status(models.TextChoices):
    DRAFT = 'draft', 'مسودة'
    PUBLISHED = 'published', 'منشور'


class PartType(models.TextChoices):
    TEXT = 'text', 'عنوان ونص'
    BULLETS = 'bullets', 'نقاط'
    STEPS = 'steps', 'خطوات'
    IMAGE = 'image', 'صورة'
    APPS = 'apps', 'تطبيقات'
    NOTE = 'note', 'تنبيه'
    CALLS = 'calls', 'أرقام اتصال'
    CHECKLIST = 'checklist', 'قائمة تجهيز'
    FAQ = 'faq', 'أسئلة شائعة'
    SOURCES = 'sources', 'مصادر'


def last_place():
    return (Article.objects.aggregate(last=models.Max('sort_order'))['last'] or 0) + 1


def image_upload_path(instance, filename):
    # A new name each time: browsers and Cloudflare keep an image for a year.
    return f'articles/{uuid.uuid4().hex}.webp'


class Article(BaseModel):
    """
    An article in Arabic. The site shows the articles in this order, the first one large.
    """
    title = models.CharField('العنوان', max_length=120)
    summary = models.CharField(
        'السطر تحت العنوان', max_length=200, help_text='يظهر في قائمة المقالات وفي نتائج قوقل.'
    )
    slug = models.SlugField(
        'الرابط', max_length=80, unique=True,
        help_text='كلمات إنجليزية بينها شرطة، مثل first-umrah-apps. '
                  'لا تغيّره بعد النشر، فالروابط القديمة تتوقف.'
    )
    reviewer = models.CharField(
        'راجعه (الاسم والصفة)', max_length=120, blank=True,
        help_text='شخص حقيقي راجع المقال ووافق على نشر اسمه. إن تركته فارغًا يظهر «فريق قاصد» وحده.'
    )
    image = models.ImageField(
        'صورة المقال', upload_to=image_upload_path, storage=R2Storage(),
        validators=[validate_image_file], blank=True,
        help_text='يفضّل 1600×1000 بكسل، حتى 5 ميجابايت.'
    )
    # Where the important part of the image is, in percent from the left and from the top
    focus_x = models.PositiveSmallIntegerField(default=50, validators=[MaxValueValidator(100)])
    focus_y = models.PositiveSmallIntegerField(default=50, validators=[MaxValueValidator(100)])
    status = models.CharField('الحالة', max_length=20, choices=Status.choices, default=Status.DRAFT)
    published_at = models.DateField(
        'تاريخ النشر', null=True, blank=True,
        help_text='يظهر مع المقال. إن تركته فارغًا يوضع تاريخ اليوم عند النشر، '
                  'وإن اخترت يومًا قادمًا ظهر المقال فيه.'
    )
    sort_order = models.PositiveIntegerField('الترتيب', default=last_place)

    class Meta:
        db_table = 'articles'
        ordering = ['sort_order', '-id']
        verbose_name = 'مقال'
        verbose_name_plural = 'المقالات'

    def __str__(self):
        return self.title

    def clean(self):
        if self.status == Status.PUBLISHED and not self.published_at:
            self.published_at = timezone.localdate()
        if not shrink_upload(self.image, IMAGE_SIZE):
            raise ValidationError({'image': UNREADABLE_IMAGE})


# What a row of each type holds: a line of text, or two values
PAIRS = (PartType.APPS, PartType.CALLS, PartType.FAQ, PartType.SOURCES)
MAX_ROWS = 60
MAX_LENGTH = 3000
LINK = re.compile(r'\[[^\]]*\]\(([^)]*)\)')
# As src/app/services/rich-text.ts reads them; a page of the site stands without its language
OUTSIDE = re.compile(r'https://[^\s()]+')
SITE_PATH = re.compile(r'/(?!(?:ar|en|ur)(?:/|$))(?:[a-z0-9_-]+(?:/[a-z0-9_-]+)*)?')
PHONE = re.compile(r'\+?[0-9]{3,15}')


def is_safe_link(target):
    return bool(OUTSIDE.fullmatch(target) or SITE_PATH.fullmatch(target))


class ArticlePart(models.Model):
    """
    One part of an article. `rows` is a list of [text] or [first, second], by type; a text can hold
    **bold** and [words](link), with a link to the outside (https://) or to a page of the site (/app/nusuk).
    """
    article = models.ForeignKey(Article, on_delete=models.CASCADE, related_name='parts')
    sort_order = models.PositiveIntegerField('الترتيب', default=1)
    type = models.CharField('النوع', max_length=20, choices=PartType.choices)
    title = models.CharField('العنوان', max_length=150, blank=True)
    rows = models.JSONField('المحتوى', default=list, blank=True)
    image = models.ImageField(
        'الصورة', upload_to=image_upload_path, storage=R2Storage(),
        validators=[validate_image_file], blank=True,
    )

    class Meta:
        db_table = 'article_parts'
        ordering = ['sort_order', 'id']
        verbose_name = 'جزء'
        verbose_name_plural = 'محتوى المقال'

    def __str__(self):
        return self.title or self.get_type_display()

    def clean(self):
        if self.type == PartType.IMAGE:
            self.rows = []
            if not self.image:
                raise ValidationError({'image': 'اختر الصورة.'})
            if not self.title:
                raise ValidationError({'title': 'اكتب وصف الصورة، لأن قارئ الشاشة يقرؤه للمكفوفين.'})
            if not shrink_upload(self.image, IMAGE_SIZE):
                raise ValidationError({'image': UNREADABLE_IMAGE})
            return
        self.image = ''
        self.rows = self._clean_rows()

    def _clean_rows(self):
        def fail(message):
            raise ValidationError({'rows': message})

        width = 2 if self.type in PAIRS else 1
        if not isinstance(self.rows, list) or not all(
            isinstance(row, list) and len(row) == width and all(isinstance(text, str) for text in row)
            for row in self.rows
        ):
            fail('المحتوى غير مكتمل. حدّث الصفحة وجرّب من جديد.')

        rows = [[text.strip() for text in row] for row in self.rows]
        rows = [row for row in rows if any(row)]
        if not rows and not (self.type == PartType.TEXT and self.title):
            fail('هذا الجزء فارغ. اكتب محتواه أو احذفه.')
        if len(rows) > MAX_ROWS or any(len(text) > MAX_LENGTH for row in rows for text in row):
            fail('هذا الجزء طويل. قسّمه إلى جزأين.')
        for target in (target for row in rows for text in row for target in LINK.findall(text)):
            if not is_safe_link(target):
                fail(f'الرابط «{target}» غير صحيح. اكتب رابطًا يبدأ بـ https')

        if self.type == PartType.APPS:
            known = set(App.objects.filter(slug__in=[slug for slug, _ in rows]).values_list('slug', flat=True))
            if not all(slug in known for slug, _ in rows):
                fail('اختر التطبيق في كل سطر.')
        elif self.type == PartType.CALLS:
            rows = [[re.sub(r'[\s()-]', '', number), text] for number, text in rows]
            if not all(PHONE.fullmatch(number) and text for number, text in rows):
                fail('اكتب في كل سطر الرقم، ومتى يتصل به القارئ.')
        elif self.type == PartType.FAQ and not all(all(row) for row in rows):
            fail('اكتب لكل سؤال جوابه.')
        elif self.type == PartType.SOURCES and not all(name and url.startswith('https://') for name, url in rows):
            fail('اكتب لكل مصدر اسمه، ورابطًا يبدأ بـ https')
        return rows
