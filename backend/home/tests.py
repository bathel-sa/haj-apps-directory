"""
Test cases for the home page: API, admin validation and the seed command.
"""

import time
from datetime import timedelta
from io import BytesIO, StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import ExifTags, Image

from apps.models import App
from articles.models import Article
from categories.models import Category
from developers.models import Developer
from .api import make_preview_token
from .models import HomeSection


class HomeTestCase(TestCase):
    """Shared test data: one category with three published apps and a draft."""

    maxDiff = None

    def setUp(self):
        self.developer = Developer.objects.create(name_en="Test Developer", name_ar="مطور اختبار")
        self.category = Category.objects.create(
            name_en="Rituals", name_ar="المناسك", name_ur="مناسک", slug="rituals"
        )
        self.apps = [self.create_app(f'app-{n}', sort_order=n, view_count=n) for n in (1, 2, 3)]
        self.draft = self.create_app('draft-app', status='draft', view_count=100)

    def create_app(self, slug, **fields):
        app = App.objects.create(**{
            'name_en': slug, 'name_ar': slug, 'slug': slug,
            'short_description_en': 'Text', 'short_description_ar': 'نص',
            'description_en': 'Text', 'description_ar': 'نص',
            'developer': self.developer, 'status': 'published', **fields,
        })
        app.categories.add(self.category)
        return app

    def create_collection(self, title='مجموعة', apps=None, **fields):
        section = HomeSection.objects.create(type='collection', title_ar=title, **fields)
        for number, app in enumerate(self.apps if apps is None else apps):
            section.items.create(app=app, sort_order=number)
        return section

    def get_sections(self, **params):
        response = self.client.get('/api/home/', params)
        self.assertEqual(response.status_code, 200)
        return response.json()['sections']

    def get_titles(self, **params):
        return [section['title']['ar'] for section in self.get_sections(**params)]


class HomeAPITest(HomeTestCase):

    def test_full_answer(self):
        """Test the exact JSON of every section type, in page order."""
        cards = HomeSection.objects.create(type='cards', title_ar='ماذا تحتاج الآن؟', sort_order=5)
        cards.items.create(sort_order=3, title_ar='أقرأ القرآن', icon='book-open', page='mushaf')
        cards.items.create(sort_order=2, title_ar='أبحث عن حافلة', icon='bus', category=self.category)
        cards.items.create(
            sort_order=1, title_ar='أحتاج إسعافًا', title_en='I need an ambulance',
            icon='ambulance', app=self.apps[0]
        )
        auto = HomeSection.objects.create(
            type='auto', title_ar='الأكثر مشاهدة', auto_rule='most_viewed', sort_order=4
        )
        collection = self.create_collection(
            'قبل السفر', reversed(self.apps), title_en='Before you travel', sort_order=3
        )
        category = HomeSection.objects.create(
            type='category', category=self.category, visible_count=3, sort_order=2
        )
        spotlight = HomeSection.objects.create(
            type='spotlight', title_ar='تطبيق الأسبوع', title_en='App of the week',
            title_ur='ہفتے کی ایپ', subtitle_ar='السبب', sort_order=1
        )
        spotlight.items.create(app=self.apps[1])

        empty = {'ar': '', 'en': '', 'ur': ''}
        sections = self.get_sections()
        self.assertEqual([section.pop('articles') for section in sections], [[]] * 5)
        self.assertEqual(sections, [
            {
                'id': spotlight.id, 'type': 'spotlight',
                'title': {'ar': 'تطبيق الأسبوع', 'en': 'App of the week', 'ur': 'ہفتے کی ایپ'},
                'subtitle': {'ar': 'السبب', 'en': '', 'ur': ''},
                'category': None, 'visible_count': 6, 'apps': ['app-2'], 'cards': [],
                'slides': [{'app': 'app-2'}],
            },
            {
                'id': category.id, 'type': 'category',
                'title': {'ar': 'المناسك', 'en': 'Rituals', 'ur': 'مناسک'},
                'subtitle': empty, 'category': 'rituals', 'visible_count': 3,
                'apps': ['app-1', 'app-2', 'app-3'], 'cards': [], 'slides': [],
            },
            {
                'id': collection.id, 'type': 'collection',
                'title': {'ar': 'قبل السفر', 'en': 'Before you travel', 'ur': 'قبل السفر'},
                'subtitle': empty, 'category': None, 'visible_count': 6,
                'apps': ['app-3', 'app-2', 'app-1'], 'cards': [], 'slides': [],
            },
            {
                'id': auto.id, 'type': 'auto',
                'title': {'ar': 'الأكثر مشاهدة', 'en': 'الأكثر مشاهدة', 'ur': 'الأكثر مشاهدة'},
                'subtitle': empty, 'category': None, 'visible_count': 6,
                'apps': self.published_slugs('-view_count'), 'cards': [], 'slides': [],
            },
            {
                'id': cards.id, 'type': 'cards',
                'title': {'ar': 'ماذا تحتاج الآن؟', 'en': 'ماذا تحتاج الآن؟', 'ur': 'ماذا تحتاج الآن؟'},
                'subtitle': empty, 'category': None, 'visible_count': 6, 'apps': [], 'slides': [],
                'cards': [
                    {
                        'title': {'ar': 'أحتاج إسعافًا', 'en': 'I need an ambulance', 'ur': 'أحتاج إسعافًا'},
                        'icon': 'ambulance', 'link_type': 'app', 'target': 'app-1',
                    },
                    {
                        'title': {'ar': 'أبحث عن حافلة', 'en': 'أبحث عن حافلة', 'ur': 'أبحث عن حافلة'},
                        'icon': 'bus', 'link_type': 'category', 'target': 'rituals',
                    },
                    {
                        'title': {'ar': 'أقرأ القرآن', 'en': 'أقرأ القرآن', 'ur': 'أقرأ القرآن'},
                        'icon': 'book-open', 'link_type': 'page', 'target': 'mushaf',
                    },
                ],
            },
        ])

    def test_articles(self):
        section = HomeSection.objects.create(type='articles', title_ar='المقالات')
        today = timezone.localdate()
        for number, (slug, status) in enumerate([('one', 'published'), ('draft', 'draft'), ('two', 'published')]):
            self.assertEqual(self.get_sections(), [])  # one article is not a section
            Article.objects.create(slug=slug, title=slug, summary='سطر', status=status, published_at=today, sort_order=number)
        found, = self.get_sections()
        self.assertEqual((found['id'], found['type'], found['apps']), (section.id, 'articles', []))
        self.assertEqual([article['slug'] for article in found['articles']], ['one', 'two'])
        self.assertEqual(found['articles'][0]['title'], 'one')
        found, = self.get_sections(preview=make_preview_token())
        self.assertEqual([article['slug'] for article in found['articles']], ['one', 'draft', 'two'])

    def published_slugs(self, order):
        # The migrations of `apps` fill the test database with apps too.
        apps = App.objects.filter(status='published').order_by(order, 'sort_order', 'name_en')
        return list(apps.values_list('slug', flat=True))

    def test_newest_rule(self):
        HomeSection.objects.create(type='auto', title_ar='وصل حديثًا')
        self.assertEqual(self.get_sections()[0]['apps'][:3], ['app-3', 'app-2', 'app-1'])

    def test_top_rated_rule(self):
        """Test that only rated apps are in, and that five ratings do not beat two hundred."""
        HomeSection.objects.create(type='auto', title_ar='الأعلى تقييمًا', auto_rule='top_rated')
        App.objects.update(avg_rating=0, review_count=0)
        for slug, average, count in (('app-1', 5, 5), ('app-2', 4.7, 200)):
            App.objects.filter(slug=slug).update(avg_rating=average, review_count=count)
        self.assertEqual(self.get_sections(), [])

        App.objects.filter(slug='app-3').update(avg_rating=2, review_count=60)
        App.objects.filter(slug='draft-app').update(avg_rating=5, review_count=900)
        self.assertEqual(self.get_sections()[0]['apps'], ['app-2', 'app-1', 'app-3'])

    def test_expert_and_poll(self):
        for section_type, minimum in (('expert', 1), ('poll', 2)):
            for count in range(3):
                section = HomeSection.objects.create(
                    type=section_type, title_ar=f'{section_type} {count}', subtitle_ar='السطر'
                )
                for app in [*self.apps[:count], self.draft]:
                    section.items.create(app=app)
            sections = [s for s in self.get_sections() if s['type'] == section_type]
            self.assertEqual(
                [(s['title']['ar'], s['subtitle']['ar'], s['apps']) for s in sections],
                [(f'{section_type} {count}', 'السطر', ['app-1', 'app-2'][:count])
                 for count in range(minimum, 3)],
            )

    def test_hidden_and_scheduled_sections(self):
        now = timezone.now()
        hour = timedelta(hours=1)
        self.create_collection('ظاهر', starts_at=now - hour, ends_at=now + hour)
        self.create_collection('مخفي', is_active=False)
        self.create_collection('لم يبدأ', starts_at=now + hour)
        self.create_collection('انتهى', ends_at=now - hour)

        self.assertEqual(self.get_titles(), ['ظاهر'])
        self.assertEqual(
            self.get_titles(preview=make_preview_token()), ['ظاهر', 'مخفي', 'لم يبدأ']
        )

    def test_bad_and_expired_preview_tokens(self):
        self.create_collection('ظاهر')
        self.create_collection('مخفي', is_active=False)
        with mock.patch('django.core.signing.time.time', return_value=time.time() - 25 * 3600):
            expired = make_preview_token()

        for token in ('', 'bad', 'سيئ', make_preview_token() + 'x', expired):
            with self.subTest(token=token):
                self.assertEqual(self.get_titles(preview=token), ['ظاهر'])

    def test_only_published_apps_count(self):
        """Test that drafts are left out, and sections with too little content with them."""
        self.create_collection('كافٍ', [self.draft, *self.apps])
        self.create_collection('أقل من ثلاثة', [self.draft, *self.apps[:2]])
        self.create_collection('مكرر', [self.apps[0]] * 3)
        spotlight = HomeSection.objects.create(type='spotlight', title_ar='بارز')
        spotlight.items.create(app=self.draft)
        cards = HomeSection.objects.create(type='cards', title_ar='بطاقات')
        cards.items.create(title_ar='مسودة', icon='bus', app=self.draft)
        cards.items.create(title_ar='صفحة', icon='bus', page='live')

        sections = self.get_sections()
        self.assertEqual([section['title']['ar'] for section in sections], ['كافٍ'])
        self.assertEqual(sections[0]['apps'], ['app-1', 'app-2', 'app-3'])

    def test_category_section_is_left_out(self):
        """Test a category that is not active, or has fewer than three published apps."""
        HomeSection.objects.create(type='category', category=self.category)
        Category.objects.filter(pk=self.category.pk).update(is_active=False)
        self.assertEqual(self.get_sections(), [])

        Category.objects.filter(pk=self.category.pk).update(is_active=True)
        self.assertEqual(self.get_titles(), ['المناسك'])

        App.objects.filter(slug='app-1').update(status='draft')
        self.assertEqual(self.get_sections(), [])

    def create_banner(self, section, title='إعلان', **fields):
        return section.banners.create(**{'title_ar': title, **fields})

    def test_banners_and_apps_in_one_order(self):
        now, hour = timezone.now(), timedelta(hours=1)
        section = HomeSection.objects.create(type='spotlight', title_ar='بنر')
        self.create_banner(section, 'بلا رابط', sort_order=1)
        section.items.create(app=self.apps[0], sort_order=2)
        self.create_banner(
            section, 'رابط', sort_order=3, title_en='Link', subtitle_ar='سطر', button_ar='سجّل',
            badge='initiative', show_text=False, link='https://example.org/a',
            image_wide='banners/wide.webp', image_phone='banners/phone.webp', ends_at=now + hour,
        )
        self.create_banner(section, 'صفحة', sort_order=4, page='live')
        self.create_banner(section, 'تصنيف', sort_order=4, category=self.category)
        self.create_banner(section, 'مسودة', app=self.draft)
        self.create_banner(section, 'مخفي', is_active=False)
        self.create_banner(section, 'لم يبدأ', starts_at=now + hour)
        self.create_banner(section, 'انتهى', ends_at=now - hour)

        def titles(**params):
            [found] = self.get_sections(**params)
            return [slide.get('app') or slide['title']['ar'] for slide in found['slides']]

        self.assertEqual(titles(), ['بلا رابط', 'app-1', 'رابط', 'صفحة', 'تصنيف'])
        self.assertEqual(titles(preview=make_preview_token())[5:], ['مخفي', 'لم يبدأ'])
        [found] = self.get_sections()
        self.assertEqual(found['apps'], ['app-1'])
        self.assertEqual([(s['link_type'], s['target']) for s in found['slides'] if 'app' not in s], [
            ('', ''), ('url', 'https://example.org/a'), ('page', 'live'), ('category', 'rituals'),
        ])
        slide = found['slides'][2]
        self.assertTrue(slide.pop('image_wide').endswith('/banners/wide.webp'))
        self.assertTrue(slide.pop('image_phone').endswith('/banners/phone.webp'))
        self.assertEqual(slide, {
            'title': {'ar': 'رابط', 'en': 'Link', 'ur': 'رابط'},
            'subtitle': {'ar': 'سطر', 'en': '', 'ur': ''},
            'button': {'ar': 'سجّل', 'en': '', 'ur': ''},
            'badge': 'initiative', 'show_text': False,
            'link_type': 'url', 'target': 'https://example.org/a',
        })

    def test_banner_without_apps(self):
        section = HomeSection.objects.create(type='spotlight', title_ar='بنر')
        self.assertEqual(self.get_sections(), [])
        self.create_banner(section)
        self.assertEqual(self.get_titles(), ['بنر'])

    def test_query_count_does_not_grow(self):
        def create_sections():
            self.create_collection()
            HomeSection.objects.create(type='category', category=self.category)
            HomeSection.objects.create(type='auto', title_ar='الأحدث')
            cards = HomeSection.objects.create(type='cards', title_ar='بطاقات')
            cards.items.create(title_ar='تصنيف', icon='bus', category=self.category)
            cards.items.create(title_ar='تطبيق', icon='bus', app=self.apps[0])
            banners = HomeSection.objects.create(type='spotlight', title_ar='بنر')
            self.create_banner(banners, app=self.apps[0])
            self.create_banner(banners, category=self.category)

        # sections, category, its apps, items, their apps, their categories, all published apps,
        # banners, their apps, their categories
        for _ in range(2):
            create_sections()
            with self.assertNumQueries(10):
                self.get_sections()

    def test_cover_color_in_app_list_and_detail(self):
        App.objects.filter(slug='app-1').update(cover_color='#1d6a5c')
        apps = {app['slug']: app for app in self.client.get('/api/apps/').json()['results']}
        self.assertEqual(apps['app-1']['cover_color'], '#1d6a5c')
        self.assertEqual(apps['app-2']['cover_color'], '')
        self.assertEqual(self.client.get('/api/apps/app-1').json()['cover_color'], '#1d6a5c')
        self.assertEqual(self.client.get('/api/apps/app-2').json()['cover_color'], '')


class HomeAdminTest(HomeTestCase):

    def setUp(self):
        super().setUp()
        self.client.force_login(
            get_user_model().objects.create_superuser('editor', 'editor@example.com', 'password')
        )
        self.add_url = reverse('admin:home_homesection_add')
        self.list_url = reverse('admin:home_homesection_changelist')

    def post(self, items=(), url=None, banners=(), **fields):
        data = {
            'title_ar': 'قسم', 'auto_rule': 'newest', 'visible_count': 6, 'sort_order': 0,
            'is_active': 'on', 'items-TOTAL_FORMS': len(items), 'items-INITIAL_FORMS': 0,
            'banners-TOTAL_FORMS': len(banners), 'banners-INITIAL_FORMS': 0, **fields,
        }
        for prefix, rows in (('items', items), ('banners', banners)):
            for number, row in enumerate(rows):
                for field, value in {'sort_order': 0, **row}.items():
                    data[f'{prefix}-{number}-{field}'] = value
        return self.client.post(url or self.add_url, data)

    def assertRejected(self, message, *args, **kwargs):
        response = self.post(*args, **kwargs)
        self.assertContains(response, message)
        self.assertFalse(HomeSection.objects.exists())

    def test_pages_are_arabic(self):
        section = self.create_collection('قبل السفر')
        pages = {
            self.list_url: [
                'أقسام الصفحة الرئيسية', 'قبل السفر', 'مجموعة مختارة', 'ترتيب العرض', 'نشط',
                'يبدأ في', 'معاينة الموقع', 'https://hajapps.org/ar?preview=',
            ],
            self.add_url: ['إضافة قسم', 'نوع القسم', 'العنوان بالعربية', 'section_form.js'],
            reverse('admin:home_homesection_change', args=[section.pk]): [
                'تعديل قسم', 'المعلومات الأساسية', 'وافق كتابةً', 'تطبيقات القسم أو بطاقاته', 'app-1',
                'إعلانات البنر', 'صورة الجوال', 'الوجهة عند الضغط',
            ],
            reverse('admin:home_homesection_delete', args=[section.pk]): ['قبل السفر'],
            reverse('admin:index'): ['أقسام الصفحة الرئيسية'],
            reverse('admin:apps_app_change', args=[self.apps[0].pk]): ['لون الغلاف', 'type="color"'],
        }
        for url, texts in pages.items():
            with self.subTest(url=url):
                response = self.client.get(url)
                for text in texts:
                    self.assertContains(response, text)

    def test_list_counts_and_quick_edit(self):
        section = self.create_collection(apps=[self.draft, *self.apps])
        cards = HomeSection.objects.create(type='cards', title_ar='بطاقات', sort_order=1)
        category = HomeSection.objects.create(type='category', category=self.category, sort_order=2)
        response = self.client.get(self.list_url)
        self.assertContains(response, '<td class="field-content_count">3</td>', count=2, html=True)
        self.assertContains(response, '<td class="field-content_count">0</td>', html=True)

        response = self.client.post(self.list_url, {
            'form-TOTAL_FORMS': 3, 'form-INITIAL_FORMS': 3, '_save': '1',
            'form-0-id': section.pk, 'form-0-sort_order': 9,
            'form-1-id': cards.pk, 'form-1-sort_order': 1, 'form-1-is_active': 'on',
            'form-2-id': category.pk, 'form-2-sort_order': 2, 'form-2-is_active': 'on',
        })
        self.assertRedirects(response, self.list_url)
        section.refresh_from_db()
        self.assertEqual((section.sort_order, section.is_active), (9, False))

    def test_preview_link_works(self):
        self.create_collection('مخفي', is_active=False)
        url = self.client.get(self.list_url).context['preview_url']
        self.assertEqual(self.get_titles(preview=url.split('preview=')[1]), ['مخفي'])

    def test_valid_sections_are_saved(self):
        app, category = self.apps[0].pk, self.category.pk
        for data in (
            {'type': 'category', 'title_ar': '', 'category': category},
            {'type': 'auto'},
            {'type': 'articles'},
            {'type': 'spotlight', 'items': [{'app': app}], 'banners': [{'title_ar': 'إعلان', 'show_text': 'on'}]},
            {'type': 'expert', 'items': [{'app': app}]},
            {'type': 'poll', 'items': [{'app': app}, {'app': self.apps[1].pk}]},
            {'type': 'cards', 'items': [
                {'title_ar': 'بطاقة', 'icon': 'bus', 'page': 'haram-map'},
                {'title_ar': 'بطاقة', 'icon': 'bus', 'category': category},
            ]},
        ):
            with self.subTest(type=data['type']):
                self.assertRedirects(self.post(**data), self.list_url)

    def test_validation_messages(self):
        app = self.apps[0].pk
        self.assertRejected('اختر التصنيف الذي يعرضه هذا القسم.', type='category')
        self.assertRejected('اكتب عنوان القسم بالعربية.', type='auto', title_ar='')
        self.assertRejected('أقل عدد هو 3.', type='auto', visible_count=2)
        self.assertRejected('أكبر عدد هو 12.', type='auto', visible_count=13)
        self.assertRejected(
            'يجب أن يكون وقت الانتهاء بعد وقت البدء.', type='auto',
            starts_at_0='2027-05-02', starts_at_1='10:00', ends_at_0='2027-05-01', ends_at_1='10:00',
        )
        for section_type in ('spotlight', 'collection', 'expert', 'poll'):
            self.assertRejected('اختر التطبيق.', [{'title_ar': 'نص'}], type=section_type)

        card = {'title_ar': 'بطاقة', 'icon': 'bus', 'app': app}
        one_target = 'اختر وجهة واحدة فقط للبطاقة: تطبيقًا أو تصنيفًا أو صفحة.'
        self.assertRejected('اكتب عنوان البطاقة بالعربية.', [{**card, 'title_ar': ''}], type='cards')
        self.assertRejected('اختر أيقونة البطاقة.', [{**card, 'icon': ''}], type='cards')
        self.assertRejected(one_target, [{**card, 'app': ''}], type='cards')
        self.assertRejected(one_target, [{**card, 'page': 'live'}], type='cards')

    def upload(self, name='banner.png', size=(3000, 800), cut=None, extra=0, exif=None):
        file = BytesIO()
        # Pillow finds nothing wrong with a cut JPEG until it reads the pixels
        Image.new('RGB', size, '#1d6a5c').save(file, 'JPEG' if cut or exif else 'PNG', exif=exif or b'')
        return SimpleUploadedFile(name, file.getvalue()[:cut] + b'0' * extra, 'image/png')

    def test_banner_is_saved_with_small_images(self):
        saved = {}
        turned = Image.Exif()
        turned[ExifTags.Base.Orientation] = 6  # a phone held on its side

        def save(storage, name, content):
            saved[name] = Image.open(BytesIO(content.read()))
            return name

        with mock.patch('core.storage.R2Storage._save', save), \
                mock.patch('core.storage.R2Storage.exists', return_value=False):
            response = self.post(type='spotlight', banners=[{
                'title_ar': 'إعلان', 'is_active': 'on', 'link': 'https://example.org',
                'image_wide': self.upload(), 'image_phone': self.upload('ph.jpg', (380, 600), exif=turned),
            }])
            self.assertRedirects(response, self.list_url)
            banner = HomeSection.objects.get().banners.get()
            self.assertEqual({(image.format, image.size) for image in saved.values()},
                             {('WEBP', (2560, 683)), ('WEBP', (600, 380))})
            self.assertRegex(banner.image_wide.name, r'^banners/[0-9a-f]{32}\.webp$')
            banner.title_ar = 'عنوان آخر'
            banner.full_clean()
            banner.save()
            self.assertEqual(len(saved), 2, 'the images are not sent again')

    def test_banner_validation(self):
        banner = {'title_ar': 'إعلان', 'show_text': 'on'}
        one = 'اختر وجهة واحدة فقط: رابطًا أو تطبيقًا أو تصنيفًا أو صفحة.'
        for message, fields in (
            ('أضف الصورة، أو أظهر النص.', {'show_text': ''}),
            ('أضف صورة الكمبيوتر أيضًا.', {'image_phone': self.upload()}),
            ('تعذّرت قراءة هذه الصورة.', {'image_wide': self.upload(cut=2000)}),
            ('الصورة أكبر من 5 ميجابايت.', {'image_wide': self.upload(extra=5 * 1024 * 1024)}),
            ('اختر وجهة للزر', {'button_ar': 'سجّل'}),
            (one, {'link': 'https://example.org', 'page': 'live'}),
            (one, {'app': self.apps[0].pk, 'category': self.category.pk}),
            ('اكتب رابطًا آمنًا يبدأ بـ https', {'link': 'http://example.org'}),
            ('name="banners-0-link" value="javascript:alert(1)"', {'link': 'javascript:alert(1)'}),
            ('يجب أن يكون وقت الانتهاء بعد وقت البدء.', {
                'starts_at_0': '2027-05-02', 'starts_at_1': '10:00',
                'ends_at_0': '2027-05-01', 'ends_at_1': '10:00',
            }),
        ):
            with self.subTest(fields=fields):
                self.assertRejected(message, type='spotlight', banners=[{**banner, **fields}])

    def test_number_of_apps(self):
        apps = [{'app': self.create_app(f'more-{n}').pk} for n in range(7)]
        for items in ([], apps):
            self.assertRejected('من تطبيق واحد إلى 6', items, type='expert')
        for items in (apps[:1], apps[:1] * 2, apps[:5]):
            self.assertRejected('من تطبيقين إلى 4', items, type='poll')

    def test_poll_result_on_the_page_of_a_poll(self):
        poll = HomeSection.objects.create(type='poll', title_ar='سؤال', is_active=False)
        for app in self.apps[:2]:
            poll.items.create(app=app)
        poll.votes.create(app=self.apps[0], device='secret-hash')
        response = self.client.get(reverse('admin:home_homesection_change', args=[poll.pk]))
        for text in ('نتيجة التصويت', 'عدد الأصوات: 1', 'app-1: 100%', 'app-2: 0%'):
            self.assertContains(response, text)
        self.assertNotContains(response, 'secret-hash')

        other = self.create_collection()
        response = self.client.get(reverse('admin:home_homesection_change', args=[other.pk]))
        self.assertNotContains(response, 'نتيجة التصويت')

    def test_count_of_a_top_rated_list(self):
        App.objects.update(review_count=0)
        App.objects.filter(slug='app-1').update(review_count=5)
        HomeSection.objects.create(type='auto', title_ar='قائمة', auto_rule='top_rated')
        response = self.client.get(self.list_url)
        self.assertContains(response, '<td class="field-content_count">1</td>', html=True)

    def test_items_are_checked_against_the_submitted_type(self):
        section = self.create_collection(apps=[])
        url = reverse('admin:home_homesection_change', args=[section.pk])
        response = self.post([{'app': self.apps[0].pk}], url, type='cards')
        self.assertContains(response, 'اختر أيقونة البطاقة.')

    def test_type_change_clears_the_category(self):
        """Test that deleting a category cannot delete a section of another type."""
        section = HomeSection(type='auto', title_ar='قائمة', category=self.category)
        section.full_clean()
        self.assertIsNone(section.category_id)

    def test_dates_are_in_makkah_time(self):
        self.post(type='auto', starts_at_0='2027-05-01', starts_at_1='10:00')
        section = HomeSection.objects.get()
        self.assertEqual(section.starts_at.isoformat(), '2027-05-01T07:00:00+00:00')
        response = self.client.get(reverse('admin:home_homesection_change', args=[section.pk]))
        self.assertContains(response, 'value="10:00:00"')

    def test_cover_color_validation(self):
        app = self.apps[0]
        app.cover_color = 'red'
        with self.assertRaisesMessage(ValidationError, 'اكتب اللون بهذه الصيغة'):
            app.clean_fields(exclude=['application_icon', 'main_image_en', 'main_image_ar'])


class SeedHomeTest(HomeTestCase):

    def seed(self):
        call_command('seed_home', stdout=StringIO())

    def test_seed_twice(self):
        rituals = Category.objects.create(
            name_en='Rituals and Guidance', name_ar='المناسك والإرشاد', slug='rituals-and-guidance'
        )
        for slug in ('nusuk', 'tawakkalna', 'hhr-train', 'haramain-platform', 'asefne'):
            self.create_app(slug).categories.add(rituals)
        App.objects.filter(slug='nusuk').update(cover_color='#000000')
        updated_at = App.objects.get(slug='asefne').updated_at

        self.seed()
        sections = self.get_sections()
        self.assertEqual(
            [(section['type'], section['title']['ar'], section['apps']) for section in sections],
            [
                ('spotlight', 'تطبيق الأسبوع', ['haramain-platform']),
                ('collection', 'قبل السفر', ['nusuk', 'tawakkalna', 'hhr-train']),
                ('category', 'المناسك والإرشاد',
                 ['asefne', 'haramain-platform', 'hhr-train', 'nusuk', 'tawakkalna']),
                ('cards', 'ماذا تحتاج الآن؟', []),
            ]
        )
        self.assertEqual([card['target'] for card in sections[3]['cards']], ['asefne', 'mushaf'])

        self.assertFalse(HomeSection.objects.get(type='poll').is_active)
        self.assertFalse(HomeSection.objects.filter(type='expert').exists())

        colors = dict(App.objects.values_list('slug', 'cover_color'))
        self.assertEqual(colors['asefne'], '#a82a2c')
        self.assertEqual(colors['nusuk'], '#000000')
        self.assertEqual(App.objects.get(slug='asefne').updated_at, updated_at)

        HomeSection.objects.filter(type='cards').delete()
        count = HomeSection.objects.count()
        self.seed()
        self.assertEqual(HomeSection.objects.count(), count)

    def test_seeded_sections_are_valid(self):
        self.seed()
        for section in HomeSection.objects.all():
            section.full_clean()
