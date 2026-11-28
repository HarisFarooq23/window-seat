import { useCallback, useEffect, useRef, useState } from 'react';
import { createGame, gameApi } from './game/game';
import { bus } from './game/bus';
import { CITY, TOTAL, DEMO } from './data/cities';
import { useGame, actions, store, formatGameTime, postcardCount, cleared, Reward } from './state/store';
import { audio } from './audio/audio';
import { Btn, Icon } from './components/ui';
import { PuzzleView, PuzzleResult } from './components/Puzzles';
import { RailwayMap } from './components/RailwayMap';
import { Journal } from './components/Journal';
import { PostcardCollection } from './components/Postcards';
import { Inventory, CabinUI, Settings, Dialogue, RewardView } from './components/Panels';
import { Modal } from './components/ui';
import { Bazaar } from './components/Bazaar';
import { HowToPlay, hasSeenHowToPlay } from './components/HowToPlay';
import type { Artifact } from './chain/service';

type Screen = 'menu' | 'station' | 'travel' | 'cabin';
type Panel = null | 'map' | 'journal' | 'postcards' | 'inventory' | 'settings' | 'bazaar' | 'help';
const TOD_LABEL = { sunrise: 'Sunrise', morning: 'Morning', afternoon: 'Afternoon', sunset: 'Sunset', night: 'Night' };

/**
 * Layout for the current viewport.
 * - Landscape: the HUD is authored at a base size and scaled with the 16:9 stage. Small screens
 *   (phones held sideways) use a smaller base so text and buttons stay readable after scaling.
 * - Portrait phones: the stage is a thin strip, so the HUD is not scaled; it uses the free space
 *   above and below the stage at native size (see `.app.portrait` in styles.css).
 */
type Layout = { portrait: boolean; baseW: number; scale: number };
function computeLayout(stage: DOMRect): Layout {
  const portrait = window.innerHeight > window.innerWidth * 1.05 && window.innerWidth < 900;
  if (portrait) return { portrait, baseW: 960, scale: 1 };
  const baseW = stage.width < 760 ? 720 : 960;
  return { portrait, baseW, scale: Math.min(stage.width / baseW, stage.height / (baseW * 9 / 16)) };
}
const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>({ portrait: false, baseW: 960, scale: 1 });
  const [screen, setScreen] = useState<Screen>('menu');
  const [panel, setPanel] = useState<Panel>(null);
  const [talk, setTalk] = useState<null | 'hello' | 'solved' | 'about'>(null);
  const [puzzle, setPuzzle] = useState(false);
  const [reward, setReward] = useState<Reward | null>(null);
  const [ready, setReady] = useState(false);
  const [near, setNear] = useState(false);
  const [caption, setCaption] = useState<{ text: string; sub?: string; id: number } | null>(null);
  const [progress, setProgress] = useState<{ t: number; from: string; to: string } | null>(null);
  const [fast, setFast] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [bazaarInit, setBazaarInit] = useState<{ tab: 'mint' | 'mine' | 'market' | 'listings'; preselect: Artifact[] }>({ tab: 'market', preselect: [] });
  const openBazaar = (tab: 'mint' | 'mine' | 'market' | 'listings' = 'market', preselect: Artifact[] = []) => { setBazaarInit({ tab, preselect }); setPanel('bazaar'); };
  const save = useGame((s) => s.save);
  const hasSave = useGame((s) => s.hasSave);
  const settings = useGame((s) => s.settings);
  const pathRef = useRef<string[]>([]);
  const city = CITY[save.currentCity];

  useEffect(() => {
    createGame(hostRef.current!);
    const relayout = () => {
      const next = computeLayout(stageRef.current!.getBoundingClientRect());
      setLayout((l) => (l.portrait === next.portrait && l.baseW === next.baseW && Math.abs(l.scale - next.scale) < 0.001 ? l : next));
    };
    const ro = new ResizeObserver(relayout);
    ro.observe(stageRef.current!);
    window.addEventListener('resize', relayout);
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    const offs = [
      bus.on('station:ready', () => setReady(true)),
      bus.on('station:near', ({ near }) => setNear(near)),
      bus.on('station:talk', ({ cityId }) => { setTalk(store.get().save.solved[cityId] ? 'solved' : 'hello'); gameApi.lockStation(true); }),
      bus.on('travel:caption', (c) => setCaption({ ...c, id: Math.random() })),
      bus.on('travel:progress', (p) => setProgress(p)),
      bus.on('travel:arrived', ({ cityId }) => {
        actions.arrive(cityId, pathRef.current);
        setScreen('station'); setReady(false); setFast(false); setProgress(null);
        gameApi.station(cityId, true);
      }),
    ];
    return () => { ro.disconnect(); window.removeEventListener('resize', relayout); offs.forEach((o) => o()); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  useEffect(() => { if (!caption) return; const t = setTimeout(() => setCaption(null), 4200); return () => clearTimeout(t); }, [caption]);
  // Phaser keyboard must not steal keys while UI windows are open
  useEffect(() => { gameApi.lockStation(!!(panel || puzzle || reward || talk)); }, [panel, puzzle, reward, talk, ready]);
  useEffect(() => { if (screen === 'menu') gameApi.menu(); }, []); // eslint-disable-line
  // first time on a platform: show the How to Play guide once
  useEffect(() => { if (screen === 'station' && ready && !panel && !talk && !reward && !hasSeenHowToPlay()) setPanel('help'); }, [screen, ready, panel, talk, reward]);

  const startNew = () => {
    audio.unlock();
    actions.newGame();
    actions.arrive(store.get().save.currentCity, []);
    setConfirmNew(false); setScreen('station'); setReady(false);
    gameApi.station(store.get().save.currentCity, true);
  };
  const continueGame = () => {
    audio.unlock();
    const s = store.get().save;
    if (!s.visited[s.currentCity]) actions.arrive(s.currentCity, []);
    setScreen('station'); setReady(false);
    gameApi.station(s.currentCity, false);
  };
  const closeTalk = () => { setTalk(null); gameApi.lockStation(false); };
  const onPuzzleDone = (r: PuzzleResult) => {
    const rw = actions.solve(save.currentCity, { puzzle: r.label, hints: r.hints, tries: r.tries, perfect: r.perfect, word: r.word });
    setPuzzle(false); setTalk(null); setReward(rw); gameApi.lockStation(false);
  };
  const onQuit = () => { actions.wave(save.currentCity); setPuzzle(false); setTalk(null); gameApi.lockStation(false); };
  const travel = useCallback((path: string[]) => {
    pathRef.current = path;
    setPanel(null); setReady(false);
    gameApi.depart(() => { setScreen('travel'); gameApi.travel(path); });
  }, []);
  const toCabin = () => { setReward(null); setPanel(null); setScreen('cabin'); gameApi.cabin(); };
  const toStation = () => { setScreen('station'); setReady(false); gameApi.station(store.get().save.currentCity, false); };
  const toMenu = () => { setPanel(null); setScreen('menu'); gameApi.menu(); };

  return (
    <div className={`app${layout.portrait ? ' is-portrait' : ''}${isTouch ? ' touch' : ''}`}>
      <div className="stage" ref={stageRef}>
        <div className="game-host" ref={hostRef} />
        {/* HUD: laid out at a base size (960 or 720 wide, 16:9) and scaled with the game, so it never covers more of the
            scene than intended. In portrait it is unscaled and fills the screen around the stage instead. */}
        <div
          className={`hud-layer${!layout.portrait && layout.baseW < 960 ? ' compact' : ''}`}
          style={layout.portrait ? undefined : { width: layout.baseW, height: layout.baseW * 9 / 16, transform: `scale(${layout.scale})` }}
        >
          {screen === 'menu' && (
            <div className="menu fade-in">
              <div className="logo">WINDOW SEAT</div>
              <div className="tagline">A Pakistani railway adventure · {DEMO ? `${TOTAL}-city demo` : '50 cities'}, one journey</div>
              <div className="menu-buttons">
                <Btn variant="primary" onClick={() => (hasSave ? setConfirmNew(true) : startNew())}>Start Journey</Btn>
                <Btn onClick={continueGame} disabled={!hasSave}>Continue Journey{hasSave ? ` · ${CITY[save.currentCity].name}` : ''}</Btn>
                <Btn onClick={() => setPanel('help')}>How to Play</Btn>
                <Btn onClick={() => setPanel('journal')} disabled={!hasSave}>Travel Journal</Btn>
                <Btn onClick={() => setPanel('settings')}>Settings</Btn>
              </div>
              <div className="menu-foot">{isTouch ? 'Tap' : 'Click'} anywhere to enable sound · Some routes are imagined for the game and are marked as such</div>
            </div>
          )}

          {screen === 'station' && (
            <>
              <div className="hud-top">
                <div className="panel wood cityplate fade-in" key={city.id}>
                  <div className="row" style={{ justifyContent: 'space-between', gap: 14 }}><span className="name">{city.name}</span><span className="urdu" style={{ fontSize: 22 }}>{city.urdu}</span></div>
                  <div className="sub">{city.region} · {TOD_LABEL[city.scene.tod]} · {city.landmarkName}</div>
                </div>
                <div className="panel stats">
                  <span title="Travel points"><Icon name="star" size={18} /> {save.points}</span>
                  <span title="Postcards"><Icon name="postcard" size={18} /> {postcardCount(save)}/{TOTAL}</span>
                  <span className="muted">{formatGameTime(save.gameMinutes)}</span>
                  <button className="btn small" onClick={() => actions.updateSettings({ muted: !settings.muted })} aria-label="Toggle sound"><Icon name={settings.muted ? 'mute' : 'sound'} size={18} /></button>
                </div>
              </div>
              {ready && !talk && !puzzle && !reward && !panel && (
                <>
                  <div className="hud-bottom fade-in">
                    <HudBtn icon="map" label="Depart" onClick={() => setPanel('map')} highlight={cleared(city.id, save)} />
                    <HudBtn icon="cabin" label="Cabin" onClick={toCabin} />
                    <HudBtn icon="journal" label="Journal" onClick={() => setPanel('journal')} />
                    <HudBtn icon="postcard" label="Cards" onClick={() => setPanel('postcards')} />
                    <HudBtn icon="bag" label="Items" onClick={() => setPanel('inventory')} />
                    <HudBtn icon="coin" label="Bazaar" onClick={() => openBazaar('market')} />
                    <HudBtn icon="gear" label="Menu" onClick={() => setPanel('settings')} />
                  </div>
                  <div className="panel dark hint">
                    {cleared(city.id, save)
                      ? `Your pass is stamped. ${isTouch ? 'Tap Depart' : 'Open the map'} to choose your next train.`
                      : `${city.character.name} is waiting on the platform. ${isTouch ? 'Tap the platform to walk, or tap them.' : 'Walk over (← →) or click them.'}`}
                  </div>
                  {near
                    ? <button className="btn talk-prompt" onClick={() => gameApi.talk()}>Talk to {city.character.name.split(' ')[0]} {!isTouch && <span className="muted">(E)</span>}</button>
                    : <button className="btn ghost talk-prompt far" onClick={() => gameApi.talk()}>Talk to {city.character.name.split(' ')[0]}</button>}
                </>
              )}
              {talk && !puzzle && (
                <Dialogue cityId={city.id} mode={talk} onChallenge={() => setPuzzle(true)} onAbout={() => setTalk('about')} onClose={closeTalk} />
              )}
            </>
          )}

          {screen === 'travel' && (
            <>
              {caption && <div className="panel dark caption" key={caption.id}><div className="t">{caption.text}</div>{caption.sub && <div style={{ fontSize: 18 }}>{caption.sub}</div>}</div>}
              {progress && (
                <div className="panel travel-bar fade-in">
                  <Icon name="train" />
                  <span>{CITY[progress.from]?.name}</span>
                  <div className="progress grow"><i style={{ width: `${progress.t * 100}%` }} /></div>
                  <span>{CITY[pathRef.current[pathRef.current.length - 1]]?.name}</span>
                  <Btn variant="small" onClick={() => { setFast(!fast); gameApi.fastTravel(!fast); }}>{fast ? 'Normal speed' : 'Fast forward ×4'}</Btn>
                </div>
              )}
            </>
          )}

          {screen === 'cabin' && <CabinUI onBack={toStation} />}
        </div>
      </div>

      {/* Windows & modals: cover the whole viewport (not just the 16:9 stage), centred and scrollable */}
      <div className="overlay">
          {screen === 'station' && puzzle && (
            <Modal onClose={() => { setPuzzle(false); setTalk(null); gameApi.lockStation(false); }}>
              <h2>{city.character.name}'s challenge</h2>
              <div style={{ width: 'min(560px, 84vw)' }}>
                <PuzzleView spec={city.puzzle} cityId={city.id} onDone={onPuzzleDone} onQuit={onQuit} />
              </div>
            </Modal>
          )}
          {screen === 'station' && reward && <RewardView reward={reward} onClose={() => setReward(null)} onCabin={toCabin} onMint={() => { const r = reward; setReward(null); openBazaar('mint', [...(r.postcard ? [{ kind: 'postcard' as const, ref: r.cityId }] : []), ...r.items.map((id) => ({ kind: 'item' as const, ref: id }))]); }} />}
          {panel === 'map' && <RailwayMap onClose={() => setPanel(null)} onTravel={travel} />}
          {panel === 'journal' && <Journal onClose={() => setPanel(null)} />}
          {panel === 'postcards' && <PostcardCollection onClose={() => setPanel(null)} />}
          {panel === 'inventory' && <Inventory onClose={() => setPanel(null)} />}
          {panel === 'help' && <HowToPlay onClose={() => setPanel(null)} />}
          {panel === 'bazaar' && <Bazaar onClose={() => setPanel(null)} initialTab={bazaarInit.tab} preselect={bazaarInit.preselect} />}
          {panel === 'settings' && (
            <>
              <Settings onClose={() => setPanel(null)} onHelp={() => setPanel('help')} />
              {screen !== 'menu' && <div style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)' }}><Btn onClick={toMenu}>Return to title screen</Btn></div>}
            </>
          )}
          {confirmNew && (
            <Modal onClose={() => setConfirmNew(false)}>
              <h2>Start a new journey?</h2>
              <p>Your current journey ({Object.keys(save.visited).length} cities, {postcardCount(save)} postcards) will be replaced.</p>
              <div className="row" style={{ flexWrap: 'wrap' }}><Btn variant="primary" onClick={startNew}>Start fresh</Btn><Btn onClick={() => { setConfirmNew(false); continueGame(); }}>Continue instead</Btn></div>
            </Modal>
          )}
      </div>
    </div>
  );
}

function HudBtn({ icon, label, onClick, highlight }: { icon: string; label: string; onClick: () => void; highlight?: boolean }) {
  return (
    <button className={`btn iconbtn ${highlight ? 'gold' : ''}`} onClick={() => { audio.click(); onClick(); }} title={label}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}
