// Run: node --experimental-strip-types src/app/components/prayer-hero/prayer-times.check.ts
import assert from 'node:assert';
// @ts-ignore Node needs the extension; this file is not part of the app build
import { prayerDay, PRAYER_KEYS } from './prayer-times.ts';

const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const times = (date: string) => {
  const day = prayerDay(Date.parse(date) / 864e5);
  return PRAYER_KEYS.map((key: (typeof PRAYER_KEYS)[number]) => clock(day[key])).join(' ');
};

// haramain.prh.gov.sa on 27 December 2026
assert.equal(times('2026-12-27'), '5:35 6:57 12:22 15:26 17:47 19:17');
assert.equal(times('2026-12-29'), '5:36 6:57 12:23 15:27 17:48 19:18');
assert.equal(times('2027-01-01'), '5:37 6:58 12:24 15:29 17:50 19:20');
// Ramadan 1448: Isha is two hours after Maghrib
const ramadan = prayerDay(Date.parse('2027-02-15') / 864e5);
assert.equal(ramadan.isha - ramadan.maghrib, 120);
// 2027 totals of Fajr, Sunrise, Dhuhr and Maghrib from the Aladhan calendar (method 4)
const total = { fajr: 0, sunrise: 0, dhuhr: 0, maghrib: 0 };
for (let i = 0; i < 365; i++) {
  const day = prayerDay(Date.UTC(2027, 0, 1) / 864e5 + i);
  for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += day[key];
}
assert.deepEqual(total, { fajr: 108003, sunrise: 137348, dhuhr: 270355, maghrib: 403360 });
console.log('prayer times ok');
