"""
The numbers on the first page of the admin.
"""
from collections import Counter
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Count, Min
from django.db.models.functions import Concat, TruncDate
from django.urls import reverse
from django.utils import timezone
from django.utils.formats import date_format

from apps.models import AppViewEvent
from articles.models import Article, Status
from feedback.models import AppRating, Message, MessageStatus, RatingStatus
from submissions.models import AppSubmission, SubmissionStatus

RIYADH = ZoneInfo('Asia/Riyadh')
PERIODS = {7: '7 أيام', 30: '30 يومًا', 90: '90 يومًا'}
# Days between two dates under the chart
STEPS = {7: 2, 30: 10, 90: 30}
DEVICES = {'mobile': 'جوال', 'desktop': 'كمبيوتر', 'tablet': 'جهاز لوحي'}
# Between two dots in the address of a site, and its name
SOURCES = [
    ('google', 'Google'), ('bing', 'Bing'), ('whatsapp', 'واتساب'), ('x.com', 'X'),
    ('t.co', 'X'), ('twitter', 'X'), ('instagram', 'إنستغرام'), ('snapchat', 'سناب شات'),
    ('tiktok', 'تيك توك'), ('youtube', 'يوتيوب'), ('facebook', 'فيسبوك'), ('t.me', 'تيليجرام'),
    ('chatgpt', 'ChatGPT'),
]
# The hash of an address is another one every day: whoever comes on two days counts twice
VISITORS = {'visitors': Count(Concat('ip_hash', 'user_agent'), distinct=True)}


def _source(site):
    if not site:
        return 'مباشرة'
    return next((name for part, name in SOURCES if f'.{part}.' in f'.{site}.'), site.removeprefix('www.'))


def _bars(rows):
    """The five largest, with the width of each bar."""
    rows = sorted(rows, key=lambda row: -row[1])[:5]
    return [{'name': name, 'count': f'{count:,}', 'width': round(100 * count / rows[0][1])} for name, count in rows]


def numbers(request):
    days = next((n for n in PERIODS if str(n) == request.GET.get('days')), 30)
    today = timezone.localdate(timezone=RIYADH)
    first = today - timedelta(days=days - 1)

    counted = AppViewEvent.objects.exclude(page='').order_by()
    start = datetime.combine(first, time.min, RIYADH)
    visits = counted.filter(viewed_at__gte=start)
    before = counted.filter(viewed_at__gte=start - timedelta(days=days), viewed_at__lt=start)
    per_day = lambda visits: dict(
        visits.annotate(day=TruncDate('viewed_at', tzinfo=RIYADH))
        .values_list('day').annotate(**VISITORS)
    )
    by_day = per_day(visits)
    visitors, pages, earlier = sum(by_day.values()), visits.count(), sum(per_day(before).values())
    most = max(by_day.values(), default=0)
    started = counted.exclude(page__startswith='app/').aggregate(Min('viewed_at'))['viewed_at__min']

    read = Counter(dict(
        visits.filter(page__startswith='articles/').values_list('page').annotate(Count('pk'))
    ))
    titles = dict(Article.objects.filter(status=Status.PUBLISHED).values_list('slug', 'title'))
    came_from = Counter()
    for site, count in visits.exclude(referrer=None).values_list('referrer').annotate(**VISITORS):
        came_from[_source(site)] += count

    can_see = lambda model: request.user.has_perm(f'{model._meta.app_label}.view_{model._meta.model_name}')
    waiting = [
        (AppRating, RatingStatus.HELD, 'تقييمات بانتظار الاعتماد'),
        (Article, Status.DRAFT, 'مقالات مسودة لم تُنشر'),
        (AppSubmission, SubmissionStatus.PENDING, 'طلبات إضافة تطبيقات لم تُراجع'),
    ]
    return {
        'periods': [{'days': n, 'name': name, 'is_on': n == days} for n, name in PERIODS.items()],
        'period': PERIODS[days],
        'started': started,
        'today': by_day.get(today, 0),
        'yesterday': by_day.get(today - timedelta(days=1), 0),
        'visitors': f'{visitors:,}',
        'earlier': f'{earlier:,}',
        'pages': f'{pages:,}',
        'pages_each': f'{pages / visitors:.1f}' if visitors else 0,
        'chart': [
            {
                'date': date_format(day, 'j F'), 'count': by_day.get(day, 0),
                'height': round(100 * by_day.get(day, 0) / most) if most else 0,
                'is_named': most and (day == today or by_day.get(day) == most),
                'is_dated': not (today - day).days % STEPS[days],
            }
            for day in (first + timedelta(days=n) for n in range(days))
        ],
        'lists': [
            {'name': 'أكثر التطبيقات زيارة', 'rows': _bars(
                visits.exclude(app=None).values_list('app__name_ar').annotate(Count('pk'))
            )},
            {'name': 'أكثر المقالات قراءة', 'rows': _bars(
                (titles[page.split('/')[1]], count) for page, count in read.items()
                if page.split('/')[1] in titles
            )},
            {'name': 'من أين جاؤوا', 'is_third': True, 'rows': _bars(came_from.items())},
            {'name': 'الأجهزة', 'is_third': True, 'rows': _bars(
                (DEVICES.get(device, device), count)
                for device, count in visits.values_list('device_type').annotate(**VISITORS)
            )},
            {'name': 'الدول', 'is_third': True, 'is_country': True, 'rows': _bars(
                visits.exclude(country_code=None).values_list('country_code').annotate(**VISITORS)
            )},
        ],
        'sees_messages': can_see(Message),
        'new_messages': Message.objects.filter(status=MessageStatus.NEW).count(),
        'messages': Message.objects.all()[:3],
        'waiting': [
            {
                'name': name, 'count': count,
                'url': reverse(f'admin:{model._meta.app_label}_{model._meta.model_name}_changelist')
                + f'?status__exact={status}',
            }
            for model, status, name in waiting if can_see(model)
            for count in [model.objects.filter(status=status).count()] if count
        ],
    }
