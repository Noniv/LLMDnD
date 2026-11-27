import { useTranslation } from 'react-i18next';
import { DEFAULT_TEMPERATURE } from '../dm/openrouter';

/** Narration temperature: lower is calmer and more predictable, higher is looser and more surprising. */
export function TemperatureSlider({ value, onChange }: { value?: number; onChange: (v: number) => void }) {
  const { t } = useTranslation();
  const v = value ?? DEFAULT_TEMPERATURE;
  return (
    <div className="temp">
      <label className="lbl" htmlFor="temp">{t('settings.temperature')} <span className="num gold">{v.toFixed(1)}</span></label>
      <input id="temp" type="range" min={0.2} max={1.2} step={0.1} value={v} onChange={(e) => onChange(Number(e.target.value))} />
      <div className="temp-ends small mist"><span>{t('settings.tempLow')}</span><span>{t('settings.tempHigh')}</span></div>
      <p className="hint">{t('settings.temperatureHint')}</p>
    </div>
  );
}
