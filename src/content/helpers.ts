import type { L10n, Role } from '../game/types';
import { ROLE_KITS } from './roles';
import type { CHero } from './types';

type HeroSpec = {
  id: string;
  name: string;
  namePl?: string;
  portrait: string;
  pitch: L10n;
  secret: L10n;
  inventory: CHero['inventory'];
  gold: number;
  statTweak?: Partial<CHero['stats']>;
};

/** Build a pre-made hero from its role kit plus campaign flavour. */
export function hero(role: Role, s: HeroSpec): CHero {
  const kit = ROLE_KITS[role];
  return {
    id: s.id,
    name: s.name,
    namePl: s.namePl,
    role,
    portrait: s.portrait,
    pitch: s.pitch,
    secret: s.secret,
    stats: { ...kit.stats, ...s.statTweak },
    hp: kit.hp,
    ac: kit.ac,
    proficient: [...kit.proficient],
    abilities: kit.abilities.map((a) => ({ ...a })),
    inventory: s.inventory,
    gold: s.gold,
  };
}
