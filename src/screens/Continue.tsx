import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteSave, exportSave, importSave, listSaves } from '../app/saves';
import { runtime } from '../app/runtime';
import { campaignById } from '../content';
import type { SaveFile } from '../host/engine';
import { Art } from '../ui/Art';
import { Button, Frame, Medallion } from '../ui/kit';
import { TopBar } from './common';
import { go } from '../app/App';

export function Continue() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'pl' ? 'pl' : 'en';
  const [saves, setSaves] = useState<SaveFile[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => void listSaves().then(setSaves);
  useEffect(load, []);
  const resume = async (s: SaveFile) => {
    // fresh room words; returning players are matched to their hero by playerId
    await runtime.startHost({ campaignId: s.campaignId, settings: s.state.settings, resume: s });
    go('lobby');
  };
  return (
    <main className="screen">
      <TopBar title={t('continue.title')} onBack={() => go('')} />
      <div className="scroll pad">
        {saves?.length === 0 && <p className="mist center">{t('continue.none')}</p>}
        {saves?.map((s) => {
          const c = campaignById(s.campaignId);
          if (!c) return null;
          return (
            <Frame variant="card" key={s.id} className="save-card">
              <div className="save-art"><Art id={c.meta.cover} kind="cover" label={c.meta.title[lang]} /></div>
              <div className="save-body">
                <h3 className="smallcaps">{c.meta.title[lang]}</h3>
                <span className="mist small num">{new Date(s.savedAt).toLocaleString(i18n.language)} · {t('game.actOf', { n: s.act })}</span>
                <div className="save-party">
                  {s.party.map((p) => (
                    <Medallion key={p.heroId} size={34} title={`${p.name} (${p.playerName ?? ''})`}><Art id={p.portrait} kind="portrait" label={p.name} /></Medallion>
                  ))}
                </div>
                {s.recap && <p className="small recap">{s.recap}</p>}
                <div className="row-gap">
                  <Button small variant="primary" onClick={() => resume(s)}>{t('continue.resume')}</Button>
                  <Button small onClick={() => exportSave(s)}>{t('continue.export')}</Button>
                  <Button small danger onClick={async () => { if (confirmDelete()) { await deleteSave(s.id); load(); } }}>{t('continue.delete')}</Button>
                </div>
              </div>
            </Frame>
          );
        })}
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) { const s = await importSave(f); if (s) load(); }
        }} />
        <Button block onClick={() => file.current?.click()}>{t('continue.import')}</Button>
      </div>
    </main>
  );
  function confirmDelete() {
    // a small in-world confirm via a second tap would be nicer; keep native-free: use a timed double-tap
    const k = 'gt.delArm';
    const armed = Number(sessionStorage.getItem(k) ?? 0);
    if (Date.now() - armed < 3000) { sessionStorage.removeItem(k); return true; }
    sessionStorage.setItem(k, String(Date.now()));
    import('../app/store').then(({ useClient }) => useClient.getState().toast(t('continue.tapAgain'), 'warn'));
    return false;
  }
}
