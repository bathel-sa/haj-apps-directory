import { PRAYER_KEYS, PrayerDay, PrayerKey, sunAltitude } from './prayer-times';

export interface SceneOptions {
  day: PrayerDay;
  minute: number;
  next: PrayerKey | null;
  /** 0 = search view, 1 = prayer panel open */
  expanded: number;
  width: number;
  height: number;
  horizon: number;
  rtl: boolean;
  focused: boolean;
  names: Record<PrayerKey, string>;
}

type Rgb = number[];
type Stop = [altitude: number, top: string, horizon: string];

const SUNRISE_SKY: Stop[] = [
  [-20, '#08080d', '#171722'],
  [-12, '#10172b', '#3f4867'],
  [-5, '#26365a', '#a58d88'],
  [1, '#5f6c88', '#f3cd90'],
  [10, '#d2b276', '#f6e6c0'],
  [40, '#dcb970', '#f5e7c2'],
];
const SUNSET_SKY: Stop[] = [
  [-20, '#08080d', '#1c161c'],
  [-12, '#170f1a', '#52293a'],
  [-5, '#35203a', '#c1583a'],
  [1, '#7a4639', '#f59a4c'],
  [10, '#cf9c55', '#f7cf88'],
  [40, '#dcb970', '#f5e7c2'],
];
const DARK_INK = '#1d1608';
const LIGHT_INK = '#fff8e6';
const GROUND = '#0d0b09';
const GOLD = '#dfc27d';
const SMALL_WIDTH = 800;

const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: (i * 0.6180339) % 1,
  y: ((i * 0.7548776) % 1) ** 1.4,
  r: 0.5 + ((i * 37) % 10) / 9,
}));

// Where each name sits beside its dot, for a left-to-right day
const LABEL_OFFSET: Record<PrayerKey, [x: number, y: number]> = {
  fajr: [-34, -7],
  sunrise: [34, 24],
  dhuhr: [0, -26],
  asr: [26, -8],
  maghrib: [-34, 24],
  isha: [36, -7],
};

const parseHex = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const css = (color: Rgb) => `rgb(${color.map(Math.round).join()})`;

function skyColors(altitude: number, morning: boolean): [Rgb, Rgb] {
  const stops = morning ? SUNRISE_SKY : SUNSET_SKY;
  let i = stops.findIndex((stop) => stop[0] > altitude);
  if (i < 0) i = stops.length;
  const from = stops[Math.max(0, i - 1)];
  const to = stops[Math.min(stops.length - 1, i)];
  const f = from === to ? 0 : (altitude - from[0]) / (to[0] - from[0]);
  const mix = (a: string, b: string) => parseHex(a).map((v, k) => v + (parseHex(b)[k] - v) * f);
  return [mix(from[1], to[1]), mix(from[2], to[2])];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function haram(x: number, y: number, s: number, dark: boolean, floodlit: boolean): string {
  const far = floodlit ? '#a98548' : dark ? '#1d1a1c' : '#8f6d33';
  const near = floodlit ? '#5a4424' : dark ? '#100e0f' : '#4b3613';
  const arches = floodlit ? '#ffe2a0' : dark ? '#c79b4a' : '#f2d99c';
  const minaret = (dx: number, h: number) => {
    const cx = x + dx * s;
    const half = 5 * s;
    return (
      `<path fill="${far}" d="M${cx - half},${y}V${y - h * 0.55 * s}h${-1.5 * s}v${-4 * s}h${2.5 * s}` +
      `V${y - h * 0.86 * s}h${-1.5 * s}v${-3 * s}h${2.5 * s}L${cx},${y - h * 1.08 * s}` +
      `L${cx + 3 * s},${y - h * 0.86 * s - 3 * s}h${2.5 * s}v${3 * s}h${-1.5 * s}` +
      `V${y - h * 0.55 * s - 4 * s}h${2.5 * s}v${4 * s}h${-1.5 * s}V${y}z"/>`
    );
  };
  let arcade = '';
  for (let i = -9; i <= 9; i++) {
    arcade += `M${x + i * 15 * s - 4.5 * s},${y}v${-11 * s}a${4.5 * s},${5.5 * s} 0 0 1 ${9 * s},0v${11 * s}z`;
  }
  return (
    minaret(-128, 118) + minaret(-92, 104) + minaret(92, 104) + minaret(128, 118) +
    `<rect fill="${near}" x="${x - 146 * s}" y="${y - 24 * s}" width="${292 * s}" height="${24 * s}"/>` +
    `<path fill="${arches}" fill-opacity="${floodlit ? 0.95 : dark ? 0.75 : 0.55}" d="${arcade}"/>` +
    // The Kaaba: two faces of the kiswa and its gold band
    `<path fill="#0b0a09" d="M${x - 24 * s},${y + 4 * s}v${-52 * s}l${34 * s},${-4 * s}v${58 * s}z"/>` +
    `<path fill="#1c1916" d="M${x + 10 * s},${y + 6 * s}v${-58 * s}l${17 * s},${5 * s}v${49 * s}z"/>` +
    `<path fill="#dfb65c" d="M${x - 24 * s},${y - 35 * s}l${34 * s},${-3.4 * s}v${6 * s}l${-34 * s},${3.2 * s}z"/>` +
    `<path fill="#b48a3c" d="M${x + 10 * s},${y - 38.4 * s}l${17 * s},${4.2 * s}v${5.4 * s}l${-17 * s},${-3.6 * s}z"/>`
  );
}

/** SVG content of the Makkah sky, and the text color that reads on it. */
export function skyScene(o: SceneOptions): { svg: string; ink: string } {
  const { day, minute, width: W, horizon, expanded: e, rtl } = o;
  const small = W < SMALL_WIDTH;
  const closedRise = small ? 88 : 120;
  const openRise = small ? 170 : 390;
  const rise = closedRise + (openRise - closedRise) * e;
  const drop = small ? 40 : 46;

  const x = (m: number) => (rtl ? W * (1 - m / 1440) : (W * m) / 1440);
  const y = (m: number) => {
    const altitude = sunAltitude(day, m);
    return altitude > 0
      ? horizon - (altitude / 78) * rise
      : horizon + drop * (1 - Math.exp(altitude / ((drop * 78) / openRise)));
  };
  const path = (from: number, to: number) => {
    let d = '';
    for (let m = from; m < to; m += 4) d += `${d ? 'L' : 'M'}${x(m).toFixed(1)},${y(m).toFixed(1)}`;
    return `${d || `M${x(from).toFixed(1)},${y(from).toFixed(1)}`}L${x(to).toFixed(1)},${y(to).toFixed(1)}`;
  };

  const altitude = sunAltitude(day, minute);
  const [top, bottom] = skyColors(altitude, minute < day.dhuhr);
  const bright = luminance(top) > 0.2;
  const ink = bright ? DARK_INK : LIGHT_INK;
  const night = Math.max(0, Math.min(1, (-altitude - 4) / 12));
  const isUp = altitude > -0.8;
  const sunX = x(minute);
  const sunY = y(minute);

  const done = path(0, minute);
  const todo = path(minute, 1440);
  const curve = (clip: string, color: string) =>
    `<g clip-path="url(#${clip})" fill="none" stroke="${color}">` +
    `<path d="${todo}" stroke-opacity=".5" stroke-width="2" stroke-dasharray="1 8" stroke-linecap="round"/>` +
    `<path d="${done}" stroke-width="2.5"/></g>`;

  const dots = PRAYER_KEYS.map((key) => {
    const cx = x(day[key]);
    const cy = y(day[key]);
    const below = cy > horizon + 1;
    const isNext = key === o.next;
    const color = below || !bright ? '#f3dda6' : DARK_INK;
    const [dx, dy] = LABEL_OFFSET[key];
    const label =
      small || !e
        ? ''
        : `<text opacity="${e}" x="${cx + (rtl ? -dx : dx)}" y="${cy + dy}" fill="${color}" font-size="15" ` +
          `text-anchor="middle" font-weight="500">${o.names[key]}</text>`;
    return (
      `<circle cx="${cx}" cy="${cy}" r="${isNext ? 7 : 4.5}" fill="${isNext ? GOLD : color}" ` +
      `stroke="${below ? GROUND : ink}" stroke-width="${isNext ? 2.5 : 0}"/>${label}`
    );
  }).join('');

  const haramX = x(day.dhuhr);
  const daylight = Math.abs(x(day.maghrib) - x(day.sunrise));
  const scale = Math.min(1, (daylight * 0.62) / 292) * (small ? 0.7 + 0.3 * e : 0.46 + 0.54 * e);
  const floodlit = altitude < -2;

  const svg =
    `<defs><linearGradient id="ph-sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${css(top)}"/>` +
    `<stop offset=".48" stop-color="${css(top)}"/><stop offset="1" stop-color="${css(bottom)}"/></linearGradient>` +
    `<radialGradient id="ph-sun"><stop stop-color="#fff" stop-opacity=".95"/>` +
    `<stop offset=".25" stop-color="${altitude < 14 ? '#ffd9a0' : '#fff6dc'}" stop-opacity=".55"/>` +
    `<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="ph-glow"><stop stop-color="#e9b85f" stop-opacity=".38"/>` +
    `<stop offset="1" stop-color="#e9b85f" stop-opacity="0"/></radialGradient>` +
    `<clipPath id="ph-up"><rect width="${W}" height="${horizon}"/></clipPath>` +
    `<clipPath id="ph-low"><rect y="${horizon}" width="${W}" height="${o.height}"/></clipPath></defs>` +
    `<rect width="${W}" height="${horizon + 1}" fill="url(#ph-sky)"/>` +
    (night
      ? `<g fill="#fff" opacity="${night * 0.8}">${STARS.map(
          (s) => `<circle cx="${s.x * W}" cy="${s.y * horizon * 0.85}" r="${s.r}"/>`,
        ).join('')}</g>`
      : '') +
    (isUp
      ? `<circle cx="${sunX}" cy="${sunY}" r="${small ? 70 : 90 + 40 * e}" fill="url(#ph-sun)" clip-path="url(#ph-up)"/>`
      : '') +
    curve('ph-up', ink) +
    (floodlit
      ? `<ellipse cx="${haramX}" cy="${horizon}" rx="${scale * 260}" ry="${scale * 150}" fill="url(#ph-glow)" clip-path="url(#ph-up)"/>`
      : '') +
    haram(haramX, horizon, scale, !bright, floodlit) +
    `<rect y="${horizon}" width="${W}" height="${o.height - horizon}" fill="${GROUND}"/>` +
    `<path d="M0,${horizon}H${W}" stroke="${GOLD}" stroke-opacity=".7"/>` +
    curve('ph-low', GOLD) +
    dots +
    (isUp
      ? `<circle cx="${sunX}" cy="${sunY}" r="${small ? 13 : 17}" fill="${altitude < 8 ? '#fff0cf' : '#fffdf5'}" ` +
        `stroke="${altitude < 8 ? '#f0a050' : '#e2b85f'}" stroke-width="2"/>`
      : `<circle cx="${sunX}" cy="${sunY}" r="${small ? 11 : 14}" fill="${GROUND}" stroke="#f3dda6" stroke-width="3"/>`) +
    (o.focused ? `<circle cx="${sunX}" cy="${sunY}" r="26" fill="none" stroke="${GOLD}" stroke-width="3"/>` : '');

  return { svg, ink };
}
