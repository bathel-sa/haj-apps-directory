"""
Articles API: what the content team publishes in the admin.
"""
from hashlib import md5
from zoneinfo import ZoneInfo

from django.http import Http404, HttpResponse
from django.utils import timezone
from ninja import Router

from home.api import is_preview_token
from .card import draw_card
from .models import Article, Status

router = Router(tags=["Articles"])


def shown(preview=''):
    """The articles that the site shows today; a preview also has the drafts and the coming ones."""
    if is_preview_token(preview):
        return Article.objects.all()
    today = timezone.localdate(timezone=ZoneInfo('Asia/Riyadh'))
    return Article.objects.filter(status=Status.PUBLISHED, published_at__lte=today)


def _card(article):
    return {
        'slug': article.slug,
        'title': article.title,
        'summary': article.summary,
        'image': article.image.url if article.image else '',
        'focus': [article.focus_x, article.focus_y],
        'date': article.published_at,
        'updated': article.updated_at,
        # Another card has another address, because chats and Cloudflare keep the one they have
        'card': md5(f'{article.title}{article.image}{article.focus_x},{article.focus_y}'.encode()).hexdigest()[:8],
    }


@router.get("/")
def list_articles(request, preview: str = ""):
    """
    Get the articles, in the order of the admin.

    Query Parameters:
    - preview: Signed token from the admin; also returns the drafts
    """
    return {'results': [_card(article) for article in shown(preview)]}


@router.get("/{slug}")
def get_article(request, slug: str, preview: str = ""):
    """Get one article with its parts."""
    article = shown(preview).filter(slug=slug).first()
    if not article:
        raise Http404
    return {
        **_card(article),
        'reviewer': article.reviewer,
        'parts': [
            {
                'type': part.type,
                'title': part.title,
                'rows': part.rows,
                'image': part.image.url if part.image else '',
            }
            for part in article.parts.all()
        ],
    }


@router.get("/{slug}/card.jpg", include_in_schema=False)
def get_card(request, slug: str):
    """The picture that chats show under the link of an article."""
    article = shown().filter(slug=slug).first()
    if not article:
        raise Http404
    picture = article.image.open() if article.image else None
    card = draw_card(article.title, picture, (article.focus_x, article.focus_y))
    return HttpResponse(card, content_type='image/jpeg', headers={'Cache-Control': 'public, max-age=2592000'})
