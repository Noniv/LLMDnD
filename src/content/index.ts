import type { Campaign } from './types';
import { drownedBell } from './campaigns/drowned-bell';
import { ashenApothecary } from './campaigns/ashen-apothecary';
import { hollowKing } from './campaigns/hollow-king';

export const CAMPAIGNS: Campaign[] = [drownedBell, ashenApothecary, hollowKing];
export const campaignById = (id: string) => CAMPAIGNS.find((c) => c.meta.id === id);
