"""
Set the public rating of every app from the ratings of visitors.
"""

from django.core.management.base import BaseCommand
from apps.models import App
from feedback.models import recounted


class Command(BaseCommand):
    help = 'Replace avg_rating and review_count of every app with what its ratings give'

    def handle(self, *args, **options):
        with recounted(App.objects.all()):
            for slug, average, count in App.objects.exclude(
                avg_rating=0, review_count=0
            ).values_list('slug', 'avg_rating', 'review_count'):
                self.stdout.write(f'Before: {slug} {average} ({count})')
        self.stdout.write(self.style.SUCCESS('Ratings recounted'))
