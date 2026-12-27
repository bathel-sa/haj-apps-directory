/** Prayer times in Makkah by the Umm al-Qura method, as minutes after midnight in Makkah. */

export const PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type PrayerKey = (typeof PRAYER_KEYS)[number];
export type PrayerDay = Record<PrayerKey, number> & { date: Date; declination: number };

export const DAY_MS = 864e5;
const RAD = Math.PI / 180;
const LATITUDE = 21.4225;
const LONGITUDE = 39.8262;
const UTC_OFFSET_HOURS = 3; // Saudi Arabia has no daylight saving time

const hijriMonth = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', month: 'numeric' });

/** Milliseconds since 1970 on a clock in Makkah. */
export const makkahNow = (): number => Date.now() + UTC_OFFSET_HOURS * 36e5;

/** Sun declination (radians) and solar noon (hours), from days since J2000. Formulas: praytimes.org */
function sun(days: number): { declination: number; noon: number } {
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const meanLongitude = 280.459 + 0.98564736 * days;
  const longitude = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const obliquity = (23.439 - 36e-8 * days) * RAD;
  const ascension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude)) / RAD / 15;
  return {
    declination: Math.asin(Math.sin(obliquity) * Math.sin(longitude)),
    noon: (((12 - meanLongitude / 15 + ascension) % 24) + 24) % 24,
  };
}

const cache = new Map<number, PrayerDay>();

/** @param dayNumber whole days since 1 January 1970 */
export function prayerDay(dayNumber: number): PrayerDay {
  const cached = cache.get(dayNumber);
  if (cached) return cached;

  const latitude = LATITUDE * RAD;
  const at = (hour: number) => sun(dayNumber - 10957.5 + hour / 24 - LONGITUDE / 360);
  // Solar time at which the sun is `depression` degrees below the horizon, near `hour`
  const crossing = (depression: number, hour: number, side: 1 | -1) => {
    const { declination, noon } = at(hour);
    const cosine =
      (-Math.sin(depression * RAD) - Math.sin(latitude) * Math.sin(declination)) /
      (Math.cos(latitude) * Math.cos(declination));
    return noon + (side * Math.acos(cosine)) / RAD / 15;
  };
  const minutes = (solarHour: number) => Math.round((solarHour - LONGITUDE / 15 + UTC_OFFSET_HOURS) * 60);
  const asrAltitude = Math.atan(1 / (1 + Math.tan(Math.abs(latitude - at(13).declination)))) / RAD;

  const date = new Date(dayNumber * DAY_MS + DAY_MS / 2);
  const maghrib = minutes(crossing(0.833, 18, 1));
  const isRamadan = parseInt(hijriMonth.format(date), 10) === 9;
  const day: PrayerDay = {
    date,
    declination: at(12).declination,
    fajr: minutes(crossing(18.5, 5, -1)),
    sunrise: minutes(crossing(0.833, 6, -1)),
    dhuhr: minutes(at(12).noon),
    asr: minutes(crossing(-asrAltitude, 13, 1)),
    maghrib,
    isha: maghrib + (isRamadan ? 120 : 90),
  };
  cache.set(dayNumber, day);
  return day;
}

/** Sun altitude in degrees at a minute of the day. */
export function sunAltitude(day: PrayerDay, minute: number): number {
  const latitude = LATITUDE * RAD;
  const hourAngle = (minute - day.dhuhr) * 0.25 * RAD;
  return (
    Math.asin(
      Math.sin(latitude) * Math.sin(day.declination) +
        Math.cos(latitude) * Math.cos(day.declination) * Math.cos(hourAngle),
    ) / RAD
  );
}
