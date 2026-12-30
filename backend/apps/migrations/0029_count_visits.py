import re

import django.db.models.deletion
from django.db import migrations, models

NOT_PEOPLE = re.compile(
    r'(?<!cu)bot|crawl|spider|preview|python|curl|wget|java|go-http|headless|lighthouse|externalhit|whatsapp|siteaudit'
    r'|google(-|other)|claude/',
    re.IGNORECASE,
)


def count_people(apps, schema_editor):
    """
    Every request for an app was counted, also those of robots and of the site itself. Name the page
    on one row a day for each visitor and count these; the other rows stay, without a page.
    """
    App = apps.get_model('apps', 'App')
    AppViewEvent = apps.get_model('apps', 'AppViewEvent')
    seen = set()
    for event in AppViewEvent.objects.select_related('app').order_by('viewed_at').iterator():
        browser = event.user_agent or ''
        visitor = (event.app_id, event.ip_hash, browser)
        if not browser or NOT_PEOPLE.search(browser) or visitor in seen:
            continue
        seen.add(visitor)
        event.page = f'app/{event.app.slug}'
        event.device_type = 'mobile' if re.search('Mobi|Android', browser) else 'desktop'
        event.referrer = None  # it is the address of our own page
        event.save(update_fields=['page', 'device_type', 'referrer'])
    for app in App.objects.only('pk'):
        App.objects.filter(pk=app.pk).update(
            view_count=AppViewEvent.objects.filter(app=app).exclude(page='').count()
        )


class Migration(migrations.Migration):

    dependencies = [('apps', '0028_app_stages')]

    operations = [
        migrations.AddField(
            model_name='appviewevent',
            name='page',
            field=models.CharField(
                db_index=True,
                default='',
                help_text="Address without the language, like app/nusuk; '/' is the home page. "
                          "Empty on old rows that are not counted: robots, and the site reading its own API",
                max_length=200,
            ),
        ),
        migrations.AlterField(
            model_name='appviewevent',
            name='app',
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                related_name='view_events', to='apps.app',
            ),
        ),
        migrations.AlterField(
            model_name='appviewevent',
            name='referrer',
            field=models.URLField(
                blank=True,
                help_text="The site the visitor came from, '' if unknown; null on the pages after the first",
                max_length=2000,
                null=True,
            ),
        ),
        # The server from before this change writes rows too, until it is replaced or after going back to it
        migrations.RunSQL("ALTER TABLE app_view_events ALTER COLUMN page SET DEFAULT ''", migrations.RunSQL.noop),
        migrations.RunPython(count_people, migrations.RunPython.noop),
    ]
