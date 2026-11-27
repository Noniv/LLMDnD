import type { Role, Skill, Stat } from '../game/types';
import type { CAbility, CItem } from './types';

const t = (en: string, pl: string) => ({ en, pl });

// Base kits per role. Heroes start at level 3; campaigns give names, portraits, pitches, secrets and gear.
export const ROLE_KITS: Record<Role, { stats: Record<Stat, number>; hp: number; ac: number; proficient: Skill[]; abilities: CAbility[]; glyph: string }> = {
  Brute: {
    stats: { str: 3, dex: 1, con: 3, int: -1, wis: 0, cha: 0 },
    hp: 31, ac: 14,
    proficient: ['athletics', 'intimidation', 'survival', 'str', 'con'],
    glyph: 'sh-role-brute',
    abilities: [
      { id: 'rage', name: t('Red Rage', 'Czerwony szał'), text: t('Advantage on your next attack; it hits harder.', 'Atut przy następnym ataku; cios jest cięższy.'), max: 1, refresh: 'scene', mech: { kind: 'advantage' } },
      { id: 'cleave', name: t('Cleave', 'Rozpłatanie'), text: t('A sweeping blow: 1d10 + STR damage to one foe, no roll.', 'Zamaszysty cios: 1k10 + SIŁ obrażeń jednemu wrogowi, bez rzutu.'), max: 1, refresh: 'scene', mech: { kind: 'damage', dice: '1d10', stat: 'str' } },
    ],
  },
  Sneak: {
    stats: { str: 0, dex: 4, con: 1, int: 2, wis: 1, cha: 0 },
    hp: 22, ac: 15,
    proficient: ['stealth', 'sleight', 'acrobatics', 'perception', 'investigation', 'dex'],
    glyph: 'sh-role-sneak',
    abilities: [
      { id: 'backstab', name: t('Knife in the Dark', 'Nóż w ciemności'), text: t('2d6 + DEX damage to a foe distracted by an ally, no roll.', '2k6 + ZRE obrażeń wrogowi zajętemu kimś innym, bez rzutu.'), max: 2, refresh: 'scene', mech: { kind: 'damage', dice: '2d6', stat: 'dex' } },
      { id: 'vanish', name: t('Vanish', 'Zniknięcie'), text: t('Slip out of sight. Advantage on your next roll.', 'Znikasz z oczu. Atut przy następnym rzucie.'), max: 1, refresh: 'scene', mech: { kind: 'advantage' } },
    ],
  },
  Mystic: {
    stats: { str: -1, dex: 1, con: 1, int: 4, wis: 2, cha: 1 },
    hp: 18, ac: 12,
    proficient: ['arcana', 'religion', 'insight', 'history', 'int', 'wis'],
    glyph: 'sh-role-mystic',
    abilities: [
      { id: 'hex', name: t('Witchfire', 'Wiedźmi ogień'), text: t('A bolt of cold fire: 2d8 + INT damage, no roll.', 'Pocisk zimnego ognia: 2k8 + INT obrażeń, bez rzutu.'), max: 2, refresh: 'scene', mech: { kind: 'damage', dice: '2d8', stat: 'int' } },
      { id: 'sight', name: t('Second Sight', 'Drugie widzenie'), text: t('Ask the DM one true thing about this place. Answered privately.', 'Zapytaj MG o jedną prawdę o tym miejscu. Odpowiedź tylko dla ciebie.'), max: 1, refresh: 'scene', mech: { kind: 'narrative' } },
      { id: 'ward', name: t('Salt Ward', 'Krąg soli'), text: t('Draw a ward. Advantage on your next roll against the uncanny.', 'Kreślisz krąg. Atut przy następnym rzucie przeciw nadprzyrodzonemu.'), max: 1, refresh: 'scene', mech: { kind: 'advantage' } },
    ],
  },
  Face: {
    stats: { str: 0, dex: 2, con: 0, int: 1, wis: 1, cha: 4 },
    hp: 21, ac: 13,
    proficient: ['persuasion', 'deception', 'performance', 'insight', 'cha'],
    glyph: 'sh-role-face',
    abilities: [
      { id: 'tongue', name: t('Silver Tongue', 'Srebrny język'), text: t('Advantage on your next social roll.', 'Atut przy następnym rzucie towarzyskim.'), max: 2, refresh: 'scene', mech: { kind: 'advantage' } },
      { id: 'rally', name: t('Rallying Song', 'Pieśń otuchy'), text: t('Heal an ally 2d6 + CHA.', 'Leczysz sojusznika o 2k6 + CHA.'), max: 1, refresh: 'scene', mech: { kind: 'heal', dice: '2d6' } },
    ],
  },
  Warden: {
    stats: { str: 3, dex: 0, con: 3, int: 0, wis: 1, cha: 0 },
    hp: 33, ac: 17,
    proficient: ['athletics', 'perception', 'medicine', 'str', 'con'],
    glyph: 'sh-role-warden',
    abilities: [
      { id: 'wind', name: t('Second Wind', 'Drugi oddech'), text: t('Heal yourself 1d10 + 3.', 'Leczysz siebie o 1k10 + 3.'), max: 1, refresh: 'scene', mech: { kind: 'heal', dice: '1d10+3' } },
      { id: 'wall', name: t('Shield Wall', 'Ściana tarcz'), text: t('Stand before an ally; enemies must face you first. Advantage on your next roll.', 'Stajesz przed sojusznikiem; wrogowie muszą najpierw przejść przez ciebie. Atut przy następnym rzucie.'), max: 1, refresh: 'scene', mech: { kind: 'advantage' } },
    ],
  },
  Alchemist: {
    stats: { str: -1, dex: 2, con: 1, int: 4, wis: 1, cha: 0 },
    hp: 20, ac: 13,
    proficient: ['medicine', 'nature', 'arcana', 'investigation', 'int'],
    glyph: 'sh-role-alchemist',
    abilities: [
      { id: 'bomb', name: t('Firebomb', 'Bomba ogniowa'), text: t('Hurl a flask: 2d6 + INT damage, no roll.', 'Rzucasz flaszką: 2k6 + INT obrażeń, bez rzutu.'), max: 2, refresh: 'scene', mech: { kind: 'damage', dice: '2d6', stat: 'int' } },
      { id: 'tonic', name: t('Bitter Tonic', 'Gorzki tonik'), text: t('Heal an ally 2d4 + INT.', 'Leczysz sojusznika o 2k4 + INT.'), max: 2, refresh: 'scene', mech: { kind: 'heal', dice: '2d4' } },
    ],
  },
  Hunter: {
    stats: { str: 1, dex: 4, con: 1, int: 0, wis: 2, cha: -1 },
    hp: 25, ac: 14,
    proficient: ['survival', 'perception', 'stealth', 'nature', 'animals', 'dex'],
    glyph: 'sh-role-hunter',
    abilities: [
      { id: 'mark', name: t("Hunter's Mark", 'Znak łowcy'), text: t('Mark your prey. Advantage on your next attack.', 'Naznaczasz ofiarę. Atut przy następnym ataku.'), max: 1, refresh: 'scene', mech: { kind: 'advantage' } },
      { id: 'volley', name: t('Volley', 'Salwa'), text: t('Loose three arrows at once: 2d8 + DEX damage, no roll.', 'Trzy strzały naraz: 2k8 + ZRE obrażeń, bez rzutu.'), max: 1, refresh: 'scene', mech: { kind: 'damage', dice: '2d8', stat: 'dex' } },
    ],
  },
  Zealot: {
    stats: { str: 2, dex: 0, con: 2, int: 0, wis: 3, cha: 2 },
    hp: 27, ac: 16,
    proficient: ['religion', 'medicine', 'intimidation', 'insight', 'wis'],
    glyph: 'sh-role-zealot',
    abilities: [
      { id: 'hands', name: t('Laying of Hands', 'Nałożenie rąk'), text: t('Heal an ally 2d6 + WIS, or lift a downed ally to their feet.', 'Leczysz sojusznika o 2k6 + MDR albo podnosisz powalonego.'), max: 2, refresh: 'scene', mech: { kind: 'heal', dice: '2d6' } },
      { id: 'smite', name: t('Smite', 'Gniew niebios'), text: t('Holy fire through your weapon: 2d8 + WIS damage, no roll.', 'Święty ogień przez twoją broń: 2k8 + MDR obrażeń, bez rzutu.'), max: 1, refresh: 'scene', mech: { kind: 'damage', dice: '2d8', stat: 'wis' } },
      { id: 'turn', name: t('Turn the Dead', 'Odegnanie zmarłych'), text: t('Raise your sign. Lesser dead must flee or cower.', 'Unosisz znak. Pomniejsi umarli uciekają lub kulą się.'), max: 1, refresh: 'session', mech: { kind: 'narrative' } },
    ],
  },
};

export const SHARED_ITEMS: CItem[] = [
  { id: 'draught', name: t('Healing Draught', 'Mikstura lecznicza'), text: t('Bitter red tonic. Heals 2d4+2.', 'Gorzki czerwony napar. Leczy 2k4+2.'), tags: ['consumable'], effect: { kind: 'heal', dice: '2d4+2' }, art: 'sh-item-potion' },
  { id: 'smoke', name: t('Smoke Flask', 'Flaszka dymna'), text: t('Shatter for a cloud of grey smoke. Advantage on stealth or escape.', 'Rozbij, by wywołać chmurę dymu. Atut do skradania lub ucieczki.'), tags: ['consumable'], effect: { kind: 'advantage', skill: 'stealth' }, art: 'sh-item-smoke' },
  { id: 'holywater', name: t('Holy Water', 'Woda święcona'), text: t('Burns the dead: 2d6 damage to undead.', 'Parzy umarłych: 2k6 obrażeń nieumarłym.'), tags: ['consumable'], effect: { kind: 'damage', dice: '2d6' }, art: 'sh-item-holywater' },
  { id: 'rope', name: t('Rope, 50 ft', 'Lina, 15 m'), text: t('Good hemp rope.', 'Dobra konopna lina.'), tags: ['tool'], art: 'sh-item-rope' },
  { id: 'lantern', name: t('Hooded Lantern', 'Latarnia z osłoną'), text: t('Steady light.', 'Stałe światło.'), tags: ['tool', 'light'], effect: { kind: 'light' }, art: 'sh-item-lantern' },
  { id: 'lockpicks', name: t('Lockpicks', 'Wytrychy'), text: t('Advantage on picking locks.', 'Atut przy otwieraniu zamków.'), tags: ['tool'], effect: { kind: 'advantage', skill: 'sleight' }, art: 'sh-item-lockpicks' },
  { id: 'herbs', name: t('Bandages & Herbs', 'Bandaże i zioła'), text: t('Stabilise a downed ally.', 'Stabilizuje powalonego sojusznika.'), tags: ['consumable'], effect: { kind: 'heal', dice: '1' }, art: 'sh-item-herbs' },
  { id: 'axe', name: t('Great Axe', 'Wielki topór'), text: t('1d10 + STR.', '1k10 + SIŁ.'), tags: ['weapon'], weapon: { dice: '1d10', stat: 'str' }, art: 'sh-item-axe' },
  { id: 'sword', name: t('Longsword', 'Długi miecz'), text: t('1d8 + STR.', '1k8 + SIŁ.'), tags: ['weapon'], weapon: { dice: '1d8', stat: 'str' }, art: 'sh-item-sword' },
  { id: 'dagger', name: t('Dagger', 'Sztylet'), text: t('1d6 + DEX.', '1k6 + ZRE.'), tags: ['weapon'], weapon: { dice: '1d6', stat: 'dex' }, art: 'sh-item-dagger' },
  { id: 'rapier', name: t('Rapier', 'Rapier'), text: t('1d8 + DEX.', '1k8 + ZRE.'), tags: ['weapon'], weapon: { dice: '1d8', stat: 'dex' }, art: 'sh-item-sword' },
  { id: 'bow', name: t('Bow', 'Łuk'), text: t('1d8 + DEX, at range.', '1k8 + ZRE, z dystansu.'), tags: ['weapon'], weapon: { dice: '1d8', stat: 'dex' }, art: 'sh-item-bow' },
  { id: 'staff', name: t('Staff', 'Kostur'), text: t('1d6 + STR.', '1k6 + SIŁ.'), tags: ['weapon'], weapon: { dice: '1d6', stat: 'str' }, art: 'sh-item-staff' },
  { id: 'mace', name: t('Mace', 'Buzdygan'), text: t('1d8 + STR.', '1k8 + SIŁ.'), tags: ['weapon'], weapon: { dice: '1d8', stat: 'str' }, art: 'sh-item-mace' },
  { id: 'shield', name: t('Shield', 'Tarcza'), text: t('Already counted in your AC.', 'Wliczona w KP.'), tags: ['armour'], art: 'sh-item-shield' },
  { id: 'scroll', name: t('Old Scroll', 'Stary zwój'), text: t('Faded writing.', 'Wyblakłe pismo.'), tags: ['quest'], art: 'sh-item-scroll' },
  { id: 'book', name: t('Prayer Book', 'Modlitewnik'), text: t('Worn pages.', 'Zniszczone stronice.'), tags: ['tool'], art: 'sh-item-book' },
];
