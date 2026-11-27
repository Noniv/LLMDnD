import { parse as parsePartial, STR, OBJ, ARR } from 'partial-json';
import { DM_TURN_JSON_SCHEMA, parseDmTurn, type DmTurn } from './schema';

export const DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1017';
export const DEFAULT_PROVIDER = 'wafer/us';
/** Calm, predictable narration by default; the host can raise it in Table settings. */
export const DEFAULT_TEMPERATURE = 0.7;
const URL = 'https://openrouter.ai/api/v1/chat/completions';

/** Model+provider pairs that reject "reasoning off" (e.g. GLM 5.3 Flash on Wafer): use low reasoning for them. */
const reasoningRequired = new Set<string>();
const routeKey = (model?: string, provider?: string) => `${model ?? DEFAULT_MODEL}@${provider ?? DEFAULT_PROVIDER}`;
export const isReasoningRequiredError = (text: string) => /reasoning/i.test(text) && /(mandatory|cannot be disabled|required|must be enabled)/i.test(text);

export type Usage = { prompt_tokens: number; completion_tokens: number; cost?: number; prompt_tokens_details?: { cached_tokens?: number } };

export type CallOpts = {
  apiKey: string;
  model?: string;
  provider?: string;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  reasoning?: 'off' | 'low';
  onStory?: (parts: StreamPart[]) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  schema?: boolean;
};

export type CallResult = {
  ok: boolean;
  turn?: DmTurn;
  raw: string;
  error?: string;
  usage?: Usage;
  ttftMs?: number; // time to first narration char
  totalMs: number;
};

export type StreamPart = { speaker: string; text: string };

/** Pull the growing story parts (or a legacy `narration` string) out of a partial JSON buffer. */
export function extractStory(buf: string): StreamPart[] {
  const i = buf.indexOf('{');
  if (i < 0) return [];
  try {
    const v = parsePartial(buf.slice(i), STR | OBJ | ARR) as { story?: unknown; narration?: unknown };
    if (Array.isArray(v?.story))
      return v.story
        .filter((p): p is { speaker?: unknown; text: string } => !!p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string')
        .map((p) => ({ speaker: typeof p.speaker === 'string' ? p.speaker : 'DM', text: p.text }));
    return typeof v?.narration === 'string' ? [{ speaker: 'DM', text: v.narration }] : [];
  } catch {
    return [];
  }
}

/** OpenRouter error bodies are JSON; show just the message. */
export function readableError(txt: string): string {
  try {
    const j = JSON.parse(txt);
    return String(j?.error?.message ?? txt).slice(0, 300);
  } catch {
    return txt.slice(0, 300);
  }
}

function stripFences(s: string) {
  const t = s.trim();
  if (t.startsWith('```')) return t.replace(/^```(?:json)?/, '').replace(/```$/, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  return a >= 0 && b > a ? t.slice(a, b + 1) : t;
}

export async function callDm(o: CallOpts): Promise<CallResult> {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 25000);
  o.signal?.addEventListener('abort', () => ctrl.abort());
  const body: Record<string, unknown> = {
    model: o.model ?? DEFAULT_MODEL,
    provider: { order: [o.provider ?? DEFAULT_PROVIDER], allow_fallbacks: true, require_parameters: true },
    stream: true,
    temperature: o.temperature ?? DEFAULT_TEMPERATURE,
    max_tokens: o.maxTokens ?? 1400,
    messages: [
      { role: 'system', content: o.system },
      { role: 'user', content: o.user },
    ],
    usage: { include: true },
  };
  const wantLow = o.reasoning === 'low' || reasoningRequired.has(routeKey(o.model, o.provider));
  if (wantLow) body.reasoning = { effort: 'low', exclude: true };
  else body.reasoning = { enabled: false, exclude: true };
  if (o.schema !== false) body.response_format = { type: 'json_schema', json_schema: { name: 'dm_turn', strict: true, schema: DM_TURN_JSON_SCHEMA } };
  else body.response_format = { type: 'json_object' };

  let raw = '';
  let usage: Usage | undefined;
  let ttft: number | undefined;
  let lastNarr = '';
  try {
    const res = await fetch(URL, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${o.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://grimtable.app',
        'X-Title': 'Grimtable',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      const txt = await res.text().catch(() => '');
      clearTimeout(timer);
      // some endpoints refuse to switch reasoning off: remember that and try once more with low reasoning
      if (res.status === 400 && !wantLow && isReasoningRequiredError(txt)) {
        reasoningRequired.add(routeKey(o.model, o.provider));
        return callDm({ ...o, reasoning: 'low' });
      }
      return { ok: false, raw: txt, error: `HTTP ${res.status}: ${readableError(txt)}`, totalMs: performance.now() - t0 };
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let pending = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, nl).trim();
        pending = pending.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          if (j.error) return { ok: false, raw, error: `stream error: ${JSON.stringify(j.error).slice(0, 300)}`, totalMs: performance.now() - t0 };
          const delta = j.choices?.[0]?.delta?.content;
          if (delta) {
            raw += delta;
            if (o.onStory) {
              const parts = extractStory(raw);
              const key = parts.map((p) => p.speaker + p.text).join('|');
              if (parts.length && key !== lastNarr) {
                if (ttft === undefined) ttft = performance.now() - t0;
                lastNarr = key;
                o.onStory(parts);
              }
            } else if (ttft === undefined && /"(story|narration)"/.test(raw)) ttft = performance.now() - t0;
          }
          if (j.usage) usage = j.usage;
        } catch {
          /* keep-alive comments etc. */
        }
      }
    }
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, raw, error: ctrl.signal.aborted ? 'timeout' : String(e), totalMs: performance.now() - t0, usage };
  }
  clearTimeout(timer);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(raw));
  } catch (e) {
    return { ok: false, raw, error: `invalid JSON: ${String(e).slice(0, 120)}`, usage, ttftMs: ttft, totalMs: performance.now() - t0 };
  }
  const r = parseDmTurn(parsed);
  if (!r.ok) return { ok: false, raw, error: `schema: ${r.error}`, usage, ttftMs: ttft, totalMs: performance.now() - t0 };
  return { ok: true, turn: r.turn, raw, usage, ttftMs: ttft, totalMs: performance.now() - t0 };
}

/** Retry policy from the brief: one retry with the error appended, then caller falls back. */
export async function callDmWithRetry(o: CallOpts): Promise<CallResult & { attempts: number; cost: number }> {
  const first = await callDm(o);
  let cost = first.usage?.cost ?? 0;
  if (first.ok) return { ...first, attempts: 1, cost };
  const fix = first.error?.startsWith('schema') || first.error?.startsWith('invalid JSON') ? `\n\n[FIX] Your previous reply was rejected: ${first.error}. Reply again with valid JSON only.` : '';
  const second = await callDm({ ...o, user: o.user + fix, provider: o.provider });
  cost += second.usage?.cost ?? 0;
  return { ...second, attempts: 2, cost };
}

export async function checkKey(apiKey: string): Promise<{ ok: boolean; remaining?: number | null; label?: string; error?: string }> {
  try {
    const r = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const j = await r.json();
    return { ok: true, remaining: j.data?.limit_remaining ?? null, label: j.data?.label };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

/** Plain text call (recap, act summary, epilogue fates). */
export async function callText(o: { apiKey: string; model?: string; provider?: string; system: string; user: string; maxTokens?: number; json?: boolean }): Promise<{ text: string; cost: number }> {
  const send = (reasoning: Record<string, unknown>) =>
    fetch(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${o.apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://grimtable.app', 'X-Title': 'Grimtable' },
      body: JSON.stringify({
        model: o.model ?? DEFAULT_MODEL,
        provider: { order: [o.provider ?? DEFAULT_PROVIDER], allow_fallbacks: true },
        temperature: 0.7,
        max_tokens: o.maxTokens ?? 500,
        reasoning,
        messages: [
          { role: 'system', content: o.system },
          { role: 'user', content: o.user },
        ],
        ...(o.json ? { response_format: { type: 'json_object' } } : {}),
        usage: { include: true },
      }),
    });
  const key = routeKey(o.model, o.provider);
  let res = await send(reasoningRequired.has(key) ? { effort: 'low', exclude: true } : { enabled: false, exclude: true });
  if (res.status === 400 && !reasoningRequired.has(key)) {
    const txt = await res.text().catch(() => '');
    if (!isReasoningRequiredError(txt)) throw new Error(`HTTP 400: ${readableError(txt)}`);
    reasoningRequired.add(key);
    res = await send({ effort: 'low', exclude: true });
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${readableError(await res.text().catch(() => ''))}`);
  const j = await res.json();
  return { text: j.choices?.[0]?.message?.content ?? '', cost: j.usage?.cost ?? 0 };
}
