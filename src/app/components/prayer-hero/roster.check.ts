// Run: node --experimental-strip-types src/app/components/prayer-hero/roster.check.ts
import assert from 'node:assert';
// @ts-ignore Node needs the extension; this file is not part of the app build
import { parseRoster } from '../../../../functions/makkah-roster.ts';

const imam = { n: 'أ.د. ماهر بن حمد المعيقلي', c: 'ماهر بن حمد المعيقلي', s: '1516' };
const muezzin = { n: 'محمد بن علي شاكر', c: 'محمد بن علي شاكر' };
const roster = parseRoster({
  makkah: [
    {
      date: '2027-01-01',
      prayers: [
        { k: 'preFajr', at: '2027-01-01T01:37:00Z', imam: null, muezzin },
        { k: 'dhuhr', at: '2027-01-01T09:24:00Z', imam: null, muezzin: null },
        { k: 'asr', at: '2027-01-01T12:29:00Z', imam, muezzin },
        { k: 'isha', at: 'soon', imam, muezzin },
      ],
    },
  ],
});
assert.deepEqual(roster, {
  '2027-01-01': {
    dhuhr: { minute: 744, imam: null, muezzin: null },
    asr: {
      minute: 929,
      imam: { ar: 'أ.د. ماهر بن حمد المعيقلي', en: 'Prof. Maher bin Hamad Al-Muaiqly' },
      muezzin: { ar: 'محمد بن علي شاكر', en: 'محمد بن علي شاكر' },
    },
  },
});
assert.throws(() => parseRoster({ makkah: [] }));
assert.throws(() => parseRoster({}));
console.log('roster ok');
