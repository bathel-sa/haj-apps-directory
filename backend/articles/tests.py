"""
Test cases for the articles: API, admin validation and the seed command.
"""

import json
from datetime import timedelta
from io import BytesIO, StringIO
from unittest import mock
from zoneinfo import ZoneInfo

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import Image, features

from apps.models import App
from developers.models import Developer
from home.api import make_preview_token
from .models import Article, ArticlePart


def today():
    return timezone.localdate(timezone=ZoneInfo('Asia/Riyadh'))


class ArticleTestCase(TestCase):

    def create(self, slug, status='published', **fields):
        return Article.objects.create(**{
            'slug': slug, 'title': slug, 'summary': 'سطر', 'status': status, 'published_at': today(), **fields
        })

    def get_slugs(self, **params):
        response = self.client.get('/api/articles/', params)
        self.assertEqual(response.status_code, 200)
        return [article['slug'] for article in response.json()['results']]


class ArticlesAPITest(ArticleTestCase):

    def test_order_and_what_is_shown(self):
        self.create('second', sort_order=2)
        self.create('first', sort_order=1)
        self.create('draft', status='draft', sort_order=3)
        self.create('coming', published_at=today() + timedelta(days=2), sort_order=4)
        self.create('last')

        self.assertEqual(self.get_slugs(), ['first', 'second', 'last'])
        everything = ['first', 'second', 'draft', 'coming', 'last']
        self.assertEqual(self.get_slugs(preview=make_preview_token()), everything)
        self.assertEqual(self.get_slugs(preview='bad'), ['first', 'second', 'last'])

    def test_one_article(self):
        article = self.create('one', title='عنوان', reviewer='اسم', focus_x=20, focus_y=80, image='articles/a.webp')
        article.parts.create(sort_order=2, type='note', rows=[['تنبيه']])
        article.parts.create(sort_order=1, type='text', title='أولًا', rows=[['نص']])
        answer = self.client.get('/api/articles/one').json()
        self.assertTrue(answer.pop('image').endswith('/articles/a.webp'))
        self.assertTrue(answer.pop('updated').startswith(article.updated_at.date().isoformat()))
        card = answer.pop('card')
        self.assertEqual(answer, {
            'slug': 'one', 'title': 'عنوان', 'summary': 'سطر', 'focus': [20, 80],
            'date': today().isoformat(), 'reviewer': 'اسم',
            'parts': [
                {'type': 'text', 'title': 'أولًا', 'rows': [['نص']], 'image': ''},
                {'type': 'note', 'title': '', 'rows': [['تنبيه']], 'image': ''},
            ],
        })

        article.title = 'عنوان آخر'
        article.save()
        self.assertNotEqual(self.client.get('/api/articles/one').json()['card'], card)

    @mock.patch('core.storage.R2Storage._open')
    def test_card_for_chats(self, open_file):
        picture = BytesIO()
        Image.new('RGB', (1600, 1000), 'red').save(picture, 'WEBP')
        open_file.return_value = ContentFile(picture.getvalue())
        self.assertTrue(features.check('fribidi'), 'without it the Arabic letters do not join')
        self.create('draft', status='draft')
        self.create('one', title='كلمة ' * 24, image='articles/a.webp')
        self.create('plain')
        for slug in ('one', 'plain'):
            answer = self.client.get(f'/api/articles/{slug}/card.jpg')
            self.assertEqual(answer['Content-Type'], 'image/jpeg')
            self.assertIn('public', answer['Cache-Control'])
            self.assertEqual(Image.open(BytesIO(answer.content)).size, (1200, 630))
        self.assertEqual(self.client.get('/api/articles/draft/card.jpg').status_code, 404)

    def test_draft_opens_with_a_token_alone(self):
        self.create('draft', status='draft')
        self.assertEqual(self.client.get('/api/articles/draft').status_code, 404)
        self.assertEqual(self.client.get('/api/articles/nothing').status_code, 404)
        answer = self.client.get('/api/articles/draft', {'preview': make_preview_token()})
        self.assertEqual(answer.status_code, 200)


class ArticlePartTest(ArticleTestCase):

    def setUp(self):
        developer = Developer.objects.create(name_en='Test', name_ar='اختبار')
        App.objects.create(
            name_en='app-one', name_ar='تطبيق', slug='app-one', developer=developer, status='published',
            short_description_en='Text', short_description_ar='نص', description_en='Text', description_ar='نص',
        )
        self.article = self.create('one')

    def clean(self, part_type, rows, title=''):
        part = ArticlePart(article=self.article, type=part_type, rows=rows, title=title)
        part.full_clean()
        return part.rows

    def test_good_rows(self):
        for part_type, rows, kept in (
            ('text', [[' نص '], ['']], [['نص']]),
            ('steps', [['[نسك](/app/nusuk) ثم [الوزارة](https://haj.gov.sa/ar)']], None),
            ('apps', [['app-one', ''], ['', '']], [['app-one', '']]),
            ('calls', [['+966 (92) 000-2814', 'المركز'], ['911', 'الطوارئ']],
             [['+966920002814', 'المركز'], ['911', 'الطوارئ']]),
            ('faq', [['سؤال؟', 'جواب\nفي سطرين']], None),
            ('sources', [['الوزارة', 'https://haj.gov.sa']], None),
            ('note', [['[موقعنا](/) و[تطبيق](/app/arabic-one)']], None),
        ):
            with self.subTest(part_type=part_type):
                self.assertEqual(self.clean(part_type, rows), kept or rows)
        self.assertEqual(self.clean('text', [], title='عنوان وحده'), [])

    def test_bad_rows(self):
        for part_type, rows in (
            ('text', []),
            ('note', [['  ']]),
            ('text', 'نص'),
            ('text', [['a', 'b']]),
            ('text', [[1]]),
            ('text', [['نص' * 2000]]),
            ('text', [['نص']] * 61),
            ('text', [['[اضغط](javascript:alert(1))']]),
            ('text', [['[اضغط](http://haj.gov.sa)']]),
            ('text', [['[اضغط](//evil.com)']]),
            ('text', [['[اضغط](https://haj.gov.sa/my guide.pdf)']]),
            ('text', [['[اضغط](/ar/app/nusuk)']]),
            ('faq', [['س', '[اضغط](data:text/html,x)']]),
            ('faq', [['س', '']]),
            ('apps', [['unknown', 'نص']]),
            ('calls', [['اتصل', 'نص']]),
            ('calls', [['911', '']]),
            ('sources', [['الوزارة', 'http://haj.gov.sa']]),
            ('sources', [['الوزارة', 'javascript:alert(1)']]),
            ('image', []),
            ('unknown', [['نص']]),
        ):
            with self.subTest(part_type=part_type, rows=str(rows)[:40]), self.assertRaises(ValidationError):
                self.clean(part_type, rows)


class ArticleAdminTest(ArticleTestCase):

    def setUp(self):
        self.client.force_login(get_user_model().objects.create_superuser('admin', 'a@b.co', 'x'))
        uploads = mock.patch('core.storage.R2Storage._save', side_effect=lambda name, content: name)
        self.save = uploads.start()
        self.addCleanup(uploads.stop)
        exists = mock.patch('core.storage.R2Storage.exists', return_value=False)
        exists.start()
        self.addCleanup(exists.stop)

    def post(self, url, parts=(), **fields):
        data = {
            'title': 'عنوان', 'summary': 'سطر', 'slug': 'new-one', 'reviewer': '', 'focus_x': 30, 'focus_y': 40,
            'status': 'draft', 'published_at': '',
            'parts-TOTAL_FORMS': len(parts), 'parts-INITIAL_FORMS': 0, **fields,
        }
        for number, part in enumerate(parts):
            data.update({f'parts-{number}-{name}': value for name, value in part.items()})
        return self.client.post(url, data)

    def test_add_with_parts_and_pictures(self):
        def picture(name):
            file = BytesIO()
            Image.new('RGB', (3000, 1000), 'red').save(file, 'PNG')
            return SimpleUploadedFile(name, file.getvalue(), 'image/png')

        response = self.post(reverse('admin:articles_article_add'), [
            {'type': 'image', 'title': 'وصف', 'rows': '[]', 'image': picture('b.png'), 'sort_order': 2},
            {'type': 'text', 'title': '', 'rows': json.dumps([['نص']]), 'sort_order': 1},
        ], status='published', image=picture('a.png'))
        self.assertEqual(response.status_code, 302)
        article = Article.objects.get(slug='new-one')
        self.assertEqual((article.published_at, article.focus_x, article.focus_y), (today(), 30, 40))
        self.assertEqual([part.type for part in article.parts.all()], ['text', 'image'])
        self.assertEqual(self.save.call_count, 2)
        for name, content in (call.args for call in self.save.call_args_list):
            self.assertRegex(name, r'^articles/[0-9a-f]{32}\.webp$')
            self.assertEqual(Image.open(content).size, (1600, 533))

    def test_nothing_to_publish(self):
        url = reverse('admin:articles_article_add')
        response = self.post(url, status='published')
        self.assertContains(response, 'أضف محتوى المقال قبل نشره')
        self.assertEqual(self.post(url).status_code, 302)

    def test_a_part_removed_in_another_window(self):
        article = self.create('one', status='draft')
        part = article.parts.create(type='text', rows=[['نص']])
        url = reverse('admin:articles_article_change', args=[article.pk])
        sent = {'id': part.pk, 'article': article.pk, 'type': 'text', 'title': '', 'rows': '[["جديد"]]', 'sort_order': 1}
        fields = {'slug': 'one', 'parts-INITIAL_FORMS': 1}
        part.delete()
        self.assertContains(self.post(url, [sent], **fields), 'تغيّر هذا المقال في نافذة أخرى')

    def test_a_chosen_picture_is_asked_for_again(self):
        file = BytesIO()
        Image.new('RGB', (100, 100)).save(file, 'PNG')
        picture = SimpleUploadedFile('a.png', file.getvalue(), 'image/png')
        response = self.post(reverse('admin:articles_article_add'), image=picture, summary='')
        self.assertContains(response, 'لم تُحفظ الصور التي اخترتها')

    def test_the_state_of_a_coming_article(self):
        self.create('coming', published_at=today() + timedelta(days=2))
        self.assertContains(self.client.get(reverse('admin:articles_article_changelist')), 'مجدول')

    def test_unreadable_picture(self):
        broken = SimpleUploadedFile('a.png', b'GIF89a not a picture', 'image/png')
        self.assertEqual(self.post(reverse('admin:articles_article_add'), image=broken).status_code, 200)
        self.assertFalse(Article.objects.exists())

    def test_order_from_the_list(self):
        one, two = self.create('one'), self.create('two')
        self.assertEqual([one.sort_order, two.sort_order], [1, 2])
        self.client.post(reverse('admin:articles_article_changelist'), {
            'form-TOTAL_FORMS': 2, 'form-INITIAL_FORMS': 2, '_save': 'x',
            'form-0-id': two.pk, 'form-0-sort_order': 1, 'form-1-id': one.pk, 'form-1-sort_order': 2,
        })
        self.assertEqual(self.get_slugs(), ['two', 'one'])

    def test_save_and_preview(self):
        response = self.post(reverse('admin:articles_article_add'), _preview='x')
        article = Article.objects.get()
        self.assertEqual(response.url, reverse('admin:articles_article_change', args=[article.pk]) + '#preview')
        self.assertContains(self.client.get(response.url), 'https://hajapps.org/ar/articles/new-one?preview=')


class SeedArticlesTest(ArticleTestCase):

    @mock.patch('core.storage.R2Storage.exists', return_value=False)
    @mock.patch('core.storage.R2Storage.size', return_value=1000)
    @mock.patch('core.storage.R2Storage._save', side_effect=lambda name, content: name)
    def test_drafts_once(self, save, size, exists):
        developer = Developer.objects.create(name_en='Test', name_ar='اختبار')
        for slug in ('nusuk', 'hhr-train', 'makkah-bus', 'tawakkalna'):
            App.objects.get_or_create(slug=slug, defaults={
                'name_en': slug, 'name_ar': slug, 'developer': developer,
                'short_description_en': 'Text', 'short_description_ar': 'نص',
                'description_en': 'Text', 'description_ar': 'نص',
            })
        for _ in range(2):
            call_command('seed_articles', stdout=StringIO())
        self.assertEqual(Article.objects.count(), 5)
        self.assertEqual(save.call_count, 5)
        self.assertEqual(self.get_slugs(), [])
        self.assertEqual(Article.objects.first().parts.count(), 20)
