/**
 * GET /makkah-roster: prayer times, imams and muezzins of Al-Masjid Al-Haram for about a week.
 * Browsers cannot read the Haramain Platform file from our domain, so this passes it on.
 */

const SOURCE = 'https://haramain.prh.gov.sa/roster/prayer_roster.json';
const FRESH_SECONDS = 3600;
const PRAYERS: Record<string, string> = {
  fajr: 'fajr', dhuhr: 'dhuhr', jumuah: 'dhuhr', asr: 'asr', maghrib: 'maghrib', isha: 'isha',
};
const TITLES: Record<string, string> = { 'أ.د.': 'Prof.', 'د.': 'Dr.', 'الشيخ': 'Sheikh' };

// Spellings from the platform's English page. A name that is not here shows in Arabic.
const ENGLISH: Record<string, string> = {
  'أسامة بن عبدالله خياط': 'Osama bin Abdullah Khayyat',
  'الوليد بن خالد الشمسان': 'Al-Waleed bin Khalid Al-Shamsan',
  'بندر بن عبدالعزيز بليلة': 'Bandar bin Abdulaziz Baleela',
  'عبدالرحمن بن عبدالعزيز السديس': 'Abdulrahman bin Abdulaziz Al-Sudais',
  'عبدالله بن عواد الجهني': 'Abdullah bin Awwad Al-Juhani',
  'فيصل بن جميل غزاوي': 'Faisal bin Jameel Ghazzawi',
  'ماهر بن حمد المعيقلي': 'Maher bin Hamad Al-Muaiqly',
  'ياسر بن راشد الدوسري': 'Yasser bin Rashid Al-Dosari',
  'بدر بن محمد التركي': 'Badr bin Mohammed Al-Turki',
  'أحمد بن عبدالله بصنوي': 'Ahmed bin Abdullah Basnawi',
  'أحمد بن علي النحاس': 'Ahmed bin Ali Al-Nahhas',
  'أحمد بن يونس خوجة': 'Ahmed bin Younis Khoja',
  'تركي بن طلال الحسني': 'Turki bin Talal Al-Hasani',
  'توفيق بن عبدالحفيظ خوج': 'Tawfiq bin Abdulhafeez Khouj',
  'سامي بن عبدالرحيم ريس': 'Sami bin Abdulrahim Rayyis',
  'سعيد بن عمر فلاته': 'Saeed bin Omar Fallatah',
  'سهيل بن عبدالمالك حافظ': 'Suhail bin Abdulmalik Hafez',
  'عبدالله بن أحمد باعفيف': "Abdullah bin Ahmed Ba'afif",
  'عصام بن علي خان': 'Essam bin Ali Khan',
  'علي بن أحمد ملا': 'Ali bin Ahmed Mulla',
  'عماد بن علي بقري': 'Emad bin Ali Baqri',
  'ماجد بن إبراهيم العباس': 'Majed bin Ibrahim Al-Abbas',
  'محمد بن أحمد باسعد': 'Mohammed bin Ahmed Basaad',
  'نايف بن صالح فيده': 'Naif bin Saleh Fida',
  'هاشم بن محمد السقاف': 'Hashim bin Mohammed Al-Saqqaf',
};

/** `n` is the name with its title, `c` the name alone */
function person(p: any): { ar: string; en: string } | null {
  if (typeof p?.n !== 'string' || !p.n) return null;
  const english = ENGLISH[p.c];
  const title = english ? (TITLES[p.n.replace(p.c, '').trim()] ?? '') : '';
  return { ar: p.n, en: english ? `${title} ${english}`.trim() : p.n };
}

/** { '2026-12-27': { fajr: { minute, imam, muezzin }, … } }, with minutes after midnight in Makkah */
export function parseRoster(source: any) {
  const days: Record<string, any> = {};
  for (const { date, prayers } of source.makkah) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Unexpected date in the roster');
    days[date] = {};
    for (const prayer of prayers) {
      const key = PRAYERS[prayer.k];
      const minute = (Date.parse(prayer.at) - Date.parse(date)) / 6e4 + 180;
      if (!key || !(minute >= 0 && minute < 1440)) continue;
      days[date][key] = { minute, imam: person(prayer.imam), muezzin: person(prayer.muezzin) };
    }
  }
  if (!Object.keys(days).length) throw new Error('The roster is empty');
  return days;
}

export const onRequestGet = async ({ request, waitUntil }: any): Promise<Response> => {
  const cache = (caches as any).default;
  const lastGood = new URL('/makkah-roster?last-good', request.url).href;
  const reply = (body: string, seconds: number) =>
    new Response(body, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${seconds}` },
    });
  try {
    const response = await fetch(SOURCE, {
      headers: { 'User-Agent': 'hajapps.org' },
      signal: AbortSignal.timeout(8000),
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': FRESH_SECONDS, '300-599': 0 } },
    } as any);
    if (!response.ok) throw new Error(`The source answered ${response.status}`);
    const body = JSON.stringify(parseRoster(await response.json()));
    waitUntil(cache.put(lastGood, reply(body, 7 * 86400)));
    return reply(body, 600);
  } catch (error) {
    console.error('makkah-roster', error);
    // Every day carries its date, so an older copy is still right for the days it covers
    const saved = await cache.match(lastGood);
    return saved ? reply(await saved.text(), 600) : new Response('The roster is unavailable', { status: 502 });
  }
};
