import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CAMPAIGNS } from '../content';
import { Art } from '../ui/Art';
import { Frame } from '../ui/kit';
import { TopBar } from './common';
import { go } from '../app/App';
import { runtime } from '../app/runtime';
import { DEFAULT_MODEL, DEFAULT_PROVIDER } from '../dm/openrouter';
import type { Lang } from '../game/types';
import { sfx } from '../app/sfx';

export function CampaignPick() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'pl' ? 'pl' : 'en') as Lang;
  const [busy, setBusy] = useState(false);
  const pick = async (id: string) => {
    if (busy) return;
    setBusy(true);
    sfx.bell();
    await runtime.startHost({ campaignId: id, settings: { narrationLang: lang, tone: 'humour', gore: 'medium', veils: [], model: DEFAULT_MODEL, provider: DEFAULT_PROVIDER } });
    go('lobby');
  };
  return (
    <main className="screen">
      <TopBar title={t('pick.title')} onBack={() => go('')} />
      <div className="scroll pick-list">
        {CAMPAIGNS.map((c) => (
          <button key={c.meta.id} className="pick-card" onClick={() => pick(c.meta.id)} disabled={busy} style={{ ['--tint' as string]: c.meta.accent }}>
            <Frame variant="card" className="pick-frame">
              <div className="pick-art"><Art id={c.meta.cover} kind="cover" label={c.meta.title[lang]} /></div>
              <div className="pick-body">
                <h2 className="smallcaps">{c.meta.title[lang]}</h2>
                <p>{c.meta.pitch[lang]}</p>
                <div className="pick-tags">
                  {c.meta.tags.map((tg) => <span key={tg.en} className="tag">{tg[lang]}</span>)}
                  <span className="tag num">~2 h · {c.meta.players[0]}–{c.meta.players[1]}</span>
                </div>
              </div>
            </Frame>
          </button>
        ))}
      </div>
    </main>
  );
}
