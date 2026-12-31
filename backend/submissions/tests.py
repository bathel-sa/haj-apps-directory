from django.test import TestCase


class NoPublicAddressTest(TestCase):
    """The site has no page for app requests; they come through the contact form."""

    def test_there_is_no_public_address(self):
        for path in ('', 'upload-media', 'upload-from-url', 'auto-fill'):
            self.assertEqual(self.client.post(f'/api/submissions/{path}').status_code, 404, path)
        self.assertEqual(self.client.get('/api/submissions/track/?email=a@example.com').status_code, 404)
