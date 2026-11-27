// Keeps DM narration short and sane. Small models sometimes start well and then drift into
// word salad, or slip an NPC's first-person speech / an assistant-style refusal into narration.
// Long replies are cut at a sentence boundary only past a generous safety limit.

/** Only a safety net against runaway replies; normal-length turns are never cut. */
export const NARRATION_MAX_WORDS = 150;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Split into sentences, keeping closing quotes with their sentence. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  const re = /[^.!?…]+(?:[.!?…]+["”»’']*|$)/g;
  for (const m of text.matchAll(re)) {
    const s = m[0].trim();
    if (s) out.push(s);
  }
  return out;
}

/** Sentences that do not belong in narration: assistant refusals / meta talk, or first-person speech. */
const JUNK = [
  /\b(nie mogę|nie mogę ci|nie mogę wam)\s+(pomóc|tego zrobić|w tym pomóc)/i,
  /\bjako (model|ai|sztuczna inteligencja|asystent)\b/i,
  /\b(i can(?:no|')t (?:help|do that|assist)|as an ai|language model)\b/i,
  /^(ja|i)\s/i, // narration is second person plural; a sentence opening with "I"/"Ja" is a character talking
];

/** speech=true for NPC lines: first person is expected there, so only length and refusals are checked. */
export function tidyNarration(text: string, maxWords = NARRATION_MAX_WORDS, speech = false): string {
  const paragraphs = text.split(/\n{2,}/);
  const kept: string[] = [];
  let count = 0;
  outer: for (const para of paragraphs) {
    const keptPara: string[] = [];
    for (const s of sentences(para)) {
      if ((speech ? JUNK.slice(0, 3) : JUNK).some((re) => re.test(s))) continue;
      const w = words(s);
      if (count + w > maxWords && count > 0) {
        if (keptPara.length) kept.push(keptPara.join(' '));
        break outer;
      }
      keptPara.push(s);
      count += w;
      if (count >= maxWords) {
        kept.push(keptPara.join(' '));
        break outer;
      }
    }
    if (keptPara.length) kept.push(keptPara.join(' '));
  }
  const out = kept.join('\n\n').trim();
  // one sentence alone over the limit: cut it at the limit rather than show a wall
  if (words(out) > maxWords * 1.4) return out.split(/\s+/).slice(0, maxWords).join(' ') + '…';
  return out || text.trim();
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

/** The same speech should not appear twice: drop quoted text in narration that repeats one of this turn's NPC lines. */
export function dropRepeatedQuotes(narration: string, npcLines: string[]): string {
  const lines = npcLines.map(norm).filter((l) => l.length > 8);
  if (!lines.length) return narration;
  const out = narration.replace(/\s*(?:[,:—–-]\s*)?[„“"'‘»«]([^„“”"'’»«]{6,})[”"'’«»]\s*(?:[—–-]?\s*(?:szepcze|mówi|syczy|krzyczy|dodaje|odpowiada|says|whispers|hisses|shouts|adds)[^.!?]*)?/giu, (m, quoted: string) => {
    const q = norm(quoted);
    // a short quote inside the sentence ("rzuca krótkie „nie teraz” i odchodzi") is part of the grammar; after a colon it stands alone
    if (q.split(' ').length < 4 && !/^\s*[:—–-]/.test(m)) return m;
    return lines.some((l) => l.includes(q) || q.includes(l)) ? ' ' : m;
  });
  return out.replace(/\s+([,.;:!?…])/g, '$1').replace(/[ 	]{2,}/g, ' ').replace(/:\s*\./g, '.').trim();
}

const DASH_OR_QUOTE = /^[\s–—-]*[„“"'‘»«–—-]/u;
const SPEECH_PART = /^[\s„“"'‘»«–—-]*([^„“”"'’»«–—]+)/u;

/**
 * Narration must move on: drop sentences the players already read (earlier beats, the scene text,
 * the setup before a roll) and dialogue an NPC already said, including Polish dash-style speech.
 */
export function dropRepeatedSentences(narration: string, refs: string[], allowEmpty = false): string {
  const pool = refs.map(norm).filter(Boolean).join(' | ');
  if (!pool) return narration;
  const seen = (frag: string, minWords: number) => {
    const n = norm(frag);
    return n.split(' ').length >= minWords && n.length >= 10 && pool.includes(n);
  };
  const out = narration.split(/\n{2,}/).map((para) => {
    const kept: string[] = [];
    let lastDroppedSpeech = false;
    for (const s of sentences(para)) {
      const speech = DASH_OR_QUOTE.test(s);
      const said = speech ? (s.match(SPEECH_PART)?.[1] ?? '') : '';
      if (seen(s, 4) || (speech && seen(said, 3)) || (speech && lastDroppedSpeech && norm(said).split(' ').length < 3)) {
        lastDroppedSpeech = speech;
        continue;
      }
      lastDroppedSpeech = false;
      kept.push(s);
    }
    return kept.join(' ');
  }).filter(Boolean).join('\n\n').trim();
  return out || (allowEmpty ? '' : narration);
}

/** True when every sentence of an NPC line was already said (the NPC is only repeating itself). */
export function isRepeatLine(line: string, said: string[]): boolean {
  const pool = said.map(norm).filter(Boolean).join(' | ');
  const parts = sentences(line).map(norm).filter((p) => p.split(' ').length >= 2);
  return !!pool && parts.length > 0 && parts.every((p) => pool.includes(p));
}
