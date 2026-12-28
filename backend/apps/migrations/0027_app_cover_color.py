import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('apps', '0026_add_urdu_fields'),
    ]

    operations = [
        migrations.AddField(
            model_name='app',
            name='cover_color',
            field=models.CharField(
                blank=True,
                default='',
                help_text='لون خلفية غلاف التطبيق في الموقع، ويمكن تركه فارغًا.',
                max_length=7,
                validators=[django.core.validators.RegexValidator('^#[0-9a-fA-F]{6}$', 'اكتب اللون بهذه الصيغة: #1d6a5c')],
            ),
        ),
    ]
