import { AppView, CATEGORY_ICONS } from '../../services/home.service';

export const STAGES = ['prepare', 'makkah', 'mashair', 'madinah', 'home'] as const;
export type Stage = (typeof STAGES)[number];
/** The value of the third answer for "I am not sure" */
export const UNSURE = 'unsure';

const ANYWHERE = ['awrad', 'etloha-sah', 'quran-mobasher', 'taahadoo-al-quran', 'taahod'];

/** Where each app helps, the most useful first. The stages that the admin sets for an app go before it. */
const APPS: Record<Stage, string[]> = {
  prepare: [
    'nusuk', 'tawakkalna', 'hhr-train', 'google-translate', 'hajj-3d', 'hajj-mabror', 'mutamiroon', 'almotawif',
    'hajj-rulings', 'careem', 'uber', 'adahi', 'asefne', ...ANYWHERE,
  ],
  makkah: [
    'almotawif', 'mutamiroon', 'makkah-bus', 'hhr-train', 'unified-mobility-platform', 'nusuk', 'two-holy-mosques-services',
    'google-translate', 'careem', 'uber', 'tawakkalna', 'hajj-rulings', 'hajj-mabror', 'haramain-platform', 'adahi', 'asefne',
    ...ANYWHERE,
  ],
  mashair: [
    'almotawif', 'arafat-sermon', 'hajj-rulings', 'google-translate', 'hajj-mabror', 'nusuk', 'tawakkalna', 'adahi',
    'asefne', ...ANYWHERE,
  ],
  madinah: [
    'nusuk', 'two-holy-mosques-services', 'hhr-train', 'haramain-platform', 'google-translate', 'careem', 'uber',
    'tawakkalna', 'adahi', 'asefne', ...ANYWHERE,
  ],
  home: [
    'awrad', 'haramain-platform', 'quran-mobasher', 'taahadoo-al-quran', 'taahod', 'etloha-sah', 'google-translate',
    'nusuk', 'adahi',
  ],
};
/** They show how the journey goes */
const FIRST_TIME = ['hajj-3d', 'hajj-mabror', 'mutamiroon'];
const EMERGENCY = 'asefne';
const HOLY_PLACES: Stage[] = ['makkah', 'mashair', 'madinah'];
const MOST = 5;
const LEAST = 2;

export interface Answers {
  stage: Stage;
  isFirstTime: boolean;
  need: string;
}

export interface Suggestion {
  item: AppView;
  /** Text key of the reason */
  reason: string;
}

const stagesOf = ({ app }: AppView): string[] =>
  app.stages?.length ? app.stages : STAGES.filter((stage) => APPS[stage].includes(app.slug));

export function suggest(apps: AppView[], { stage, isFirstTime, need }: Answers): Suggestion[] {
  const answers = ({ app }: AppView) => app.categories.includes(need);
  const showsTheWay = ({ app }: AppView) => isFirstTime && FIRST_TIME.includes(app.slug);
  const place = ({ app }: AppView) => APPS[stage].indexOf(app.slug) + 1 || APPS[stage].length + 1;

  const here = apps.filter((item) => stagesOf(item).includes(stage)).sort((a, b) => place(a) - place(b));
  // A new app without a stage can still answer the need
  const matches = [...here, ...apps.filter((item) => !stagesOf(item).length)].filter(answers);
  const guides = here.filter(showsTheWay).slice(0, 2);
  const picks = [...new Set([...matches, ...here.slice(0, 1), ...guides, ...here])].slice(0, MOST);

  const emergency = here.find(({ app }) => app.slug === EMERGENCY);
  if (emergency && HOLY_PLACES.includes(stage) && !picks.includes(emergency)) picks.splice(MOST - 1, 1, emergency);
  for (const item of apps) if (picks.length < LEAST && !picks.includes(item)) picks.push(item);

  // The first answer to the need says so, one guide says it is for the first time, the others say what they do
  const answer = need in CATEGORY_ICONS ? picks.find(answers) : undefined;
  const guide = picks.find((item) => item !== answer && showsTheWay(item));
  return picks.map((item) => ({
    item,
    reason: item === answer ? 'because' : item === guide ? 'firstTime' : purposeOf(item),
  }));
}

function purposeOf({ app }: AppView): string {
  return Object.values(APPS).some((slugs) => slugs.includes(app.slug)) ? `purpose.${app.slug}` : 'fromCategory';
}
