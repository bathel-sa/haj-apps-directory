"""
Home page API: the sections that the content team builds in the admin.
"""
from operator import attrgetter

from django.core import signing
from django.db.models import Prefetch, Q
from django.utils import timezone
from ninja import Router

from apps.models import App
from categories.models import Category
from .models import AutoRule, HomeSection, SectionType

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
}


def make_preview_token():
    return signing.dumps('home', salt=PREVIEW_SALT)


def _is_preview(token):
    try:
        signing.loads(token, salt=PREVIEW_SALT, max_age=PREVIEW_MAX_AGE)
        return True
    except signing.BadSignature:
        return False


def shown_sections(preview=False):
    """The sections that show now; a preview also has the hidden and the scheduled ones."""
    now = timezone.now()
    sections = HomeSection.objects.filter(Q(ends_at=None) | Q(ends_at__gt=now))
    if preview:
        return sections
    return sections.filter(Q(starts_at=None) | Q(starts_at__lte=now), is_active=True)


def _titles(obj, category=None):
    """Titles in all languages; an empty one falls back to the category name, then to Arabic."""
    title_ar = obj.title_ar or getattr(category, 'name_ar', '')
    return {
        'ar': title_ar,
        'en': obj.title_en or getattr(category, 'name_en', '') or title_ar,
        'ur': obj.title_ur or getattr(category, 'name_ur', '') or title_ar,
    }


def _cards(items):
    cards = []
    for item in items:
        if item.page:
            link_type, target = 'page', item.page
        elif item.app:
            link_type, target = 'app', item.app.slug
        elif item.category:
            link_type, target = 'category', item.category.slug
        else:  # its app is not published or its category is not active
            continue
        cards.append({
            'title': _titles(item), 'icon': item.icon, 'link_type': link_type, 'target': target,
        })
    return cards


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
    - preview: Signed token from the admin; also returns hidden and scheduled sections
    """
    # Prefetching with these filters leaves None in place of a draft app or an inactive category.
    published = App.objects.filter(status='published').only(
        'slug', 'created_at', 'view_count', 'avg_rating', 'review_count'
    )
    active = Category.objects.filter(is_active=True)
    sections = shown_sections(_is_preview(preview)).prefetch_related(
        Prefetch('category', active.prefetch_related(Prefetch('apps', published))),
        Prefetch('items__app', published),
        Prefetch('items__category', active),
    )

    result = []
    for section in sections:
        apps, cards = [], []
        if section.type == SectionType.CARDS:
            cards = _cards(section.items.all())
        elif section.type == SectionType.CATEGORY:
            apps = section.category.apps.all() if section.category else []
        elif section.type == SectionType.AUTO:
            apps = _auto_apps(published, section.auto_rule)
        else:
            apps = [item.app for item in section.items.all() if item.app]

        slugs = list(dict.fromkeys(app.slug for app in apps))
        if len(slugs or cards) < MIN_CONTENT[section.type]:
            continue

        category = section.category if section.type == SectionType.CATEGORY else None
        result.append({
            'id': section.id,
            'type': section.type,
            'title': _titles(section, category),
            'subtitle': {
                'ar': section.subtitle_ar, 'en': section.subtitle_en, 'ur': section.subtitle_ur,
            },
            'category': category.slug if category else None,
            'visible_count': section.visible_count,
            'apps': slugs,
            'cards': cards,
        })

    return {'sections': result}
