import apps.validators
import core.storage.r2_storage
from django.db import migrations, models
import django.db.models.deletion
import home.models


class Migration(migrations.Migration):

    dependencies = [
        ("categories", "0007_add_urdu_fields"),
        ("apps", "0028_app_stages"),
        ("home", "0002_expert_poll_top_rated"),
    ]

    operations = [
        migrations.AlterField(
            model_name="homesection",
            name="ends_at",
            field=models.DateTimeField(
                blank=True,
                help_text="بتوقيت مكة المكرمة. اتركه فارغًا للبقاء دون نهاية.",
                null=True,
                verbose_name="ينتهي في",
            ),
        ),
        migrations.AlterField(
            model_name="homesection",
            name="starts_at",
            field=models.DateTimeField(
                blank=True,
                help_text="بتوقيت مكة المكرمة. اتركه فارغًا للظهور فورًا.",
                null=True,
                verbose_name="يبدأ في",
            ),
        ),
        migrations.AlterField(
            model_name="homesection",
            name="subtitle_ar",
            field=models.CharField(
                blank=True,
                help_text="في «بنر»: سبب اختيار التطبيق الأول في سطر واحد. في «ترشيحات خبير»: من هو الخبير.",
                max_length=200,
                verbose_name="السطر الفرعي بالعربية",
            ),
        ),
        migrations.AlterField(
            model_name="homesection",
            name="type",
            field=models.CharField(
                choices=[
                    ("spotlight", "بنر (تطبيق الأسبوع وإعلانات)"),
                    ("category", "تصنيف"),
                    ("collection", "مجموعة مختارة"),
                    ("auto", "قائمة تلقائية"),
                    ("cards", "بطاقات اختصار"),
                    ("expert", "ترشيحات خبير"),
                    ("poll", "تصويت الزوار"),
                ],
                max_length=20,
                verbose_name="نوع القسم",
            ),
        ),
        migrations.CreateModel(
            name="HomeBanner",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("is_active", models.BooleanField(default=True, verbose_name="نشط")),
                (
                    "starts_at",
                    models.DateTimeField(
                        blank=True,
                        help_text="بتوقيت مكة المكرمة. اتركه فارغًا للظهور فورًا.",
                        null=True,
                        verbose_name="يبدأ في",
                    ),
                ),
                (
                    "ends_at",
                    models.DateTimeField(
                        blank=True,
                        help_text="بتوقيت مكة المكرمة. اتركه فارغًا للبقاء دون نهاية.",
                        null=True,
                        verbose_name="ينتهي في",
                    ),
                ),
                (
                    "sort_order",
                    models.PositiveIntegerField(
                        default=100,
                        help_text="الأصغر أولًا، مع تطبيقات القسم في ترتيب واحد.",
                        verbose_name="ترتيب العرض",
                    ),
                ),
                (
                    "badge",
                    models.CharField(
                        blank=True,
                        choices=[
                            ("ad", "إعلان"),
                            ("new", "جديد"),
                            ("initiative", "مبادرة"),
                        ],
                        default="ad",
                        help_text="اختر «إعلان» لكل ما له مقابل، حتى يعرف الزائر أنه إعلان.",
                        max_length=20,
                        verbose_name="الوسم",
                    ),
                ),
                (
                    "title_ar",
                    models.CharField(
                        help_text="مطلوب حتى لو كان النص داخل الصورة، لأن قارئ الشاشة يقرؤه للمكفوفين.",
                        max_length=80,
                        verbose_name="العنوان بالعربية",
                    ),
                ),
                (
                    "title_en",
                    models.CharField(
                        blank=True, max_length=80, verbose_name="العنوان بالإنجليزية"
                    ),
                ),
                (
                    "title_ur",
                    models.CharField(
                        blank=True, max_length=80, verbose_name="العنوان بالأردية"
                    ),
                ),
                (
                    "subtitle_ar",
                    models.CharField(
                        blank=True,
                        max_length=140,
                        verbose_name="سطر تحت العنوان بالعربية",
                    ),
                ),
                (
                    "subtitle_en",
                    models.CharField(
                        blank=True,
                        max_length=140,
                        verbose_name="سطر تحت العنوان بالإنجليزية",
                    ),
                ),
                (
                    "subtitle_ur",
                    models.CharField(
                        blank=True,
                        max_length=140,
                        verbose_name="سطر تحت العنوان بالأردية",
                    ),
                ),
                (
                    "button_ar",
                    models.CharField(
                        blank=True,
                        help_text="مثل: سجّل الآن. اتركه فارغًا لإعلان بلا زر.",
                        max_length=30,
                        verbose_name="نص الزر بالعربية",
                    ),
                ),
                (
                    "button_en",
                    models.CharField(
                        blank=True, max_length=30, verbose_name="نص الزر بالإنجليزية"
                    ),
                ),
                (
                    "button_ur",
                    models.CharField(
                        blank=True, max_length=30, verbose_name="نص الزر بالأردية"
                    ),
                ),
                (
                    "show_text",
                    models.BooleanField(
                        default=True,
                        help_text="ألغه إذا كان التصميم جاهزًا والنص مكتوبًا داخل الصورة.",
                        verbose_name="أظهر النص فوق الصورة",
                    ),
                ),
                (
                    "image_wide",
                    models.ImageField(
                        blank=True,
                        help_text="2560×640 بكسل، حتى 5 ميجابايت. اجعل المهم في الوسط، فالشاشات الأصغر تقص الجانبين. بلا صورة يظهر النص على خلفية داكنة.",
                        storage=core.storage.r2_storage.R2Storage(),
                        upload_to=home.models.banner_upload_path,
                        validators=[apps.validators.validate_image_file],
                        verbose_name="صورة الكمبيوتر",
                    ),
                ),
                (
                    "image_phone",
                    models.ImageField(
                        blank=True,
                        help_text="1200×760 بكسل، حتى 5 ميجابايت. إذا تركتها فارغة تظهر صورة الكمبيوتر مقصوصة.",
                        storage=core.storage.r2_storage.R2Storage(),
                        upload_to=home.models.banner_upload_path,
                        validators=[apps.validators.validate_image_file],
                        verbose_name="صورة الجوال",
                    ),
                ),
                (
                    "link",
                    models.URLField(
                        blank=True,
                        help_text="رابط آمن (https)، ويفتح في صفحة جديدة. اختر وجهة واحدة، أو اترك الكل فارغًا لإعلان بلا رابط.",
                        max_length=500,
                        verbose_name="رابط خارجي",
                    ),
                ),
                (
                    "page",
                    models.CharField(
                        blank=True,
                        choices=[
                            ("mushaf", "المصحف"),
                            ("hajj-umrah", "الحج والعمرة"),
                            ("haram-map", "خريطة الحرم"),
                            ("live", "البث المباشر"),
                        ],
                        max_length=20,
                        verbose_name="صفحة في الموقع",
                    ),
                ),
                (
                    "app",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="home_banners",
                        to="apps.app",
                        verbose_name="التطبيق",
                    ),
                ),
                (
                    "category",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="home_banners",
                        to="categories.category",
                        verbose_name="التصنيف",
                    ),
                ),
                (
                    "section",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="banners",
                        to="home.homesection",
                    ),
                ),
            ],
            options={
                "verbose_name": "إعلان",
                "verbose_name_plural": "إعلانات البنر",
                "db_table": "home_banners",
                "ordering": ["sort_order", "id"],
            },
        ),
    ]
