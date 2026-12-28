import { signal } from '@angular/core';

const API = 'https://api.mp3quran.net/v4/recitations';
const SURAHS = 114;

/** Imams of Al-Masjid Al-Haram, past and present, by their id at MP3Quran. All have the time of each verse. */
export const HARAM_RECITERS = [
  { id: 97, ar: 'ماهر المعيقلي', en: 'Maher Al-Muaiqly' },
  { id: 52, ar: 'عبدالرحمن السديس', en: 'Abdulrahman Al-Sudais' },
  { id: 89, ar: 'ياسر الدوسري', en: 'Yasser Al-Dosari' },
  { id: 60, ar: 'عبدالله عواد الجهني', en: 'Abdullah Awwad Al-Juhani' },
  { id: 181, ar: 'بندر بليلة', en: 'Bandar Balila' },
  { id: 207, ar: 'بدر التركي', en: 'Badr Al-Turki' },
  { id: 30, ar: 'سعود الشريم', en: 'Saud Al-Shuraim' },
];

export interface Reciter {
  id: number;
  name: string;
}

/** Everyone else at MP3Quran with a whole Quran in the riwayah of our mushaf, Hafs, and the time of each verse */
export async function otherReciters(lang: string): Promise<Reciter[]> {
  const found = new Map<string, number>();
  let next: string | null = `${API}?riwayah=hafs_an_asim&style=murattal&limit=200&locale=${lang === 'en' ? 'en' : 'ar'}`;
  while (next) {
    const response: Response = await fetch(next);
    if (!response.ok) throw new Error(`${next} ${response.status}`);
    const { data, links } = await response.json();
    for (const { id, reciter, has_ayah_timings, coverage, riwayahs } of data) {
      const isWhole = has_ayah_timings && coverage.complete && riwayahs.length === 1;
      if (!isWhole || HARAM_RECITERS.some((imam) => imam.id === id) || found.has(reciter.name)) continue;
      found.set(reciter.name, id);
    }
    next = links.next && new URL(links.next, API).href;
  }
  return [...found].map(([name, id]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, lang));
}

const json = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return (await response.json()).data;
};

/** Plays a reciter verse by verse, on to the end of the Quran. */
export class Recitation {
  /** The verse being recited, as '2:255' */
  readonly verse = signal<string | null>(null);
  readonly isPlaying = signal(false);
  readonly hasFailed = signal(false);

  private readonly audio = new Audio();
  private reciter = 0;
  private surah = 0;
  /** [verse, start, end] in milliseconds, in the order heard */
  private timings: [number, number, number][] = [];
  private request = 0;

  constructor() {
    this.audio.preload = 'none';
    this.audio.onplay = () => this.isPlaying.set(true);
    this.audio.onpause = () => this.isPlaying.set(false);
    this.audio.ontimeupdate = () => this.follow();
    this.audio.onended = () => {
      if (this.surah < SURAHS) this.play(this.reciter, this.surah + 1, 1);
      else this.stop();
    };
    this.audio.onerror = () => this.fail();
  }

  async play(reciter: number, surah: number, verse: number): Promise<void> {
    const request = ++this.request;
    this.hasFailed.set(false);
    // Safari lets a page play later only if the element was loaded during the tap
    if (!this.audio.src) this.audio.load();
    try {
      if (reciter !== this.reciter || surah !== this.surah) {
        this.audio.pause();
        const at = `${API}/${reciter}/surahs/${surah}`;
        const [info, times] = await Promise.all([json(at), json(`${at}/ayah-timings`)]);
        if (request !== this.request) return;
        const files = info.files;
        this.audio.src = (files.mp3_64 ?? files.original ?? Object.values<any>(files)[0]).url;
        this.timings = times.ayahs;
        this.reciter = reciter;
        this.surah = surah;
      }
      const start = verse === 1 ? 0 : (this.timings.find(([number]) => number === verse)?.[1] ?? 0);
      this.audio.currentTime = start / 1000;
      this.verse.set(`${surah}:${verse}`);
      await this.audio.play();
    } catch (error) {
      // A newer request stops the older one with an AbortError
      if (request === this.request && (error as Error).name !== 'AbortError') this.fail();
    }
  }

  pause(): void {
    this.audio.pause();
  }

  resume(): void {
    this.audio.play().catch(() => this.fail());
  }

  stop(): void {
    this.request++;
    this.audio.pause();
    this.verse.set(null);
  }

  destroy(): void {
    this.stop();
    this.audio.onerror = null;
    this.audio.removeAttribute('src');
    this.audio.load();
  }

  private follow(): void {
    if (this.audio.paused) return;
    const now = this.audio.currentTime * 1000;
    const verse = this.timings.filter(([, start]) => start <= now).at(-1)?.[0];
    if (verse) this.verse.set(`${this.surah}:${verse}`);
  }

  private fail(): void {
    this.stop();
    this.surah = 0;
    this.hasFailed.set(true);
  }
}
