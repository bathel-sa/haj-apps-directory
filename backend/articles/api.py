"""
Articles API: what the content team publishes in the admin.
"""
from zoneinfo import ZoneInfo

from django.http import Http404
from django.utils import timezone
from ninja import Router

from home.api import is_preview_token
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
