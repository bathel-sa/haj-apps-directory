"""
Home page API: the sections that the content team builds in the admin.
"""
from operator import attrgetter, itemgetter

from django.core import signing
from django.db.models import Prefetch, Q
from django.utils import timezone
from ninja import Router

from apps.models import App
from categories.models import Category
from .models import AutoRule, HomeBanner, HomeSection, SectionType

router = Router(tags=["Home"])

PREVIEW_SALT = 'home-preview'
PREVIEW_MAX_AGE = 24 * 60 * 60

AUTO_FIELDS = {AutoRule.NEWEST: 'created_at', AutoRule.MOST_VIEWED: 'view_count'}
# "Top rated" adds this many average ratings to each app, so that 5 good ones do not beat 200.
PRIOR_RATINGS = 20
# A section with fewer apps (or cards) than this is left out.
MIN_CONTENT = {
    SectionType.SPOTLIGHT: 1,
    SectionType.CATEGORY: 3,
    SectionType.COLLECTION: 3,
    SectionType.AUTO: 3,
    SectionType.CARDS: 2,
    SectionType.EXPERT: 1,
    SectionType.POLL: 2,
    SectionType.ARTICLES: 2,
}


def make_preview_token():
    return signing.dumps('home', salt=PREVIEW_SALT)


def is_preview_token(token):
    try:
        signing.loads(token, salt=PREVIEW_SALT, max_age=PREVIEW_MAX_AGE)
        return True
    except signing.BadSignature:
        return False


def shown(rows, preview=False):
    """The sections or banners that show now; a preview also has the hidden and the scheduled ones."""
    now = timezone.now()
    rows = rows.filter(Q(ends_at=None) | Q(ends_at__gt=now))
    if preview:
        return rows
    return rows.filter(Q(starts_at=None) | Q(starts_at__lte=now), is_active=True)


def _titles(obj, category=None):
    """Titles in all languages; an empty one falls back to the category name, then to Arabic."""
    title_ar = obj.title_ar or getattr(category, 'name_ar', '')
    return {
        'ar': title_ar,
        'en': obj.title_en or getattr(category, 'name_en', '') or title_ar,
        'ur': obj.title_ur or getattr(category, 'name_ur', '') or title_ar,
    }


def _texts(obj, name):
    return {lang: getattr(obj, f'{name}_{lang}') for lang in ('ar', 'en', 'ur')}


def _link(obj):
    """Where a card or a banner leads; None when its app is not published or its category is not active."""
    if obj.page:
        return {'link_type': 'page', 'target': obj.page}
    if obj.app:
        return {'link_type': 'app', 'target': obj.app.slug}
    if obj.category:
        return {'link_type': 'category', 'target': obj.category.slug}
    return None


def _cards(items):
    links = ((item, _link(item)) for item in items)
    return [{'title': _titles(item), 'icon': item.icon, **link} for item, link in links if link]


def _slides(section):
    """The apps and the banners of a spotlight section, in one order."""
    slides = [(item.sort_order, {'app': item.app.slug}) for item in section.items.all() if item.app]
    for banner in section.banners.all():
        link = _link(banner)
        if banner.link:
            link = {'link_type': 'url', 'target': banner.link}
        elif not link:
            if banner.app_id or banner.category_id:  # nothing to open any more
                continue
            link = {'link_type': '', 'target': ''}
        slides.append((banner.sort_order, {
            'title': _titles(banner),
            'subtitle': _texts(banner, 'subtitle'),
            'button': _texts(banner, 'button'),
            'badge': banner.badge,
            'show_text': banner.show_text,
            'image_wide': banner.image_wide.url if banner.image_wide else '',
            'image_phone': banner.image_phone.url if banner.image_phone else '',
            **link,
        }))
    return [slide for _, slide in sorted(slides, key=itemgetter(0))]


def _auto_apps(apps, rule):
    if rule != AutoRule.TOP_RATED:
        return sorted(apps, key=attrgetter(AUTO_FIELDS[rule]), reverse=True)

    rated = [app for app in apps if app.review_count]
    ratings = sum(app.review_count for app in rated)
    stars = sum(app.avg_rating * app.review_count for app in rated)

    def score(app):
        prior = PRIOR_RATINGS * stars / ratings
        return (prior + app.avg_rating * app.review_count) / (PRIOR_RATINGS + app.review_count)

    return sorted(rated, key=score, reverse=True)


@router.get("/")
def get_home(request, preview: str = ""):
    """
    Get the home page sections, in page order.

    Query Parameters:
    - preview: Signed token from the admin; also returns hidden and scheduled sections and banners
    """
    from articles.api import list_articles  # here, because it needs is_preview_token of this file

    # Prefetching with these filters leaves None in place of a draft app or an inactive category.
    published = App.objects.filter(status='published').only(
        'slug', 'created_at', 'view_count', 'avg_rating', 'review_count'
    )
    active = Category.objects.filter(is_active=True)
    is_preview = is_preview_token(preview)
    sections = shown(HomeSection.objects, is_preview).prefetch_related(
        Prefetch('category', active.prefetch_related(Prefetch('apps', published))),
        Prefetch('items__app', published),
        Prefetch('items__category', active),
        Prefetch('banners', shown(HomeBanner.objects, is_preview)),
        Prefetch('banners__app', published),
        Prefetch('banners__category', active),
    )

    result = []
    for section in sections:
        apps, cards, slides, articles = [], [], [], []
        if section.type == SectionType.CARDS:
            cards = _cards(section.items.all())
        elif section.type == SectionType.ARTICLES:
            # shortcut: the whole list, send the first few and their number when it grows long
            articles = list_articles(request, preview)['results']
        elif section.type == SectionType.CATEGORY:
            apps = section.category.apps.all() if section.category else []
        elif section.type == SectionType.AUTO:
            apps = _auto_apps(published, section.auto_rule)
        else:
            apps = [item.app for item in section.items.all() if item.app]
        if section.type == SectionType.SPOTLIGHT:
            slides = _slides(section)

        slugs = list(dict.fromkeys(app.slug for app in apps))
        if len(slides or slugs or cards or articles) < MIN_CONTENT[section.type]:
            continue

        category = section.category if section.type == SectionType.CATEGORY else None
        result.append({
            'id': section.id,
            'type': section.type,
            'title': _titles(section, category),
            'subtitle': _texts(section, 'subtitle'),
            'category': category.slug if category else None,
            'visible_count': section.visible_count,
            'apps': slugs,
            'cards': cards,
            'slides': slides,
            'articles': articles,
        })

    return {'sections': result}
