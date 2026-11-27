// Removes internal ids (clue ids, node ids, hero/npc/enemy ids, flag names) that the model
// sometimes copies from the prompt into player-facing text, e.g. "wodorosty (clue-db-c-weed)".
import type { Campaign } from '../content/types';
import { ROLES, type GameState } from '../game/types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function makeScrubber(c: Campaign, s: Pick<GameState, 'heroes' | 'enemies' | 'flags'>) {
  const known = new Set<string>([
    ...c.nodes.map((n) => n.id),
    ...c.nodes.flatMap((n) => n.clues.map((cl) => cl.id)),
    ...c.npcs.map((n) => n.id),
    ...c.enemies.map((e) => e.id),
    ...c.items.map((i) => i.id),
    ...s.heroes.map((h) => h.id),
    ...s.enemies.map((e) => e.id),
    ...Object.keys(s.flags),
    ...ROLES,
  ]);
  const ids = [...known].filter((x) => x.length > 1).sort((a, b) => b.length - a.length).map(esc).join('|');
  // "(clue-db-c-weed)", "[brann]", "(id: graveyard)", "{odo}"
  const wrapped = new RegExp(`\\s*[(\\[{]\\s*(?:(?:clue|id|npc|node|item|flag|enemy|hero|target)\\s*[:=-]?\\s*)?(?:${ids})\\s*[)\\]}]`, 'gi');
  // bare clue ids like db-c-weed / clue-db-c-weed, and id-prefixed tokens like "clue:db-c-weed"
  const bareClue = /\b(?:clue[-_:\s]*)?[a-z]{2}-c-[a-z0-9-]+\b/gi;
  // camelCase flag-ish tokens or snake/kebab tokens in parentheses, e.g. "(heardTheCall)", "(ending:silenced)"
  const wrappedCode = /\s*\((?:[a-z]+[A-Z][A-Za-z]+|[a-z]+(?:[-_:][a-z0-9]+)+)\)/g;
  return (text: string): string =>
    text
      .replace(wrapped, '')
      .replace(bareClue, '')
      .replace(wrappedCode, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?…])/g, '$1')
      .replace(/\(\s*\)/g, '')
      .trim();
}
