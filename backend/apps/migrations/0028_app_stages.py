from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('apps', '0027_app_cover_color'),
    ]

    operations = [
        migrations.AddField(
            model_name='app',
            name='stages',
            field=models.JSONField(
                blank=True,
                default=list,
                help_text='متى يحتاج الحاج أو المعتمر هذا التطبيق؟ يُستخدم في «ساعدني أختار». إن تركته فارغًا استخدم الموقع مراحله المعروفة إن وُجدت.',
            ),
        ),
        # So that the version before this one can still add an app
        migrations.RunSQL(
            "ALTER TABLE apps ALTER COLUMN stages SET DEFAULT '[]'", migrations.RunSQL.noop
        ),
    ]
