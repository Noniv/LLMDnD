import { useTranslation } from 'react-i18next';
import { Divider, Frame, Sigil } from '../ui/kit';
import { TopBar } from './common';
import { go } from '../app/App';

export function About() {
  const { t } = useTranslation();
  return (
    <main className="screen">
      <TopBar title={t('about.title')} onBack={() => go('')} />
      <div className="scroll pad about">
        <div className="center-col"><Sigil seed="grimtable" size={120} /></div>
        <Frame className="pad">
          <p>{t('about.body')}</p>
          <Divider variant="eye" />
          <p className="small">{t('about.privacy')}</p>
          <Divider />
          <p className="small mist">This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.</p>
          <p className="small mist">{t('about.notAffiliated')}</p>
        </Frame>
        <p className="center"><button className="link" onClick={() => go('kit')}>{t('about.kit')}</button></p>
      </div>
    </main>
  );
}
