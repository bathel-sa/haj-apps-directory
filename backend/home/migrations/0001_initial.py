import django.core.validators
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('apps', '0027_app_cover_color'),
        ('categories', '0007_add_urdu_fields'),
    ]

    operations = [
        migrations.CreateModel(
            name='HomeSection',
            fields=[
                ('id', models.BigAutoField(primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('type', models.CharField(choices=[('spotlight', 'تطبيق بارز (بطاقة كبيرة)'), ('category', 'تصنيف'), ('collection', 'مجموعة مختارة'), ('auto', 'قائمة تلقائية'), ('cards', 'بطاقات اختصار')], max_length=20, verbose_name='نوع القسم')),
                ('title_ar', models.CharField(blank=True, help_text='يمكن تركه فارغًا في قسم التصنيف فقط، فيظهر اسم التصنيف.', max_length=100, verbose_name='العنوان بالعربية')),
                ('title_en', models.CharField(blank=True, max_length=100, verbose_name='العنوان بالإنجليزية')),
                ('title_ur', models.CharField(blank=True, max_length=100, verbose_name='العنوان بالأردية')),
                ('subtitle_ar', models.CharField(blank=True, help_text='في «تطبيق بارز»: سبب الاختيار في سطر واحد.', max_length=200, verbose_name='السطر الفرعي بالعربية')),
                ('subtitle_en', models.CharField(blank=True, max_length=200, verbose_name='السطر الفرعي بالإنجليزية')),
                ('subtitle_ur', models.CharField(blank=True, max_length=200, verbose_name='السطر الفرعي بالأردية')),
                ('auto_rule', models.CharField(choices=[('newest', 'الأحدث إضافة'), ('most_viewed', 'الأكثر مشاهدة')], default='newest', help_text='للقائمة التلقائية فقط.', max_length=20, verbose_name='طريقة الترتيب')),
                ('visible_count', models.PositiveSmallIntegerField(default=6, help_text='من 3 إلى 12، والباقي يظهر عند الضغط على «عرض الكل».', validators=[django.core.validators.MinValueValidator(3, 'أقل عدد هو 3.'), django.core.validators.MaxValueValidator(12, 'أكبر عدد هو 12.')], verbose_name='عدد التطبيقات الظاهرة')),
                ('sort_order', models.PositiveIntegerField(default=100, help_text='الرقم الأصغر يظهر أولًا.', verbose_name='ترتيب العرض')),
                ('is_active', models.BooleanField(default=True, verbose_name='نشط')),
                ('starts_at', models.DateTimeField(blank=True, help_text='بتوقيت مكة المكرمة. اتركه فارغًا ليظهر القسم فورًا.', null=True, verbose_name='يبدأ في')),
                ('ends_at', models.DateTimeField(blank=True, help_text='بتوقيت مكة المكرمة. اتركه فارغًا ليبقى القسم دون نهاية.', null=True, verbose_name='ينتهي في')),
                ('category', models.ForeignKey(blank=True, help_text='لقسم التصنيف فقط: تظهر كل تطبيقاته المنشورة.', null=True, on_delete=django.db.models.deletion.CASCADE, related_name='home_sections', to='categories.category', verbose_name='التصنيف')),
            ],
            options={
                'verbose_name': 'قسم',
                'verbose_name_plural': 'أقسام الصفحة الرئيسية',
                'db_table': 'home_sections',
                'ordering': ['sort_order', 'id'],
            },
        ),
        migrations.CreateModel(
            name='HomeSectionItem',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('sort_order', models.PositiveIntegerField(default=100, verbose_name='ترتيب العرض')),
                ('title_ar', models.CharField(blank=True, max_length=100, verbose_name='العنوان بالعربية')),
                ('title_en', models.CharField(blank=True, max_length=100, verbose_name='العنوان بالإنجليزية')),
                ('title_ur', models.CharField(blank=True, max_length=100, verbose_name='العنوان بالأردية')),
                ('icon', models.CharField(blank=True, choices=[('ambulance', 'إسعاف'), ('languages', 'ترجمة'), ('bus', 'حافلة'), ('train-front', 'قطار'), ('map-pin', 'موقع على الخريطة'), ('book-open', 'كتاب مفتوح'), ('heart-pulse', 'صحة'), ('file-check', 'تصريح'), ('compass', 'بوصلة'), ('moon-star', 'هلال'), ('phone', 'هاتف'), ('circle-help', 'مساعدة')], max_length=20, verbose_name='الأيقونة')),
                ('page', models.CharField(blank=True, choices=[('mushaf', 'المصحف'), ('hajj-umrah', 'الحج والعمرة'), ('haram-map', 'خريطة الحرم'), ('live', 'البث المباشر')], max_length=20, verbose_name='الصفحة')),
                ('app', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='home_items', to='apps.app', verbose_name='التطبيق')),
                ('category', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='home_items', to='categories.category', verbose_name='التصنيف')),
                ('section', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='items', to='home.homesection')),
            ],
            options={
                'verbose_name': 'عنصر',
                'verbose_name_plural': 'تطبيقات القسم أو بطاقاته',
                'db_table': 'home_section_items',
                'ordering': ['sort_order', 'id'],
            },
        ),
    ]
