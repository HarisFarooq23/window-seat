import { Modal, Btn, Icon, PxImg } from './ui';
import { characterSheet, PLAYER_LOOK } from '../art/characters';
import { P } from '../art/pixel';
import { chainEnabled } from '../chain/config';

const SEEN_KEY = 'window-seat/seen-how-to-play';
export const hasSeenHowToPlay = () => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; } };
export const markHowToPlaySeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } };

function playerPic() {
  const sheet = characterSheet('player', PLAYER_LOOK);
  const p = new P(24, 44);
  p.ctx.drawImage(sheet, 0, 0, 24, 44, 0, 0, 24, 44);
  return p.canvas;
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const STEPS: { icon: string; title: string; text: string }[] = [
  { icon: 'train', title: 'Arrive at a station', text: 'Your journey starts in Karachi. Each station has someone waiting on the platform.' },
  { icon: 'star', title: 'Walk and talk', text: TOUCH ? 'Tap the platform to walk there. Tap the person, or the Talk button, to talk.' : 'Walk with ← → (or A / D), or click the platform. Press E, or click the person, to talk.' },
  { icon: 'journal', title: 'Solve their challenge', text: 'A word puzzle, a landmark, city clues or a railway puzzle. Hints are there if you get stuck.' },
  { icon: 'postcard', title: 'Collect memories', text: 'Win a postcard and souvenirs. Everything is written into your travel journal.' },
  { icon: 'cabin', title: 'Decorate your cabin', text: `Open Cabin, ${TOUCH ? 'tap' : 'click'} an item to place it, then drag it anywhere you like.` },
  { icon: 'map', title: 'Choose your next train', text: 'Press Depart, pick a gold station on the map, and enjoy the ride.' },
];

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const close = () => { markHowToPlaySeen(); onClose(); };
  return (
    <Modal onClose={close}>
      <div style={{ width: 'min(640px, 86vw)' }}>
        <div className="row" style={{ gap: 14, alignItems: 'center', marginBottom: 6 }}>
          <PxImg canvas={playerPic()} w={48} h={88} />
          <div>
            <h2 style={{ margin: 0 }}>How to Play</h2>
            <div className="muted">Ride the train across Pakistan, meet people at each station, and collect memories of the journey.</div>
          </div>
        </div>
        <div className="howto-grid">
          {STEPS.map((s, i) => (
            <div key={s.title} className="howto-step">
              <div className="howto-num">{i + 1}</div>
              <Icon name={s.icon} size={30} />
              <div>
                <div className="title" style={{ fontSize: 20 }}>{s.title}</div>
                <div style={{ fontSize: 17, lineHeight: 1.1 }}>{s.text}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="panel" style={{ padding: '6px 12px', marginTop: 10, fontSize: 17, lineHeight: 1.2 }}>
          <b>Word puzzle colours:</b>{' '}
          <span className="howto-chip hit">A</span> right letter, right spot ·{' '}
          <span className="howto-chip near">B</span> in the word, wrong spot ·{' '}
          <span className="howto-chip miss">C</span> not in the word
        </div>
        <div className="muted" style={{ fontSize: 16, marginTop: 8, lineHeight: 1.2 }}>
          Stuck on a puzzle? Choose <i>Wave goodbye</i>. The next line still opens, and you can come back for the postcard later.
          Your progress saves automatically. {TOUCH ? 'Tap' : 'Click'} once anywhere to turn on sound.
          {chainEnabled && <> Visit the <b>Bazaar</b> to keep your collectibles as NFTs on Avalanche and trade them.</>}
        </div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <Btn variant="primary" onClick={close}>Let's go!</Btn>
        </div>
      </div>
    </Modal>
  );
}
