// Optional big-screen spectator view: scene art, current narration in large type, party along the bottom.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { runtime } from '../app/runtime';
import { normaliseCode, CODE_LEN } from '../net/room';
import { campaignById } from '../content';
import { L } from '../game/rules';
import { Art } from '../ui/Art';
import { Button, Frame, Medallion, ThreatEyes, D20 } from '../ui/kit';
import { TopBar } from './common';
import { go } from '../app/App';

export function TableScreen() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state);
  const stream = useClient((s) => s.stream);
  const rolls = useClient((s) => s.recentRolls);
  const [words, setWords] = useState('');
  const [tts, setTts] = useState(false);
  const spoken = useRef<string>('');

  const last = state?.feed.filter((f) => f.kind === 'beat').at(-1);
  useEffect(() => {
    if (!tts || !last || last.kind !== 'beat' || spoken.current === last.id) return;
    spoken.current = last.id;
    const u = new SpeechSynthesisUtterance(last.narration);
    u.lang = state?.settings.narrationLang === 'pl' ? 'pl-PL' : 'en-GB';
    u.rate = 0.95;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }, [last?.id, tts]); // eslint-disable-line

  if (!state) {
    const join = () => {
      const c = normaliseCode(words);
      if (c) void runtime.join(c, true);
    };
    return (
      <main className="screen">
        <TopBar title={t('table.title')} onBack={() => go('')} />
        <Frame className="pad" style={{ margin: 16 }}>
          <p>{t('table.intro')}</p>
          <input className="field code-field num" value={words} maxLength={CODE_LEN} autoCapitalize="characters" autoComplete="off" onChange={(e) => setWords(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && join()} placeholder="ABCD" />
          <div style={{ height: 12 }} />
          <Button variant="primary" block onClick={join}>{t('table.watch')}</Button>
        </Frame>
      </main>
    );
  }
  const c = campaignById(state.campaignId)!;
  const node = c.nodes.find((n) => n.id === state.scene.locationId)!;
  const lang = state.settings.narrationLang;
  const roll = rolls.at(-1);
  const text = stream && !stream.done ? stream.text : last?.kind === 'beat' ? last.narration : '';
  return (
    <main className="table-screen" data-mood={state.scene.mood}>
      <div className="ts-art"><Art id={node.art} kind="plate" label={L(node.name, lang)} /><div className="plate-vignette" /></div>
      <div className="ts-top"><span className="smallcaps">{L(node.name, lang)}</span><ThreatEyes n={state.scene.threat} size={28} /><button className="link" onClick={() => setTts(!tts)}>{tts ? t('table.ttsOff') : t('table.ttsOn')}</button></div>
      <p className="ts-narration">{text}</p>
      {roll && Date.now() - 0 > 0 && (
        <div className="ts-roll" key={roll.id}>
          <D20 size={120} face={roll.kept} tone={roll.outcome === 'crit' || roll.outcome === 'success' ? 'verdigris' : roll.outcome === 'cost' ? 'gold' : 'ember'} />
          <span className="num">{roll.total} vs {roll.dc}</span>
        </div>
      )}
      <div className="ts-party">
        {state.heroes.filter((h) => h.playerId).map((h) => (
          <div key={h.id} className="ts-hero">
            <Medallion size={84} ring={h.hp.cur / h.hp.max} ringColor={h.hp.cur / h.hp.max <= 0.25 ? 'var(--ember)' : 'var(--verdigris)'} dim={h.dead}><Art id={h.portrait} kind="portrait" label={h.name} /></Medallion>
            <span className="smallcaps">{h.name}</span>
            <span className="num mist">{h.hp.cur}/{h.hp.max}</span>
          </div>
        ))}
      </div>
    </main>
  );
}
