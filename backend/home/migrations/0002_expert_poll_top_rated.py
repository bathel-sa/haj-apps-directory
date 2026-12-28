from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('home', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='homesection',
            name='auto_rule',
            field=models.CharField(choices=[('newest', 'الأحدث إضافة'), ('most_viewed', 'الأكثر مشاهدة'), ('top_rated', 'الأعلى تقييمًا')], default='newest', help_text='للقائمة التلقائية فقط.', max_length=20, verbose_name='طريقة الترتيب'),
        ),
        migrations.AlterField(
            model_name='homesection',
            name='subtitle_ar',
            field=models.CharField(blank=True, help_text='في «تطبيق بارز»: سبب الاختيار في سطر واحد. في «ترشيحات خبير»: من هو الخبير.', max_length=200, verbose_name='السطر الفرعي بالعربية'),
        ),
        migrations.AlterField(
            model_name='homesection',
            name='type',
            field=models.CharField(choices=[('spotlight', 'تطبيق بارز (بطاقة كبيرة)'), ('category', 'تصنيف'), ('collection', 'مجموعة مختارة'), ('auto', 'قائمة تلقائية'), ('cards', 'بطاقات اختصار'), ('expert', 'ترشيحات خبير'), ('poll', 'تصويت الزوار')], max_length=20, verbose_name='نوع القسم'),
        ),
    ]
