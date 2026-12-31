"""
Ninja API URL routing for Quranic Applications

Following ITQAN community standards using Django Ninja framework.
"""

import json
from ninja import NinjaAPI, Router
from ninja.renderers import JSONRenderer
from .controllers import router as apps_router, get_categories
from .search import router as search_router
from .visits import router as visits_router
from home.api import router as home_router
from feedback.api import router as feedback_router
from articles.api import router as articles_router


class UnicodeJSONRenderer(JSONRenderer):
    """Custom JSON renderer that properly displays Arabic/Unicode characters."""

    def render(self, request, data, *, response_status):
        return json.dumps(data, ensure_ascii=False, cls=self.encoder_class)


# Create NinjaAPI instance; no docs and no openapi.json: only our own site reads this API
api = NinjaAPI(
    title="Quran Apps API",
    version="1.0.0",
    openapi_url=None,
    renderer=UnicodeJSONRenderer()
)

# Create categories router
categories_router = Router(tags=["Categories"])

@categories_router.get("/")
def list_categories(request):
    """Get all application categories."""
    return get_categories(request)

# Add routers to API
api.add_router("/apps", apps_router)
api.add_router("/visits", visits_router)
api.add_router("/search", search_router)
api.add_router("/categories", categories_router)
api.add_router("/home", home_router)
api.add_router("/feedback", feedback_router)
api.add_router("/articles", articles_router)
