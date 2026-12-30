"""
Feedback API: ratings, poll votes, an opinion on the site and the answers of "help me choose".
There are no accounts: a browser sends a random number, and only its hash is stored.
"""
from datetime import timedelta
from typing import Annotated, Set

from django.db.models import Avg, Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router, Schema
from pydantic import UUID4, Field, StrictBool, StringConstraints, model_validator

from apps.models import App, AppStage
from apps.utils.user_agent_parser import hash_network
from home.api import shown
from home.models import HomeSection, SectionType
from .models import (
    MIN_RATINGS, AppRating, ChooserAnswer, Language, Message, MessageTopic, PollVote, RatingStatus,
    RatingTag, SiteFeedback, SiteReason, hash_device, recounted,
)

router = Router(tags=["Feedback"])

# New ratings from one address: in an hour for all apps, and in a day for one app, so that no address
# alone makes a rating public. Those after them wait for an admin: many phones share one mobile
# address, so nobody is refused.
MAX_NEW_RATINGS = 30
MAX_FOR_ONE_APP = MIN_RATINGS - 1
# Messages from one address in an hour
MAX_MESSAGES = 10


class RatingIn(Schema):
    device: UUID4
    stars: int = Field(ge=1, le=5, strict=True)
    tags: Set[RatingTag]
    lang: Language


class VoteIn(Schema):
    device: UUID4
    app: str


class SiteFeedbackIn(Schema):
    device: UUID4
    found: StrictBool
    reasons: Set[SiteReason]
    lang: Language

    @model_validator(mode='after')
    def reasons_only_if_not_found(self):
        if self.found and self.reasons:
            raise ValueError('reasons go with found=false only')
        return self


class ChoiceIn(Schema):
    stage: AppStage
    # A category slug, or ChooserAnswer.UNSURE
    need: str = Field(pattern=r'^[a-z0-9_-]+$', max_length=120)
    first_time: StrictBool
    lang: Language


class MessageIn(Schema):
    topic: MessageTopic
    # PostgreSQL refuses \0
    text: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=2000, pattern=r'^[^\x00]*$'
    )]
    contact: Annotated[str, StringConstraints(
        strip_whitespace=True, max_length=120, pattern=r'^[^\x00]*$'
    )] = ''
    lang: Language
    # People do not see this field
    website: str = ''


def _get_app(slug):
    if '\0' in slug:  # PostgreSQL refuses it
        raise Http404
    return get_object_or_404(App.objects.only('pk'), slug=slug, status='published')


def _rating_summary(app):
    ratings = AppRating.objects.filter(app=app, status=RatingStatus.COUNTED).aggregate(
        count=Count('pk'), average=Avg('stars'),
        **{tag.value: Count('pk', filter=Q(tags__contains=[tag.value])) for tag in RatingTag},
    )
    count = ratings['count']
    if count < MIN_RATINGS:
        return {'count': count, 'average': None, 'tags': []}
    tags = [{'tag': tag.value, 'percent': round(100 * ratings[tag.value] / count)} for tag in RatingTag]
    return {
        'count': count,
        'average': round(ratings['average'], 2),
        'tags': sorted(tags, key=lambda tag: tag['percent'], reverse=True),
    }


@router.get("/apps/{slug}/")
def get_ratings(request, slug: str):
    """Get the rating of an app; the average and the tags only from 5 ratings on."""
    return _rating_summary(_get_app(slug))


@router.put("/apps/{slug}/")
def rate_app(request, slug: str, data: RatingIn):
    """Rate an app; a second rating of the same device replaces the first."""
    app = _get_app(slug)
    device = hash_device(data.device)
    now = timezone.now()
    answer = {'stars': data.stars, 'tags': sorted(data.tags), 'lang': data.lang}
    with recounted(App.objects.filter(pk=app.pk)):
        # A changed rating keeps its status: held stays held.
        if not AppRating.objects.filter(app=app, device=device).update(updated_at=now, **answer):
            ip_hash = hash_network(request)
            # shortcut: ratings of different apps at the same moment can pass the limit by a few.
            today = AppRating.objects.filter(ip_hash=ip_hash)
            is_held = (
                today.filter(app=app).count() >= MAX_FOR_ONE_APP
                or today.filter(created_at__gt=now - timedelta(hours=1)).count() >= MAX_NEW_RATINGS
            )
            AppRating.objects.create(
                app=app, device=device, ip_hash=ip_hash, **answer,
                status=RatingStatus.HELD if is_held else RatingStatus.COUNTED,
            )
    return _rating_summary(app)


def _poll_apps(section):
    """The published apps of a poll by slug, in the order of the section."""
    items = section.items.filter(app__status='published').order_by('sort_order', 'id')
    return dict(items.values_list('app__slug', 'app_id'))


def poll_result(section):
    apps = _poll_apps(section)
    votes = dict(
        PollVote.objects.filter(section=section, app__in=apps.values())
        .values_list('app').annotate(Count('pk'))
    )
    counts = [votes.get(app_id, 0) for app_id in apps.values()]
    total = sum(counts)
    percents = [100 * count // (total or 1) for count in counts]
    if total:
        # Rounding down leaves a few points: they go to the largest remainders, to reach 100.
        order = sorted(range(len(counts)), key=lambda i: 100 * counts[i] % total, reverse=True)
        for i in order[:100 - sum(percents)]:
            percents[i] += 1
    return {
        'total': total,
        'options': [{'app': slug, 'percent': percent} for slug, percent in zip(apps, percents)],
    }


def _get_poll(section_id):
    section = get_object_or_404(shown(HomeSection.objects), pk=section_id, type=SectionType.POLL)
    if len(_poll_apps(section)) < 2:  # the home page leaves it out
        raise Http404
    return section


@router.get("/polls/{section_id}/")
def get_poll(request, section_id: int):
    """Get the result of a poll that shows now."""
    return poll_result(_get_poll(section_id))


@router.put("/polls/{section_id}/")
def vote(request, section_id: int, data: VoteIn):
    """Vote in a poll that shows now; a second vote of the same device replaces the first."""
    section = _get_poll(section_id)
    app_id = _poll_apps(section).get(data.app)
    if not app_id:
        raise Http404
    PollVote.objects.update_or_create(
        section=section, device=hash_device(data.device), defaults={'app_id': app_id}
    )
    return poll_result(section)


@router.put("/site/")
def answer_site(request, data: SiteFeedbackIn):
    """Say whether the site had what the visitor needs, once per device."""
    SiteFeedback.objects.update_or_create(
        device=hash_device(data.device),
        defaults={'found': data.found, 'reasons': sorted(data.reasons), 'lang': data.lang},
    )
    return {}


@router.post("/choices/")
def log_choice(request, data: ChoiceIn):
    """Store what a visitor looked for in "help me choose", without the device."""
    ChooserAnswer.objects.create(**data.dict())
    return {}


@router.post("/messages/", response={204: None, 429: None})
def send_message(request, data: MessageIn):
    """Write to the team; the admin shows the messages."""
    if data.website:  # a robot, which must not learn that it was found out
        return 204, None
    ip_hash = hash_network(request)
    hour_ago = timezone.now() - timedelta(hours=1)
    if Message.objects.filter(ip_hash=ip_hash, created_at__gt=hour_ago).count() >= MAX_MESSAGES:
        return 429, None
    Message.objects.create(ip_hash=ip_hash, **data.dict(exclude={'website'}))
    return 204, None


@router.delete("/devices/{device}/", response={204: None})
def forget_device(request, device: UUID4):
    """Delete everything that a device has sent."""
    device = hash_device(device)
    rated = list(AppRating.objects.filter(device=device).values_list('app_id', flat=True))
    with recounted(App.objects.filter(pk__in=rated)):
        for model in (AppRating, PollVote, SiteFeedback):
            model.objects.filter(device=device).delete()
    return 204, None
