import { useEffect, useMemo, useState } from 'react';
import { ITEM, ITEMS, ItemCategory } from '../data/items';
import { CITY, isActive } from '../data/cities';
import { itemIcon } from '../art/items';
import { portrait } from '../art/characters';
import { useGame, actions, ownedItems, ledger, Reward } from '../state/store';
import { ZONES } from '../game/scenes/CabinScene';
import { bus } from '../game/bus';
import { PxImg, Btn, Modal, Icon } from './ui';
import { PostcardCard } from './Postcards';
import { audio } from '../audio/audio';
import type { Character } from '../data/types';

// ---------------------------------------------------------------- INVENTORY
const CAT_LABEL: Record<ItemCategory, string> = { furniture: 'Furniture', decoration: 'Decorations', souvenir: 'Souvenirs', wallpaper: 'Wallpapers', floor: 'Floors', curtain: 'Curtains' };
export function Inventory({ onClose }: { onClose: () => void }) {
  const save = useGame((s) => s.save);
  const owned = ownedItems(save);
  const [cat, setCat] = useState<ItemCategory | 'all'>('all');
  const [sel, setSel] = useState<string | null>(owned[0] ?? null);
  const list = owned.filter((id) => cat === 'all' || ITEM[id].category === cat);
  const rec = sel ? save.owned.find((o) => o.kind === 'item' && o.ref === sel) : null;
  return (
    <Modal onClose={onClose} wide>
      <h2>Inventory</h2>
      <div className="muted">{owned.length} of {ITEMS.filter((i) => !i.unlock.city || isActive(i.unlock.city)).length} items collected · recorded in your {ledger.name}</div>
      <div className="tabs" style={{ marginTop: 8 }}>
        {(['all', 'souvenir', 'decoration', 'furniture', 'wallpaper', 'floor', 'curtain'] as const).map((c) => (
          <button key={c} className={`tab ${cat === c ? 'on' : ''}`} onClick={() => { audio.click(); setCat(c); }}>{c === 'all' ? 'All' : CAT_LABEL[c]}</button>
        ))}
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
        <div className="inv-grid grow" style={{ maxHeight: '55vh', overflow: 'auto' }}>
          {list.map((id) => (
            <div key={id} className={`inv-item ${sel === id ? 'on' : ''}`} onClick={() => { audio.click(); setSel(id); }}>
              <PxImg canvas={itemIcon(id, 32)} w={64} h={64} />
              <div>{ITEM[id].name}</div>
            </div>
          ))}
          {list.length === 0 && <div className="muted">Nothing here yet. Meet travellers at stations to collect more.</div>}
        </div>
        {sel && ITEM[sel] && (
          <div className="panel" style={{ width: 240, padding: 10 }}>
            <PxImg canvas={itemIcon(sel, 32)} w={128} h={128} style={{ display: 'block', margin: '0 auto' }} />
            <div className="title" style={{ fontSize: 22 }}>{ITEM[sel].name}</div>
            <div className="muted">{CAT_LABEL[ITEM[sel].category]}{ITEM[sel].unlock.city ? ` · from ${CITY[ITEM[sel].unlock.city!].name}` : ''}</div>
            <p style={{ margin: '6px 0' }}>{ITEM[sel].desc}</p>
            {rec && <div className="muted" style={{ fontSize: 15 }}>Collected {new Date(rec.acquiredAt).toLocaleDateString()} · {rec.chain.status === 'minted' ? `NFT on ${rec.chain.network ?? 'Avalanche'}` : rec.chain.status === 'pending' ? 'minting…' : 'not yet minted (open the Bazaar to mint)'}</div>}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- CABIN TOOLBAR
export function CabinUI({ onBack }: { onBack: () => void }) {
  const save = useGame((s) => s.save);
  const owned = ownedItems(save);
  const [tab, setTab] = useState<'items' | 'wallpaper' | 'floor' | 'curtain'>('items');
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [open, setOpen] = useState(true);
  useEffect(() => bus.on('cabin:select', ({ uid }) => setSelected(uid)), []);
  const placedCount = (id: string) => save.cabin.placed.filter((p) => p.id === id).length;
  const placeable = owned.filter((id) => ['furniture', 'decoration', 'souvenir'].includes(ITEM[id].category));
  const place = (id: string) => {
    if (placedCount(id) >= 1) { setToast('Already in your cabin. Drag it to move it.'); setTimeout(() => setToast(''), 1800); return; }
    const z = ZONES[ITEM[id].mount];
    const n = save.cabin.placed.length;
    const x = z.x0 + ((n * 47) % (z.x1 - z.x0));
    const y = z.y0 + ((n * 23) % Math.max(1, z.y1 - z.y0));
    actions.placeItem(id, x, y);
    audio.good();
  };
  const finishes = owned.filter((id) => ITEM[id].category === tab);
  const selItem = selected ? save.cabin.placed.find((p) => p.uid === selected) : null;
  return (
    <>
      <div className="hud-top">
        <div className="panel wood cityplate"><div className="name">My Cabin</div><div className="sub">{save.cabin.placed.length} things placed · {owned.length} collected</div></div>
        <Btn variant="primary" onClick={onBack}>Back to the platform</Btn>
      </div>
      {toast && <div className="panel toast">{toast}</div>}
      {!open && <div style={{ position: 'absolute', left: 10, bottom: 10 }} className="row"><Btn variant="gold" onClick={() => setOpen(true)}>Decorate</Btn>{selItem && <Btn onClick={() => { actions.removeItem(selItem.uid); setSelected(null); }}>Remove {ITEM[selItem.id].name}</Btn>}</div>}
      {open && <div className="panel cabin-bar">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="tabs" style={{ margin: 0 }}>
            {(['items', 'wallpaper', 'floor', 'curtain'] as const).map((t) => <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => { audio.click(); setTab(t); }}>{t === 'items' ? 'Items' : t[0].toUpperCase() + t.slice(1) + 's'}</button>)}
          </div>
          {selItem ? (
            <div className="row"><span>{ITEM[selItem.id].name}</span><Btn variant="small" onClick={() => { actions.removeItem(selItem.uid); setSelected(null); audio.bad(); }}>Remove</Btn></div>
          ) : <span className="muted" style={{ fontSize: 16 }}>{window.matchMedia?.('(pointer: coarse)').matches ? 'Tap' : 'Click'} to place, drag to move.</span>}
          <Btn variant="small" onClick={() => setOpen(false)}>Hide ▾</Btn>
        </div>
        <div className="cabin-strip">
          {tab === 'items' ? placeable.map((id) => (
            <div key={id} className={`inv-item ${placedCount(id) ? 'on' : ''}`} onClick={() => place(id)} title={ITEM[id].desc}>
              {placedCount(id) > 0 && <span className="badge">✓</span>}
              <PxImg canvas={itemIcon(id, 32)} w={48} h={48} />
              <div>{ITEM[id].name}</div>
            </div>
          )) : finishes.map((id) => (
            <div key={id} className={`inv-item ${save.cabin[tab] === id ? 'on' : ''}`} onClick={() => { actions.setFinish(tab, id); audio.good(); }}>
              <PxImg canvas={itemIcon(id, 32)} w={48} h={48} />
              <div>{ITEM[id].name}</div>
            </div>
          ))}
          {tab !== 'items' && finishes.length <= 1 && <div className="muted" style={{ alignSelf: 'center' }}>More {tab}s unlock in certain cities and with postcards.</div>}
        </div>
      </div>}
    </>
  );
}

// ---------------------------------------------------------------- SETTINGS
export function Settings({ onClose, onHelp }: { onClose: () => void; onHelp?: () => void }) {
  const settings = useGame((s) => s.settings);
  const [confirm, setConfirm] = useState(false);
  const slider = (key: 'master' | 'music' | 'sfx' | 'ambience', label: string) => (
    <label className="col" style={{ gap: 2 }}>
      <span>{label}: {Math.round(settings[key] * 100)}%</span>
      <input className="slider" type="range" min={0} max={1} step={0.05} value={settings[key]} onChange={(e) => actions.updateSettings({ [key]: Number(e.target.value) })} />
    </label>
  );
  return (
    <Modal onClose={onClose}>
      <h2>Settings</h2>
      <div className="col" style={{ width: 'min(420px, 80vw)' }}>
        {slider('master', 'Master volume')}
        {slider('music', 'Music')}
        {slider('ambience', 'Ambience (wheels, wind, birds)')}
        {slider('sfx', 'Sound effects')}
        <label className="row"><input type="checkbox" checked={settings.muted} onChange={(e) => actions.updateSettings({ muted: e.target.checked })} /> Mute everything</label>
        <label className="row"><input type="checkbox" checked={settings.reducedMotion} onChange={(e) => actions.updateSettings({ reducedMotion: e.target.checked })} /> Reduce camera motion</label>
        {onHelp && <Btn onClick={onHelp}>How to play</Btn>}
        <div className="panel" style={{ padding: '6px 10px', fontSize: 16 }}>
          <b>Controls</b><br />← → or A / D to walk · E, Space or Enter to talk · click anywhere on the platform to walk there · Esc closes windows.
        </div>
        <div className="panel" style={{ padding: '6px 10px', fontSize: 16 }}>
          <b>Collectibles</b><br />Your postcards, souvenirs and journal are saved in this browser ({ledger.name}). The ownership layer is modular so a permanent, blockchain-backed copy can be added later. No wallet is ever needed to play.
        </div>
        {!confirm ? <Btn onClick={() => setConfirm(true)}>Reset journey…</Btn> : (
          <div className="row"><span style={{ color: '#b8453a' }}>Erase all progress? This can't be undone.</span><Btn onClick={() => { actions.resetProgress(); setConfirm(false); onClose(); location.reload(); }}>Yes, erase</Btn><Btn onClick={() => setConfirm(false)}>Keep it</Btn></div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- DIALOGUE
export function Dialogue({ cityId, mode, onChallenge, onClose, onAbout }: { cityId: string; mode: 'hello' | 'solved' | 'about'; onChallenge: () => void; onClose: () => void; onAbout: () => void }) {
  const c = CITY[cityId];
  const ch: Character = c.character;
  const text = mode === 'hello' ? `${ch.lines.hello} ${ch.lines.ask}` : mode === 'solved' ? `Back again? Lovely. ${ch.lines.bye} Fancy another round, just for fun?` : `${ch.bio} ${c.description}`;
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const t = setInterval(() => setN((x) => { if (x >= text.length) { clearInterval(t); return x; } if (x % 3 === 0) audio.talk(); return x + 1; }), 22);
    return () => clearInterval(t);
  }, [text]);
  const done = n >= text.length;
  const pic = useMemo(() => portrait(c.id, ch.look, 4), [c.id, ch.look]);
  return (
    <div className="panel dialogue fade-in" onClick={() => !done && setN(text.length)}>
      <div className="portrait"><PxImg canvas={pic} w={96} h={104} /></div>
      <div className="grow col" style={{ gap: 0 }}>
        <div className="row" style={{ gap: 10 }}><span className="who">{ch.name}</span><span className="role">{ch.role}, {c.name}</span></div>
        <div className="text">{text.slice(0, n)}{!done && <span style={{ opacity: 0.5 }}>▌</span>}</div>
        {done && (
          <div className="choices fade-in">
            <Btn variant="primary" onClick={onChallenge}>{mode === 'solved' ? 'Play again (bonus points)' : "I'm ready!"}</Btn>
            {mode !== 'about' && <Btn onClick={onAbout}>Tell me about {c.name}</Btn>}
            {mode === 'about' && <Btn onClick={onChallenge}>Let's play</Btn>}
            <Btn onClick={onClose}>{mode === 'hello' ? 'Maybe later' : 'Goodbye'}</Btn>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- REWARD
export function RewardView({ reward, onClose, onCabin, onMint }: { reward: Reward; onClose: () => void; onCabin: () => void; onMint?: () => void }) {
  const c = CITY[reward.cityId];
  useEffect(() => { audio.postcard(); }, []);
  return (
    <Modal>
      <div className="reward" style={{ position: 'relative', width: 'min(620px, 86vw)' }}>
        <div className="burst" />
        <h2>{reward.replay ? 'Well played again!' : 'A memory to keep'}</h2>
        <div className="muted">{c.character.lines.win}</div>
        {reward.postcard && (
          <div className="center" style={{ margin: '12px 0', animation: 'popIn .6s .2s both' }}>
            <PostcardCard cityId={c.id} owned date={new Date().toISOString()} />
          </div>
        )}
        {reward.postcard && <div className="muted" style={{ fontSize: 16 }}>Click the postcard to flip it.</div>}
        {reward.items.length > 0 && (
          <>
            <div className="title" style={{ fontSize: 20, marginTop: 6 }}>New for your cabin</div>
            <div className="reward-items">
              {reward.items.map((id, i) => (
                <div key={id} className="reward-item" style={{ animationDelay: `${0.4 + i * 0.12}s` }}>
                  <PxImg canvas={itemIcon(id, 32)} w={64} h={64} /><div>{ITEM[id].name}</div>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="row center" style={{ gap: 14, margin: '6px 0 10px' }}>
          <Icon name="star" /> <b>+{reward.points} travel points</b>
          {reward.bonus.map((b) => <span key={b} className="muted" style={{ fontSize: 16 }}>{b}</span>)}
        </div>
        <div className="row center">
          <Btn variant="primary" onClick={onClose}>Continue</Btn>
          {reward.items.length > 0 && <Btn variant="gold" onClick={onCabin}>Decorate my cabin</Btn>}
          {onMint && !reward.replay && <Btn onClick={onMint}>Mint as NFTs</Btn>}
        </div>
      </div>
    </Modal>
  );
}
