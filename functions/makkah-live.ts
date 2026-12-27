/**
 * GET /makkah-live: the YouTube id of the Makkah broadcast of the Saudi Quran channel.
 * The channel runs several broadcasts, so YouTube's embed by channel does not work,
 * and the id changes when the channel starts its broadcast again.
 */

const CHANNEL = 'https://www.youtube.com/channel/UCos52azQNBgW63_9uDJoPDA/live';
/** The broadcast on 27 December 2026, for when YouTube does not answer us */
const LAST_KNOWN = 'IsJTAdC3-Jw';

/** The id in the page of a channel that is on air, or null */
export function liveId(html: string): string | null {
  const id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})">/)?.[1];
  return id && html.includes('"isLive":true') ? id : null;
}

export const onRequestGet = async (): Promise<Response> => {
  let id: string | null = null;
  try {
    const response = await fetch(CHANNEL, {
      headers: { 'Accept-Language': 'en', Cookie: 'SOCS=CAI' }, // without it Europe gets a consent page
      signal: AbortSignal.timeout(8000),
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 600, '300-599': 0 } },
    } as any);
    id = liveId(await response.text());
  } catch (error) {
    console.error('makkah-live', error);
  }
  return Response.json({ id: id ?? LAST_KNOWN, current: !!id }, { headers: { 'Cache-Control': 'public, max-age=300' } });
};
