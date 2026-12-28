"""
Create the first home page sections, once, and fill the empty cover colors.
"""

from django.core.management.base import BaseCommand
from django.db import transaction
from apps.models import App
from categories.models import Category
from home.models import HomeSection, HomeSectionItem

# (section fields, category slug, app slugs, cards)
# A card is (title_ar, title_en, title_ur, icon, target field, target).
SECTIONS = [
    ({
        'type': 'spotlight',
        'title_ar': 'تطبيق الأسبوع', 'title_en': 'App of the week', 'title_ur': 'ہفتے کی ایپ',
        'subtitle_ar': 'دروس الحرمين وخطبهما وتلاواتهما',
        'subtitle_en': 'Lessons, sermons and recitations of the Two Holy Mosques',
        'subtitle_ur': 'حرمین کے دروس اور خطبات',
    }, None, ['haramain-platform'], []),
    ({
        'type': 'collection',
        'title_ar': 'قبل السفر', 'title_en': 'Before you travel', 'title_ur': 'سفر سے پہلے',
    }, None, ['nusuk', 'tawakkalna', 'hhr-train', 'google-translate'], []),
    ({'type': 'category'}, 'rituals-and-guidance', [], []),
    ({'type': 'category'}, 'transport-and-mobility', [], []),
    ({
        'type': 'cards',
        'title_ar': 'ماذا تحتاج الآن؟', 'title_en': 'What do you need now?',
        'title_ur': 'آپ کو ابھی کیا چاہیے؟',
    }, None, [], [
        ('أحتاج إسعافًا', 'I need an ambulance', 'مجھے ایمبولینس چاہیے',
         'ambulance', 'app', 'asefne'),
        ('أحتاج مترجمًا', 'I need a translator', 'مجھے مترجم چاہیے',
         'languages', 'app', 'google-translate'),
        ('أبحث عن حافلة', 'I am looking for a bus', 'مجھے بس چاہیے',
         'bus', 'category', 'transport-and-mobility'),
        ('أقرأ القرآن', 'I want to read the Quran', 'قرآن پڑھنا ہے',
         'book-open', 'page', 'mushaf'),
    ]),
    ({
        'type': 'collection',
        'title_ar': 'داخل المسجد الحرام', 'title_en': 'Inside the Grand Mosque',
        'title_ur': 'مسجد الحرام کے اندر',
    }, None, ['haramain-platform', 'almotawif', 'mutamiroon', 'awrad'], []),
    ({'type': 'category'}, 'quran-learning-and-review', [], []),
    ({
        'type': 'poll', 'is_active': False,
        'title_ar': 'ما أفضل تطبيق للتنقل؟', 'title_en': 'What is the best app for getting around?',
        'title_ur': 'سفر کے لیے بہترین ایپ کون سی ہے؟',
        'subtitle_ar': 'اختيار الزوار: صوّت للأفضل', 'subtitle_en': "Visitors' choice: vote for the best",
        'subtitle_ur': 'زائرین کا انتخاب: بہترین کو ووٹ دیں',
    }, None, ['hhr-train', 'makkah-bus', 'careem'], []),
]

COVER_COLORS = {
    'adahi': '#1a7846',
    'almotawif': '#3b5a78',
    'arafat-sermon': '#3f7a5e',
    'asefne': '#a82a2c',
    'awrad': '#17606b',
    'careem': '#0b7d52',
    'etloha-sah': '#546a0f',
    'google-translate': '#2d62b8',
    'hajj-3d': '#6b7434',
    'hajj-mabror': '#8a6a2f',
    'hajj-rulings': '#4c8a3c',
    'hhr-train': '#8f7632',
    'makkah-bus': '#0f8a4a',
    'mutamiroon': '#16665a',
    'nusuk': '#6d5a86',
    'quran-mobasher': '#207e68',
    'taahadoo-al-quran': '#6e7c46',
    'taahod': '#0a62a6',
    'tawakkalna': '#14634f',
    'two-holy-mosques-services': '#222d3f',
    'uber': '#2b2b2e',
    'unified-mobility-platform': '#3a4356',
    'haramain-platform': '#1d6a5c',
}


class Command(BaseCommand):
    help = 'Create the first home page sections if there are none, and fill empty cover colors'

    @transaction.atomic
    def handle(self, *args, **options):
        # update() and not save(): saving an App processes its images again.
        colored = sum(
            App.objects.filter(slug=slug, cover_color='').update(cover_color=color)
            for slug, color in COVER_COLORS.items()
        )
        self.stdout.write(f'Cover colors filled: {colored}')

        if HomeSection.objects.exists():
            self.stdout.write('Home sections already exist, none created')
            return

        app_ids = dict(App.objects.values_list('slug', 'pk'))
        category_ids = dict(Category.objects.values_list('slug', 'pk'))

        for position, (fields, category, slugs, cards) in enumerate(SECTIONS, start=1):
            if category and category not in category_ids:
                self.stdout.write(self.style.WARNING(f'Skipped missing category: {category}'))
                continue
            section = HomeSection.objects.create(
                **fields, category_id=category_ids.get(category), sort_order=position * 10
            )
            items = [{'app': slug} for slug in slugs] + [
                {'title_ar': ar, 'title_en': en, 'title_ur': ur, 'icon': icon, field: target}
                for ar, en, ur, icon, field, target in cards
            ]
            for number, item in enumerate(items, start=1):
                for field, ids in (('app', app_ids), ('category', category_ids)):
                    if field in item:
                        item[f'{field}_id'] = ids.get(item.pop(field))
                if None in item.values():
                    self.stdout.write(self.style.WARNING(f'Skipped item {number} of {section}: missing slug'))
                    continue
                HomeSectionItem.objects.create(section=section, sort_order=number * 10, **item)

        self.stdout.write(self.style.SUCCESS(f'Home sections created: {HomeSection.objects.count()}'))
