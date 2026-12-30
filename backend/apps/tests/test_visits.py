"""
Test cases for the counted visits and the numbers on the first page of the admin.
"""
from datetime import timedelta
from importlib import import_module
from unittest.mock import patch

from django.apps import apps as registry
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.utils import timezone

from apps.models import App, AppViewEvent
from articles.models import Article
from feedback.models import Message
from home.tests import HomeTestCase

IPHONE = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) '
    'Version/27.2 Mobile/15E148 Safari/604.1'
)
MAC = (
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
    'Chrome/159.0.0.0 Safari/537.36'
)
GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'


class VisitsTestCase(HomeTestCase):

    def visit(self, page='app/app-1', referrer=None, browser=IPHONE, ip='10.0.0.1', status=204, **extra):
        response = self.client.post(
            '/api/visits/', {'page': page, 'referrer': referrer}, content_type='application/json',
            HTTP_USER_AGENT=browser, REMOTE_ADDR=ip, **extra,
        )
        self.assertEqual(response.status_code, status, response.content)

    def views(self, slug='app-1'):
        return App.objects.get(slug=slug).view_count

    def setUp(self):
        super().setUp()
        App.objects.update(view_count=0)

    def test_a_visitor_counts_once_a_day_for_each_page(self):
        for _ in range(3):
            self.visit()
        self.assertEqual(self.views(), 1)
        self.visit(browser=MAC)  # two people behind one address
        self.visit(ip='10.0.0.2')
        self.assertEqual(self.views(), 3)
        self.visit(page='mushaf', referrer='www.google.com', HTTP_CF_IPCOUNTRY='SA')
        event = AppViewEvent.objects.get(page='mushaf')
        self.assertEqual(
            (event.app, event.device_type, event.country_code, event.referrer),
            (None, 'mobile', 'SA', 'www.google.com'),
        )
        with patch('apps.utils.user_agent_parser.timezone.localdate', return_value=timezone.localdate() + timedelta(days=1)):
            self.visit()
        self.assertEqual(self.views(), 4)

    def test_other_addresses_of_the_same_page_and_visitor(self):
        app = App.objects.get(slug='app-1')
        for page, ip in (
            (f'app/any-name_{app.pk}', '2001:db8:1:2::1'), ('app/app-1', '2001:db8:1:2:ffff::9'), ('app/app-1_999999999999999', '1.1.1.1')
        ):
            self.visit(page=page, ip=ip)
        self.assertEqual(self.views(), 1)
        self.assertEqual(AppViewEvent.objects.get().page, 'app/app-1')

    def test_robots_the_team_and_the_api_do_not_count(self):
        for browser in ('', 'curl/8.18.0', GOOGLEBOT, MAC + ' Claude/1.0', MAC + ' (Applebot/0.1)', IPHONE + ' (compatible; Google-InspectionTool/1.0;)', MAC.replace('Chrome', 'HeadlessChrome')):
            self.visit(browser=browser)
        self.assertEqual(self.client.get('/api/apps/app-1').status_code, 200)
        self.client.force_login(get_user_model().objects.create_superuser('team', 'a@b.c', 'x'))
        self.visit()
        self.assertEqual((self.views(), AppViewEvent.objects.count()), (0, 0))

    def test_only_real_pages(self):
        self.visit(page='app/no-such-app')
        for page in ('', 'a b', 'x' * 201, 'app/<b>', 'a\0b'):
            self.visit(page=page, status=422)
        self.visit(referrer='<script>', status=422)
        self.assertFalse(AppViewEvent.objects.exists())
        with patch('apps.api.visits.MAX_PAGES', 2):
            for page in ('one', 'two', 'three'):
                self.visit(page=page)
        self.assertEqual(AppViewEvent.objects.count(), 2)

    def test_old_views_are_counted_again(self):
        app = App.objects.get(slug='app-1')
        App.objects.filter(pk=app.pk).update(view_count=9)
        for browser, ip in ((MAC, 'a'), (MAC, 'a'), (IPHONE, 'a'), (None, 'b'), ('', 'b'), ('curl/8', 'c'), (GOOGLEBOT, 'd')):
            AppViewEvent.objects.create(app=app, user_agent=browser, ip_hash=ip, referrer='https://hajapps.org/ar')
        import_module('apps.migrations.0029_count_visits').count_people(registry, None)
        self.assertEqual(self.views(), 2)
        self.assertEqual(AppViewEvent.objects.count(), 7)
        self.assertEqual(
            set(AppViewEvent.objects.exclude(page='').values_list('page', 'device_type', 'referrer')),
            {('app/app-1', 'mobile', None), ('app/app-1', 'desktop', None)},
        )

    def test_dashboard(self):
        Article.objects.create(slug='first', title='المقال الأول', summary='س', status='published')
        self.visit(page='/', referrer='www.google.com', HTTP_CF_IPCOUNTRY='SA')
        self.visit(page='articles/first', HTTP_CF_IPCOUNTRY='SA')
        self.visit(page='app/app-1', referrer='', browser=MAC, HTTP_CF_IPCOUNTRY='EG')
        self.visit(page='app/app-1', referrer='google.com', ip='10.0.0.3')
        AppViewEvent.objects.filter(referrer='').update(viewed_at=timezone.now() - timedelta(days=40))
        Article.objects.create(slug='draft', title='مسودة سرية', summary='س')
        self.visit(page='articles/draft', ip='10.0.0.1')
        Message.objects.create(topic='idea', text='<b>فكرة</b>', lang='ar')
        editor = get_user_model().objects.create_user('editor', password='x', is_staff=True)
        self.client.force_login(editor)
        page = self.client.get('/admin/')
        self.assertNotContains(page, 'فكرة</b>')  # no permission to read messages
        editor.user_permissions.add(Permission.objects.get(codename='view_message'))
        page = self.client.get('/admin/')
        self.assertContains(page, '&lt;b&gt;فكرة&lt;/b&gt;')
        dash = page.context['dash']
        self.assertEqual(
            (dash['today'], dash['visitors'], dash['pages'], dash['earlier'], dash['new_messages']), (2, '2', '4', '1', 1)
        )
        self.assertEqual(len(dash['chart']), 30)
        self.assertEqual((dash['chart'][-1]['count'], dash['chart'][-1]['height']), (2, 100))
        rows = {part['name']: [(row['name'], row['count']) for row in part['rows']] for part in dash['lists']}
        self.assertEqual(rows['أكثر المقالات قراءة'], [('المقال الأول', '1')])
        self.assertEqual(rows['من أين جاؤوا'], [('Google', '2')])
        self.assertEqual(rows['الدول'], [('SA', '1')])
        dash = self.client.get('/admin/?days=90').context['dash']
        self.assertEqual((dash['visitors'], len(dash['chart'])), ('3', 90))
        self.assertEqual(self.client.get('/admin/?days=²').status_code, 200)
        self.assertEqual(self.client.get('/admin/?days=x').context['dash']['period'], '30 يومًا')
        AppViewEvent.objects.all().delete()
        self.assertEqual(self.client.get('/admin/').status_code, 200)
