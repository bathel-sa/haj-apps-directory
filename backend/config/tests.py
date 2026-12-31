"""What the server must not answer."""
from django.test import TestCase


class ClosedTest(TestCase):
    def test_removed_addresses(self):
        for path in (
            '/api/sentry-tunnel/', '/api/docs/', '/api/openapi.json', '/api/admin/reindex/', '/api/assistant/recommend/',
        ):
            for method in (self.client.get, self.client.post):
                self.assertEqual(method(path).status_code, 404, path)
