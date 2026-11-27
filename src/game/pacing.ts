import type { Campaign } from '../content/types';
import type { GameState, Lang } from './types';
import { L } from './rules';

export const SESSION_MIN = 120;
export const FINALE_AT_MIN = 110;

export type PacingStatus = 'ok' | 'wrap' | 'over' | 'finale';

export function actBudgetEnd(c: Campaign, s: GameState): number {
  // cumulative minutes at which the current act should end
  let end = 0;
  for (const a of c.acts) {
    end += a.budgetMin;
    if (a.n === s.clock.act) break;
  }
  return end + s.clock.actBudgetExtraMin;
}

export function pacing(c: Campaign, s: GameState): { status: PacingStatus; elapsedMin: number; budgetEnd: number; hint: string } {
  const lang: Lang = s.settings.narrationLang;
  const elapsedMin = Math.floor(s.clock.playMs / 60000);
  const budgetEnd = actBudgetEnd(c, s);
  const act = c.acts.find((a) => a.n === s.clock.act)!;
  const next = c.acts.find((a) => a.n === s.clock.act + 1);
  let status: PacingStatus = 'ok';
  if (elapsedMin >= FINALE_AT_MIN && s.clock.act < 4) status = 'finale';
  else if (elapsedMin > budgetEnd) status = 'over';
  else if (budgetEnd - elapsedMin <= 5) status = 'wrap';
  const base = `Elapsed ${elapsedMin} min of ${SESSION_MIN}. Act ${act.n} (“${L(act.title, 'en')}”) budget ends at ${budgetEnd}. Act goal: ${L(act.goal, 'en')}`;
  const hints: Record<PacingStatus, string> = {
    ok: `${base}. On pace; let the players explore.`,
    wrap: `${base}. Wrap up this node soon; point toward: ${next ? L(next.goal, 'en') : 'the ending'}.`,
    over: `${base}. OVER BUDGET. Use the fast-forward hook now, in-world: “${L(act.fastForward, lang)}”. Then move the scene toward ${next ? `act ${next.n} (${next.nodes[0]})` : 'the climax resolution'}.`,
    finale: `${base}. PAST ${FINALE_AT_MIN} MINUTES: begin the finale now. Frame the climax scene immediately.`,
  };
  return { status, elapsedMin, budgetEnd, hint: hints[status] };
}

/** The story may enter the next act once the act's goal is met (an exit flag) or its time is nearly up. */
export function nextActOpen(c: Campaign, s: GameState, extraFlags: string[] = []): boolean {
  const act = c.acts.find((a) => a.n === s.clock.act);
  if (!act || !act.exitFlags.length) return true;
  if (act.exitFlags.some((f) => s.flags[f] || extraFlags.includes(f))) return true;
  return pacing(c, s).status !== 'ok';
}
