"""
Counts the pages that people open. The first page of the admin shows the numbers (core/dashboard.py).
"""
import re
from typing import Optional

from django.db.models import F, Q
from ninja import Router, Schema
from pydantic import Field

from ..models import App, AppViewEvent
from ..utils.user_agent_parser import get_country_from_request, hash_network, parse_user_agent

router = Router(tags=["Visits"])

# Robots that call themselves a browser; Cubot makes phones
NOT_PEOPLE = re.compile(
    r'(?<!cu)bot|crawl|spider|headless|lighthouse|siteaudit|google(-|other)|claude/', re.IGNORECASE
)
# Pages of one address in a day: more is not a reader, even where a hotel shares one address
MAX_PAGES = 2000


class VisitIn(Schema):
    page: str = Field(pattern=r'^[\w/-]+$', max_length=200)
    # The site the visitor came from, '' if unknown; null on the pages after the first
    referrer: Optional[str] = Field(None, pattern=r'^[\w.:-]*$', max_length=200)


@router.post("/", response={204: None})
def log_visit(request, data: VisitIn):
    """Count a page, once a day for each visitor."""
    user_agent = request.META.get('HTTP_USER_AGENT', '')
    browser = parse_user_agent(user_agent)
    if (
        browser['device_type'] not in ('mobile', 'tablet', 'desktop')
        or NOT_PEOPLE.search(user_agent)
        or request.user.is_staff  # the team, in the browser where it is signed in to the admin
    ):
        return 204, None
    page, app = data.page, None
    if page.startswith('app/'):
        name = page[len('app/'):]
        number = re.search(r'_(\d{1,9})$', name)  # the page of a developer links to name_id
        app = App.objects.filter(
            Q(slug=name) | Q(pk=number and int(number[1])), status='published'
        ).first()
        if not app:
            return 204, None
        page = f'app/{app.slug}'
    ip_hash = hash_network(request)
    # This hash is another one every day, so the rows that have it are of today
    today = AppViewEvent.objects.filter(ip_hash=ip_hash)
    # shortcut: two requests in the same instant both count, lock the hash if the numbers ever look too high
    if today.filter(page=page, user_agent=user_agent).exists() or today.count() >= MAX_PAGES:
        return 204, None
    if app:
        App.objects.filter(pk=app.pk).update(view_count=F('view_count') + 1)
    AppViewEvent.objects.create(
        app=app, page=page, referrer=data.referrer, user_agent=user_agent, ip_hash=ip_hash,
        country_code=get_country_from_request(request), **browser,
    )
    return 204, None
