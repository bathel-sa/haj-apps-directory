// Run: node --experimental-strip-types src/app/components/app-rating/top-rated.check.ts
import assert from 'node:assert';
// @ts-ignore Node needs the extension; this file is not part of the app build
import { topRatedFirst } from './top-rated.ts';

const app = (slug: string, average = 0, count = 0): any => ({ slug, Apps_Avg_Rating: average, Review_Count: count });
const order = (...apps: any[]) => apps.sort(topRatedFirst(apps)).map((a) => a.slug);
assert.deepEqual(order(app('few', 5, 5), app('many', 4.8, 200), app('poor', 2, 50)), ['many', 'few', 'poor']);
assert.deepEqual(order(app('none'), app('bad', 1, 9), app('none2')), ['bad', 'none', 'none2']);
assert.deepEqual(order(app('a'), app('b')), ['a', 'b']);
console.log('ratings ok');
