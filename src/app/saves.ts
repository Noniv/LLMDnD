// Versioned saves in IndexedDB. The API key is never written into a save.
import { del, get, keys, set } from 'idb-keyval';
import type { SaveFile } from '../host/engine';

const PREFIX = 'save:';
export const SAVE_VERSION = 1;

/** Migrations keyed by the version they upgrade FROM. */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  // 0: (s) => ({ ...s, saveVersion: 1 }),
};

export function migrate(raw: unknown): SaveFile | null {
  if (!raw || typeof raw !== 'object') return null;
  let s = raw as Record<string, unknown>;
  let v = typeof s.saveVersion === 'number' ? s.saveVersion : 0;
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) return null;
    s = m(s);
    v = (s.saveVersion as number) ?? v + 1;
  }
  const f = s as unknown as SaveFile;
  if (!f.state || !f.campaignId || !f.id) return null;
  // tolerate missing newer fields
  f.state.players ??= [];
  f.state.cost ??= 0;
  f.priv ??= {};
  return f;
}

export async function putSave(s: SaveFile) {
  const clean = JSON.parse(JSON.stringify(s)) as SaveFile;
  await set(PREFIX + s.id, clean);
}
export async function listSaves(): Promise<SaveFile[]> {
  try {
    const ks = (await keys()).filter((k) => String(k).startsWith(PREFIX));
    const all = await Promise.all(ks.map((k) => get(k)));
    return all.map(migrate).filter((x): x is SaveFile => !!x && x.state.phase !== 'ended').sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}
export async function getSave(id: string) {
  return migrate(await get(PREFIX + id));
}
export async function deleteSave(id: string) {
  await del(PREFIX + id);
}
export function exportSave(s: SaveFile) {
  const blob = new Blob([JSON.stringify(s)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${s.campaignId}-${new Date(s.savedAt).toISOString().slice(0, 10)}.grimtable.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function importSave(file: File): Promise<SaveFile | null> {
  try {
    const s = migrate(JSON.parse(await file.text()));
    if (s) await putSave(s);
    return s;
  } catch {
    return null;
  }
}
