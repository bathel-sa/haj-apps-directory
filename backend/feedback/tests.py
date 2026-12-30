"""
Test cases for the feedback of visitors: API, public rating, limits and admin pages.
"""

import json
from datetime import timedelta
from io import StringIO
from itertools import count
from threading import Barrier, Thread
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connection
from django.test import TransactionTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.models import App
from developers.models import Developer
from home.models import HomeSection
from home.tests import HomeTestCase
from .models import AppRating, ChooserAnswer, Message, PollVote, SiteFeedback, hash_device


visitors = count(1)


def rate(client, slug='app-1', device=None, stars=5, tags=(), lang='ar', ip=None, **changes):
    ip = ip or '10.1.%d.%d' % divmod(next(visitors), 250)  # another visitor each time
    data = {'device': str(device or uuid4()), 'stars': stars, 'tags': list(tags), 'lang': lang, **changes}
    return client.put(
        f'/api/feedback/apps/{slug}/', data, content_type='application/json', REMOTE_ADDR=ip
    )


class FeedbackTestCase(HomeTestCase):

    def rate(self, *args, **kwargs):
        response = rate(self.client, *args, **kwargs)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def send(self, method, path, data=None):
        return getattr(self.client, method)(
            f'/api/feedback/{path}', data, content_type='application/json'
        )

    def assertPublic(self, average, count, app=None):
        """Test the numbers in the list and on the page of an app."""
        app = app or self.apps[0]
        listed = {a['slug']: a for a in self.client.get('/api/apps/').json()['results']}[app.slug]
        for data in (listed, self.client.get(f'/api/apps/{app.slug}').json()):
            self.assertEqual((data['avg_rating'], data['review_count']), (average, count))

    def create_poll(self, apps=None, **fields):
        section = HomeSection.objects.create(type='poll', title_ar='أيهما أفضل؟', **fields)
        for number, app in enumerate(self.apps if apps is None else apps):
            section.items.create(app=app, sort_order=number)
        return section

    def vote(self, section, app='app-1', device=None):
        return self.send('put', f'polls/{section.pk}/', {'device': str(device or uuid4()), 'app': app})


class RatingTest(FeedbackTestCase):

    def test_public_only_from_five_ratings(self):
        url = '/api/feedback/apps/app-1/'
        self.assertEqual(self.client.get(url).json(), {'count': 0, 'average': None, 'tags': []})
        for number, stars in enumerate((5, 5, 4, 4), start=1):
            summary = self.rate(stars=stars, tags=['easy'])
            self.assertEqual(summary, {'count': number, 'average': None, 'tags': []})
        self.assertPublic(0, 0)

        summary = self.rate(stars=3, tags=['elderly', 'easy', 'easy'])
        self.assertEqual(summary, {'count': 5, 'average': 4.2, 'tags': [
            {'tag': 'easy', 'percent': 100}, {'tag': 'elderly', 'percent': 20},
            {'tag': 'offline', 'percent': 0}, {'tag': 'my_language', 'percent': 0},
        ]})
        self.assertEqual(self.client.get(url).json(), summary)
        self.assertPublic(4.2, 5)
        self.assertPublic(0, 0, self.apps[1])

    def test_second_rating_replaces_the_first(self):
        device = uuid4()
        self.rate(device=device, stars=1, tags=['easy'])
        for _ in range(4):
            self.rate(stars=5)
        self.assertPublic(4.2, 5)

        self.assertEqual(self.rate(device=device, stars=5, tags=['offline'], lang='ur')['count'], 5)
        self.assertPublic(5, 5)
        rating = AppRating.objects.get(device=hash_device(device))
        self.assertEqual((rating.stars, rating.tags, rating.lang), (5, ['offline'], 'ur'))
        self.assertEqual(self.rate('app-2', device=device)['count'], 1)

    def test_device_and_address_are_not_stored(self):
        device = uuid4()
        self.rate(device=device, ip='10.20.30.40')
        row = json.dumps(list(AppRating.objects.values()), default=str)
        for secret in (str(device), device.hex, '10.20.30.40'):
            self.assertNotIn(secret, row)
        with override_settings(SECRET_KEY='another'):
            self.assertNotEqual(hash_device(device), AppRating.objects.get().device)

    def test_one_address_never_makes_a_rating_public(self):
        for address in ('10.0.0.1', '2001:db8:1:2::'):
            for number in range(1, 7):  # an IPv6 home changes its address at will
                ip = f'{address}{number}' if ':' in address else address
                self.rate(self.apps[':' in address].slug, ip=ip)
        self.assertEqual(AppRating.objects.filter(status='counted').count(), 8)
        self.assertPublic(0, 0)
        self.assertPublic(0, 0, self.apps[1])
        self.assertEqual(self.rate(ip='10.0.0.2')['count'], 5)
        self.assertPublic(5, 5)

    @patch('feedback.api.MAX_FOR_ONE_APP', 99)
    def test_one_address_is_held_after_thirty_new_ratings(self):
        ip = '10.0.0.1'
        devices = [uuid4() for _ in range(32)]
        for device in devices:
            self.assertLessEqual(self.rate(device=device, stars=5, ip=ip)['count'], 30)
        self.assertEqual(AppRating.objects.filter(status='held').count(), 2)
        self.assertPublic(5, 30)

        # The limit is for all apps together, and for this address only.
        self.assertEqual(self.rate('app-2', ip=ip)['count'], 0)
        self.assertEqual(self.rate(ip='10.0.0.2')['count'], 31)

        # A changed rating stays what it was, counted or held.
        self.rate(device=devices[31], stars=1)
        self.assertPublic(5, 31)
        self.rate(device=devices[0], stars=5, ip='10.0.0.3')
        self.assertEqual(AppRating.objects.get(device=hash_device(devices[31])).status, 'held')
        self.assertEqual(AppRating.objects.get(device=hash_device(devices[0])).status, 'counted')

        AppRating.objects.update(created_at=timezone.now() - timedelta(minutes=61))
        self.assertEqual(self.rate(ip=ip)['count'], 32)

    def test_forget_a_device(self):
        device, poll = uuid4(), self.create_poll()
        self.rate(device=device, stars=1)
        for _ in range(5):
            self.rate(stars=5)
        self.vote(poll, device=device)
        self.vote(poll)
        for person in (device, uuid4()):
            self.send('put', 'site/', {'device': str(person), 'found': True, 'reasons': [], 'lang': 'ar'})
        self.assertPublic(4.33, 6)

        for _ in range(2):
            response = self.client.delete(f'/api/feedback/devices/{device}/')
            self.assertEqual((response.status_code, response.content), (204, b''))
        self.assertPublic(5, 5)
        for model in (AppRating, PollVote, SiteFeedback):
            self.assertFalse(model.objects.filter(device=hash_device(device)).exists())
            self.assertTrue(model.objects.exists())

    def test_recount_command_replaces_invented_numbers(self):
        App.objects.filter(slug='app-1').update(avg_rating=4.8, review_count=5000)
        for _ in range(5):
            self.rate('app-2', stars=4)
        call_command('recount_ratings', stdout=StringIO())
        self.assertPublic(0, 0)
        self.assertPublic(4, 5, self.apps[1])

    def test_app_list_does_not_query_ratings(self):
        with CaptureQueriesContext(connection) as queries:
            self.client.get('/api/apps/')
        self.assertNotIn('app_ratings', ' '.join(query['sql'] for query in queries))


class PollTest(FeedbackTestCase):

    def test_votes_and_percents(self):
        poll = self.create_poll(reversed(self.apps))
        url = f'/api/feedback/polls/{poll.pk}/'
        self.assertEqual(self.client.get(url).json(), {'total': 0, 'options': [
            {'app': 'app-3', 'percent': 0}, {'app': 'app-2', 'percent': 0}, {'app': 'app-1', 'percent': 0},
        ]})
        device = uuid4()
        for app in ('app-3', 'app-2', 'app-1'):
            self.vote(poll, app)
        response = self.vote(poll, 'app-1', device)
        self.assertEqual(response.json(), {'total': 4, 'options': [
            {'app': 'app-3', 'percent': 25}, {'app': 'app-2', 'percent': 25}, {'app': 'app-1', 'percent': 50},
        ]})
        self.assertEqual(self.vote(poll, 'app-3', device).json()['total'], 4)
        self.assertEqual(self.client.get(url).json()['options'][0]['percent'], 50)

    def test_percents_add_up_to_100(self):
        poll = self.create_poll()
        for app in self.apps:
            self.vote(poll, app.slug)
        for _ in range(30):
            options = self.vote(poll, 'app-1').json()['options']
            self.assertEqual(sum(option['percent'] for option in options), 100)

    def test_only_a_poll_that_shows_now(self):
        hour, now = timedelta(hours=1), timezone.now()
        hidden = [
            self.create_poll(is_active=False), self.create_poll(starts_at=now + hour),
            self.create_poll(ends_at=now - hour), self.create_poll([self.apps[0], self.draft]),
            self.create_collection(),
        ]
        for section in hidden:
            self.assertEqual(self.vote(section).status_code, 404)
            self.assertEqual(self.client.get(f'/api/feedback/polls/{section.pk}/').status_code, 404)
        for section_id in (0, 10**9, 2**63, 10**40):
            self.assertEqual(self.client.get(f'/api/feedback/polls/{section_id}/').status_code, 404)

        poll = self.create_poll([*self.apps, self.draft])
        for app in ('draft-app', 'nusuk', 'x\0', ''):
            self.assertEqual(self.vote(poll, app).status_code, 404)
        self.assertFalse(PollVote.objects.exists())


class OtherAnswersTest(FeedbackTestCase):

    def test_site_feedback_is_replaced(self):
        answer = {'device': str(uuid4()), 'found': False, 'reasons': ['missing_app'], 'lang': 'ar'}
        response = self.send('put', 'site/', answer)
        self.assertEqual((response.status_code, response.json()), (200, {}))
        self.send('put', 'site/', {**answer, 'found': True, 'reasons': []})
        feedback = SiteFeedback.objects.get()
        self.assertEqual((feedback.found, feedback.reasons), (True, []))

    def test_choice(self):
        answer = {'stage': 'makkah', 'need': 'rituals', 'first_time': True, 'lang': 'ur'}
        response = self.send('post', 'choices/', answer)
        self.assertEqual((response.status_code, response.json()), (200, {}))
        self.assertEqual(ChooserAnswer.objects.filter(**answer).count(), 1)


class BadInputTest(FeedbackTestCase):

    def test_unknown_apps(self):
        for slug in ('nothing', 'draft-app', 'a%00b', 'x' * 5000, '%D8%A7', '%FF'):
            self.assertEqual(self.client.get(f'/api/feedback/apps/{slug}/').status_code, 404)
            self.assertEqual(rate(self.client, slug).status_code, 404)

    def test_bad_values(self):
        poll = self.create_poll()
        device = str(uuid4())
        good = {
            'apps/app-1/': {'device': device, 'stars': 5, 'tags': ['easy'], 'lang': 'ar'},
            f'polls/{poll.pk}/': {'device': device, 'app': 'app-1'},
            'site/': {'device': device, 'found': False, 'reasons': ['missing_app'], 'lang': 'ar'},
            'choices/': {'stage': 'home', 'need': 'unsure', 'first_time': False, 'lang': 'ar'},
        }
        bad = {
            'device': ['', 'x', device + '\0', '00000000-0000-0000-0000-000000000000', 5],
            'stars': [0, 6, -1, 10**30, 4.5, '5', True],
            'tags': ['easy', ['bad'], ['easy\0'], [{}], {}, 5],
            'reasons': ['missing_app', ['bad'], [[]], 5],
            'lang': ['', 'fr', 'ar\0', ['ar'], 5],
            'found': ['yes', 1, []],
            'app': [5, [], {}],
            'stage': ['', 'jeddah', 5],
            'need': ['', 'a b', 'a\0', '\ud800', 'x' * 121, 5],
            'first_time': ['yes', 0],
        }
        for path, data in good.items():
            method = 'post' if path == 'choices/' else 'put'
            bodies = [{**data, field: value} for field in data for value in [*bad[field], None]]
            bodies += [{k: v for k, v in data.items() if k != field} for field in data]
            for body in ['', *map(json.dumps, [*bodies, {}, [], None, 'text', 5])]:
                with self.subTest(path=path, body=body):
                    response = self.send(method, path, body)
                    self.assertEqual(response.status_code, 422, response.content)
            for body in (b'{', b'\xff', b'\0', b'[' * 200000, b'x' * 3_000_000):
                with self.subTest(path=path, body=body[:9]):
                    self.assertEqual(self.send(method, path, body).status_code, 400)
        for model in (AppRating, PollVote, SiteFeedback, ChooserAnswer):
            self.assertFalse(model.objects.exists())

        found = {**good['site/'], 'found': True}
        self.assertEqual(self.send('put', 'site/', found).status_code, 422)
        for bad_device in ('x', '5', 'a%00b', device + '0'):
            response = self.client.delete(f'/api/feedback/devices/{bad_device}/')
            self.assertEqual(response.status_code, 422)

    @override_settings(CORS_ALLOWED_ORIGINS=['https://hajapps.org'])
    def test_browsers_may_put_and_delete(self):
        for method in ('PUT', 'DELETE'):
            response = self.client.options(
                '/api/feedback/apps/app-1/', HTTP_ORIGIN='https://hajapps.org',
                HTTP_ACCESS_CONTROL_REQUEST_METHOD=method,
            )
            self.assertEqual(response['Access-Control-Allow-Origin'], 'https://hajapps.org')
            self.assertIn(method, response['Access-Control-Allow-Methods'])


class ConcurrencyTest(TransactionTestCase):

    def test_answers_at_the_same_moment(self):
        """Test six phones that rate at once, and one phone that sends the same three times."""
        developer = Developer.objects.create(name_en='Developer', name_ar='مطور')
        apps = [
            App.objects.create(
                name_en=slug, name_ar=slug, slug=slug, developer=developer, status='published'
            ) for slug in ('app-1', 'app-2')
        ]
        poll = HomeSection.objects.create(type='poll', title_ar='سؤال')
        for app in apps:
            poll.items.create(app=app)
        same = uuid4()
        devices = [uuid4() for _ in range(6)] + [same] * 3
        barrier, statuses = Barrier(len(devices)), []

        def send(device):
            client = self.client_class(
                raise_request_exception=False, REMOTE_ADDR=f'10.2.0.{devices.index(device)}'
            )
            try:
                for path, data in (
                    ('apps/app-1/', {'stars': 5, 'tags': [], 'lang': 'ar'}),
                    (f'polls/{poll.pk}/', {'app': 'app-1'}),
                    ('site/', {'found': True, 'reasons': [], 'lang': 'ar'}),
                ):
                    barrier.wait()
                    statuses.append(client.put(
                        f'/api/feedback/{path}', {'device': str(device), **data},
                        content_type='application/json',
                    ).status_code)
            finally:
                connection.close()

        threads = [Thread(target=send, args=[device]) for device in devices]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(statuses, [200] * 27)
        app = App.objects.get(slug='app-1')
        self.assertEqual((app.avg_rating, app.review_count), (5, 7))
        for model in (AppRating, PollVote, SiteFeedback):
            self.assertEqual(model.objects.count(), 7)


class FeedbackAdminTest(FeedbackTestCase):

    def setUp(self):
        super().setUp()
        self.staff = get_user_model().objects.create_superuser('editor', 'e@example.com', 'password')
        self.client.force_login(self.staff)
        self.list_url = reverse('admin:feedback_apprating_changelist')

    def run_action(self, action, ratings, **data):
        return self.client.post(self.list_url, {
            'action': action, '_selected_action': [rating.pk for rating in ratings], **data,
        }, follow=True)

    def test_pages_are_arabic_and_show_no_device(self):
        device = uuid4()
        self.rate(device=device, tags=['easy'])
        for found, reasons in ((False, ['missing_app']), (True, []), (True, [])):
            self.send('put', 'site/', {
                'device': str(uuid4()), 'found': found, 'reasons': reasons, 'lang': 'ar',
            })
        for need in ('rituals', 'unsure', 'deleted-category'):
            self.send('post', 'choices/', {
                'stage': 'makkah', 'need': need, 'first_time': True, 'lang': 'ar',
            })
        texts = {
            'apprating': ['تقييمات التطبيقات', 'app-1', 'سهل الاستخدام', 'محتسب', 'اعتماد', 'حذف'],
            'sitefeedback': ['الآراء في الموقع', 'نعم: 2، ليس بعد: 1', 'لم أجد التطبيق'],
            'chooseranswer': ['في مكة', 'المناسك', 'لست متأكدًا', 'deleted-category'],
        }
        hashes = [
            *AppRating.objects.values_list('device', flat=True),
            *AppRating.objects.values_list('ip_hash', flat=True),
            *SiteFeedback.objects.values_list('device', flat=True),
        ]
        for model in (AppRating, SiteFeedback, ChooserAnswer):
            name = model._meta.model_name
            first = model.objects.last().pk
            pages = [
                reverse(f'admin:feedback_{name}_changelist'),
                *(reverse(f'admin:feedback_{name}_{page}', args=[first])
                  for page in ('change', 'delete', 'history')),
            ]
            for number, url in enumerate(pages):
                with self.subTest(url=url):
                    response = self.client.get(url)
                    self.assertEqual(response.status_code, 200)
                    for text in texts[name] if number == 0 else []:
                        self.assertContains(response, text)
                    for value in hashes:
                        self.assertNotContains(response, value)
                    self.assertNotContains(response, 'name="_save"')
            self.assertEqual(self.client.get(reverse(f'admin:feedback_{name}_add')).status_code, 403)
            self.assertEqual(self.client.post(pages[1], {'stars': 1}).status_code, 403)
        self.assertContains(self.client.get(reverse('admin:index')), 'آراء الزوار')

    def test_filters(self):
        for need in ('rituals', 'unsure', 'unsure'):
            self.send('post', 'choices/', {
                'stage': 'makkah', 'need': need, 'first_time': True, 'lang': 'ar',
            })
        url = reverse('admin:feedback_chooseranswer_changelist')
        for query, count in ({'need': 'unsure'}, 2), ({'need': 'rituals'}, 1), ({'stage': 'home'}, 0):
            self.assertEqual(self.client.get(url, query).context['cl'].result_count, count)

    def test_approve_and_delete_recount(self):
        for stars in (5, 5, 5, 5, 1):
            self.rate(stars=stars)
        AppRating.objects.filter(stars=1).update(status='held')
        call_command('recount_ratings', stdout=StringIO())
        self.assertPublic(0, 0)

        response = self.run_action('approve', AppRating.objects.all())
        self.assertContains(response, 'عدد التقييمات التي اعتُمدت: 1')
        self.assertPublic(4.2, 5)

        self.rate(stars=5)
        self.client.post(
            reverse('admin:feedback_apprating_delete', args=[AppRating.objects.get(stars=1).pk]),
            {'post': 'yes'},
        )
        self.assertPublic(5, 5)

        self.run_action('delete_selected', AppRating.objects.all()[:2], post='yes')
        self.assertEqual(AppRating.objects.count(), 3)
        self.assertPublic(0, 0)

    def test_only_staff_who_may_change_can_approve(self):
        self.rate()
        self.staff.is_superuser = False
        self.staff.save()
        permission = self.staff.user_permissions.model.objects
        self.staff.user_permissions.add(permission.get(codename='view_apprating'))
        self.assertNotContains(self.client.get(self.list_url), 'اعتماد</option>')
        self.staff.user_permissions.add(permission.get(codename='change_apprating'))
        self.assertContains(self.client.get(self.list_url), 'اعتماد</option>')

    def test_app_page(self):
        """Test that the rating cannot be written, and that the stages can."""
        for _ in range(5):
            self.rate(stars=4)
        app = self.apps[0]
        for field in ('application_icon', 'main_image_en', 'main_image_ar'):
            setattr(app, field, 'https://example.com/image.webp')
        app.save()  # its numbers are of before the ratings
        self.assertPublic(0, 0)

        url = reverse('admin:apps_app_change', args=[app.pk])
        response = self.client.get(url)
        for text in ('متوسط التقييم', 'عدد التقييمات', 'مراحل الرحلة', 'في المشاعر'):
            self.assertContains(response, text)
        for field in ('avg_rating', 'review_count'):
            self.assertNotContains(response, f'name="{field}"')

        data = {
            'name_en': 'app-1', 'name_ar': 'app-1', 'slug': 'app-1', 'status': 'published',
            'short_description_en': 'x', 'short_description_ar': 'x',
            'description_en': 'x', 'description_ar': 'x', 'view_count': 0, 'sort_order': 0,
            'developer': self.developer.pk, 'categories': [self.category.pk],
            'platform': 'web', 'screenshots_en': '[]', 'screenshots_ar': '[]',
            'avg_rating': 1, 'review_count': 99,
        }
        for inline in response.context['inline_admin_formsets']:
            prefix = inline.formset.prefix
            data.update({f'{prefix}-TOTAL_FORMS': 0, f'{prefix}-INITIAL_FORMS': 0})
        for stages in (['makkah', 'home'], []):
            response = self.client.post(url, {**data, 'stages': stages})
            self.assertRedirects(response, reverse('admin:apps_app_changelist'))
            self.assertEqual(self.client.get('/api/apps/app-1').json()['stages'], stages)
            self.assertPublic(4, 5)
        self.assertContains(self.client.post(url, {**data, 'stages': ['mars']}), 'mars')


class MessageTest(FeedbackTestCase):

    def write(self, status=204, **changes):
        response = self.send('post', 'messages/', {
            'topic': 'idea', 'text': '  أقترح إضافة تطبيق  ', 'lang': 'ar', 'website': '', **changes
        })
        self.assertEqual(response.status_code, status, response.content)

    def test_message(self):
        self.write(contact=' a@b.c ')
        message = Message.objects.get()
        self.assertEqual(
            (message.text, message.contact, message.status), ('أقترح إضافة تطبيق', 'a@b.c', 'new')
        )
        for wrong in (
            {'topic': 'x'}, {'lang': 'fr'}, {'text': '   '}, {'text': 'ا' * 2001}, {'text': 'a\0bc'},
            {'contact': 'a' * 121}, {'contact': 'a\0'},
        ):
            self.write(status=422, **wrong)
        self.write(website='http://spam')  # a robot
        self.assertEqual(Message.objects.count(), 1)

    def test_ten_in_an_hour(self):
        for _ in range(10):
            self.write()
        self.write(status=429)
        Message.objects.update(created_at=timezone.now() - timedelta(hours=2))
        self.write()

    def test_admin(self):
        self.write(text='<script>alert(1)</script>')
        message = Message.objects.get()
        self.client.force_login(get_user_model().objects.create_superuser('team', 'a@b.c', 'x'))
        listed = reverse('admin:feedback_message_changelist')
        self.assertContains(self.client.get(listed), '&lt;script&gt;alert')
        page = reverse('admin:feedback_message_change', args=[message.pk])
        self.assertContains(self.client.get(page), '&lt;script&gt;alert')
        message.refresh_from_db()
        self.assertEqual(message.status, 'read')
        self.assertEqual(self.client.get('/admin/feedback/message/abc/change/').status_code, 302)
        self.client.post(page, {'status': 'done', 'note': 'رددت عليه', 'text': 'x'})
        message.refresh_from_db()
        self.assertEqual((message.status, message.note, message.text), ('done', 'رددت عليه', '<script>alert(1)</script>'))
