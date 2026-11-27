import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Starfield } from '../ui/kit';
import { parseJoinHash } from '../net/room';
import { Landing } from '../screens/Landing';
import { CampaignPick } from '../screens/CampaignPick';
import { Lobby } from '../screens/Lobby';
import { Join } from '../screens/Join';
import { Game } from '../screens/Game';
import { Continue } from '../screens/Continue';
import { Kit, KitArt } from '../screens/Kit';
import { About } from '../screens/About';
import { TableScreen } from '../screens/TableScreen';
import { Toasts } from '../ui/Toasts';

export function route() {
  const h = location.hash;
  if (parseJoinHash(h)) return 'join';
  const m = h.match(/^#\/([a-z/-]*)/);
  return m?.[1] || '';
}
export const go = (r: string) => { location.hash = `#/${r}`; };

export function App() {
  const [r, setR] = useState(route());
  const { i18n } = useTranslation();
  useEffect(() => {
    const on = () => setR(route());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { document.documentElement.lang = i18n.language; }, [i18n.language]);

  let screen;
  switch (r) {
    case 'host': screen = <CampaignPick />; break;
    case 'lobby': screen = <Lobby />; break;
    case 'join': screen = <Join />; break;
    case 'game': screen = <Game />; break;
    case 'continue': screen = <Continue />; break;
    case 'kit': screen = <Kit />; break;
    case 'kit/art': screen = <KitArt />; break;
    case 'about': screen = <About />; break;
    case 'table': screen = <TableScreen />; break;
    default: screen = <Landing />;
  }
  return (
    <>
      <Starfield />
      <div className="stage" data-route={r || 'home'}>
        <div className="stage-col" key={r}>
          {screen}
          {r !== 'game' && <Toasts />}
        </div>
      </div>
    </>
  );
}
