from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('apps', '0028_app_stages'),
        ('home', '0002_expert_poll_top_rated'),
    ]

    operations = [
        migrations.CreateModel(
            name='ChooserAnswer',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('stage', models.CharField(choices=[('prepare', 'أجهّز للسفر'), ('makkah', 'في مكة'), ('mashair', 'في المشاعر'), ('madinah', 'في المدينة'), ('home', 'عدت إلى بلدي')], max_length=20, verbose_name='المرحلة')),
                ('need', models.CharField(max_length=120, verbose_name='الاحتياج')),
                ('first_time', models.BooleanField(verbose_name='أول مرة')),
                ('lang', models.CharField(choices=[('ar', 'العربية'), ('en', 'الإنجليزية'), ('ur', 'الأردية')], max_length=2, verbose_name='اللغة')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='التاريخ')),
            ],
            options={
                'verbose_name': 'إجابة',
                'verbose_name_plural': 'إجابات «ساعدني أختار»',
                'db_table': 'chooser_answers',
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='SiteFeedback',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('device', models.CharField(editable=False, max_length=64, unique=True)),
                ('found', models.BooleanField(verbose_name='وجد ما يحتاجه')),
                ('reasons', models.JSONField(blank=True, default=list, verbose_name='الأسباب')),
                ('lang', models.CharField(choices=[('ar', 'العربية'), ('en', 'الإنجليزية'), ('ur', 'الأردية')], max_length=2, verbose_name='اللغة')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='التاريخ')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='آخر تعديل')),
            ],
            options={
                'verbose_name': 'رأي في الموقع',
                'verbose_name_plural': 'الآراء في الموقع',
                'db_table': 'site_feedback',
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='PollVote',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('device', models.CharField(editable=False, max_length=64)),
                ('app', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='poll_votes', to='apps.app')),
                ('section', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='votes', to='home.homesection')),
            ],
            options={
                'verbose_name': 'صوت',
                'verbose_name_plural': 'أصوات',
                'db_table': 'poll_votes',
            },
        ),
        migrations.CreateModel(
            name='AppRating',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('device', models.CharField(editable=False, max_length=64)),
                ('stars', models.PositiveSmallIntegerField(verbose_name='النجوم')),
                ('tags', models.JSONField(blank=True, default=list, verbose_name='المزايا')),
                ('lang', models.CharField(choices=[('ar', 'العربية'), ('en', 'الإنجليزية'), ('ur', 'الأردية')], max_length=2, verbose_name='اللغة')),
                ('ip_hash', models.CharField(editable=False, max_length=64)),
                ('status', models.CharField(choices=[('counted', 'محتسب'), ('held', 'بانتظار الاعتماد')], default='counted', max_length=10, verbose_name='الحالة')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='التاريخ')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='آخر تعديل')),
                ('app', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='ratings', to='apps.app', verbose_name='التطبيق')),
            ],
            options={
                'verbose_name': 'تقييم',
                'verbose_name_plural': 'تقييمات التطبيقات',
                'db_table': 'app_ratings',
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddConstraint(
            model_name='pollvote',
            constraint=models.UniqueConstraint(fields=('device', 'section'), name='one_vote_per_device_and_section'),
        ),
        migrations.AddIndex(
            model_name='apprating',
            index=models.Index(fields=['ip_hash', 'created_at'], name='app_ratings_ip_created'),
        ),
        migrations.AddConstraint(
            model_name='apprating',
            constraint=models.UniqueConstraint(fields=('device', 'app'), name='one_rating_per_device_and_app'),
        ),
    ]
