import { Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { DAY_MS, PRAYER_KEYS, PrayerDay, PrayerKey, makkahNow, prayerDay } from './prayer-times';

export type Person = { ar: string; en: string } | null;
/** What /makkah-roster answers (functions/makkah-roster.ts), by date */
type Roster = Record<string, Partial<Record<PrayerKey, { minute: number; imam: Person; muezzin: Person }>>>;

// Official times are within a minute or two of ours; a bigger gap is a typing mistake at the source
const MAX_OFFICIAL_GAP_MINUTES = 10;
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');

/** seconds as hh:mm:ss */
export const duration = (seconds: number) => [seconds / 3600, (seconds / 60) % 60, seconds % 60].map(pad).join(':');

export const nameKey = (key: PrayerKey, date: Date) =>
  `prayer.names.${key === 'dhuhr' && date.getUTCDay() === 5 ? 'jumuah' : key}`;

/** 'أ.د. ماهر بن حمد المعيقلي' as assets/imams/ماهر بن حمد المعيقلي.jpg; the README there lists the names */
const photo = (person: Person) => person && `assets/imams/${person.ar.replace(/^(أ\.د\.|د\.|الشيخ) /, '')}.jpg`;

/** Photos whose licence asks for a visible credit, by file */
export const PHOTO_CREDITS: Record<string, { author: string; source: string; license: string; licenseUrl: string }> = {
  'assets/imams/فيصل بن جميل غزاوي.jpg': {
    author: 'Lectures from Al-Masjid Al-Haram',
    source: 'https://commons.wikimedia.org/wiki/File:Faisal_bin_Jameel_Ghazzawi_1,_Masjid_al-Haram.png',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
  },
};

/** The clock in Makkah, its prayer times, and the imams and muezzins of Al-Masjid Al-Haram. */
@Injectable({ providedIn: 'root' })
export class MakkahPrayersService {
  readonly now = signal(makkahNow());
  private readonly roster = signal<Roster>({});

  readonly today = computed(() => Math.floor(this.now() / DAY_MS));
  readonly minute = computed(() => (this.now() % DAY_MS) / 6e4);

  /** The next prayer of today, or null after Isha */
  readonly nextToday = computed(() => {
    const times = this.dayAt(this.today());
    return PRAYER_KEYS.find((key) => key !== 'sunrise' && times[key] > this.minute()) ?? null;
  });

  readonly countdown = computed(() => {
    const next = this.nextToday();
    const dayNumber = this.today() + (next ? 0 : 1);
    const key = next ?? 'fajr';
    const at = this.dayAt(dayNumber)[key];
    return {
      key,
      dayNumber,
      name: nameKey(key, this.dayAt(dayNumber).date),
      left: duration(Math.max(0, Math.ceil((at + (next ? 0 : 1440) - this.minute()) * 60))),
      at,
    };
  });

  constructor() {
    inject(NgZone).runOutsideAngular(() => {
      setInterval(() => this.now.set(makkahNow()), 1000);
      // Without the roster the site keeps its own calculated times, and shows no names
      fetch('/makkah-roster')
        .then((response) => (response.ok ? response.json() : {}))
        .then((roster: Roster) => this.roster.set(roster))
        .catch(() => {});
    });
  }

  isOfficial(dayNumber: number): boolean {
    return !!this.rosterOf(dayNumber);
  }

  /** Imam and muezzin of a prayer, or null when the roster does not cover it */
  people(key: PrayerKey, dayNumber: number, lang: string): { role: string; name: string | null; photo: string | null }[] | null {
    const prayer = this.rosterOf(dayNumber)?.[key];
    if (!prayer) return null;
    const name = (person: Person) => person && person[lang === 'en' ? 'en' : 'ar'];
    return [
      { role: 'prayer.imam', name: name(prayer.imam), photo: photo(prayer.imam) },
      { role: 'prayer.muezzin', name: name(prayer.muezzin), photo: photo(prayer.muezzin) },
    ];
  }

  /** Calculated times, replaced by the official ones where the roster has them */
  dayAt(dayNumber: number): PrayerDay {
    const day = { ...prayerDay(dayNumber) };
    const official = this.rosterOf(dayNumber);
    for (const key of PRAYER_KEYS) {
      const minute = official?.[key]?.minute;
      if (minute !== undefined && Math.abs(minute - day[key]) <= MAX_OFFICIAL_GAP_MINUTES) day[key] = minute;
    }
    return day;
  }

  private rosterOf(dayNumber: number): Roster[string] | undefined {
    return this.roster()[new Date(dayNumber * DAY_MS).toISOString().slice(0, 10)];
  }
}
