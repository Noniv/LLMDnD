import type { Lang } from '../game/types';
import type { Campaign } from './types';

const cache = new Map<string, Campaign>();

/**
 * Campaign with names in the narration language. Titles and epithets are translated
 * ("Widow Marsh" → "Wdowa Marsh"); bare personal names stay as they are.
 */
export function localizeCampaign(c: Campaign, lang: Lang): Campaign {
  if (lang === 'en') return c;
  const key = `${c.meta.id}:${lang}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out: Campaign = {
    ...c,
    npcs: c.npcs.map((n) => ({ ...n, name: n.namePl ?? n.name })),
    heroes: c.heroes.map((h) => ({ ...h, name: h.namePl ?? h.name })),
  };
  cache.set(key, out);
  return out;
}
