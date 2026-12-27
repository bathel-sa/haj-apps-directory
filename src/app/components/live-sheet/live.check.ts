// Run: node --experimental-strip-types src/app/components/live-sheet/live.check.ts
import assert from 'node:assert';
// @ts-ignore Node needs the extension; this file is not part of the app build
import { liveId } from '../../../../functions/makkah-live.ts';

const link = '<link rel="canonical" href="https://www.youtube.com/watch?v=IsJTAdC3-Jw">';
assert.equal(liveId(link + '"isLive":true'), 'IsJTAdC3-Jw');
assert.equal(liveId(link), null);
assert.equal(liveId('<link rel="canonical" href="https://www.youtube.com/channel/UC">"isLive":true'), null);
console.log('live ok');
