import type { Campaign } from './types';
import { drownedBell } from './campaigns/drowned-bell';
import { ashenApothecary } from './campaigns/ashen-apothecary';
import { hollowKing } from './campaigns/hollow-king';

export const CAMPAIGNS: Campaign[] = [drownedBell, ashenApothecary, hollowKing];
import { localizeCampaign } from './localize';
import type { Lang } from '../game/types';

/** Campaign by id, with names in the given narration language (English by default). */
export const campaignById = (id: string, lang: Lang = 'en') => {
  const c = CAMPAIGNS.find((x) => x.meta.id === id);
  return c ? localizeCampaign(c, lang) : undefined;
};
