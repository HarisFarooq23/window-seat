import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Btn, PxImg } from './ui';
import { useGame } from '../state/store';
import { CHAIN, ADDRESSES, MINT_MODE, chainEnabled, explorerTx, explorerAddress, explorerToken } from '../chain/config';
import { useWallet, connectWallet, switchChain, hasWallet, short, disconnectWallet } from '../chain/wallet';
import { tokenIdFor, tokenInfo, TokenKind } from '../chain/tokens';
import { mintArtifacts, ownedTokens, fetchListings, listToken, buyListing, cancelListing, claimedIds, avaxBalance, marketFeeBps, errorText, MarketListing, Artifact } from '../chain/service';
import { postcardArt } from '../art/postcard';
import { itemIcon } from '../art/items';
import { audio } from '../audio/audio';

type Tab = 'mint' | 'mine' | 'market' | 'listings';
const isMobile = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const RARITY_COL: Record<string, string> = { common: '#6a7a5a', uncommon: '#2f6c8a', rare: '#8a3a6a', legendary: '#b8861a' };

function TokenArt({ id, size = 64 }: { id: number; size?: number }) {
  const t = tokenInfo(id);
  if (!t) return null;
  if (t.kind === 'postcard') return <PxImg canvas={postcardArt(t.ref)} w={Math.round(size * 1.63)} h={size} style={{ border: '2px solid var(--ink)' }} />;
  return <PxImg canvas={itemIcon(t.ref, 32)} w={size} h={size} />;
}

function TxLink({ hash }: { hash: string | null | undefined }) {
  if (!hash) return null;
  const url = explorerTx(hash);
  return url ? <a href={url} target="_blank" rel="noreferrer">view transaction ↗</a> : <span className="muted">tx {short(hash)}</span>;
}

export function Bazaar({ onClose, initialTab = 'market', preselect = [] }: { onClose: () => void; initialTab?: Tab; preselect?: Artifact[] }) {
  const save = useGame((s) => s.save);
  const wallet = useWallet();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ text: string; tx?: string | null; error?: boolean } | null>(null);
  const [onchain, setOnchain] = useState<Set<number>>(new Set());
  const [owned, setOwned] = useState<Map<number, number>>(new Map());
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [balance, setBalance] = useState('');
  const [fee, setFee] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<number, string>>({});
  const me = wallet.address?.toLowerCase() ?? '';
  const rightChain = wallet.chainId === CHAIN.id;

  // local collectibles that can become NFTs
  const local = useMemo(() => {
    const seen = new Set<string>();
    return save.owned
      .filter((o) => o.kind === 'postcard' || o.kind === 'item')
      .filter((o) => { const k = o.kind + ':' + o.ref; if (seen.has(k)) return false; seen.add(k); return true; })
      .map((o) => ({ kind: o.kind as TokenKind, ref: o.ref, status: o.chain.status, tx: o.chain.txHash, id: tokenIdFor(o.kind as TokenKind, o.ref) }))
      .filter((a): a is { kind: TokenKind; ref: string; status: 'local' | 'pending' | 'minted' | 'failed'; tx: string | undefined; id: number } => a.id !== null);
  }, [save.owned]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(preselect.map((a) => tokenIdFor(a.kind, a.ref)).filter((x): x is number => x !== null)));

  const refresh = useCallback(async () => {
    if (!chainEnabled) return;
    // The public RPC occasionally drops a request ("Failed to fetch"); retry a few times before showing an error.
    const retry = async <T,>(fn: () => Promise<T>): Promise<T> => {
      for (let i = 0; ; i++) {
        try { return await fn(); } catch (e) {
          if (i >= 3) throw e;
          await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        }
      }
    };
    try {
      const ls = await retry(fetchListings);
      setListings(ls);
      if (fee === null) setFee(await retry(marketFeeBps));
      if (wallet.address && rightChain) {
        const addr = wallet.address;
        const [o, c, b] = await Promise.all([retry(() => ownedTokens(addr)), retry(() => claimedIds(addr, local.map((l) => l.id))), retry(() => avaxBalance(addr))]);
        setOwned(o); setOnchain(c); setBalance(b);
      }
      setMsg((m) => (m?.error && m.text.startsWith('Could not reach the chain') ? null : m));
    } catch (e) {
      setMsg({ text: 'Could not reach the chain: ' + errorText(e) + ' (press ↻ to retry)', error: true });
    }
  }, [wallet.address, rightChain, local, fee]);
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (label: string, fn: () => Promise<{ text: string; tx?: string | null }>) => {
    setBusy(label); setMsg(null);
    try {
      const r = await fn();
      setMsg(r); audio.win();
      await refresh();
    } catch (e) {
      setMsg({ text: errorText(e), error: true }); audio.bad();
    } finally { setBusy(''); }
  };

  if (!chainEnabled) {
    return (
      <Modal onClose={onClose}>
        <h2>The Bazaar</h2>
        <div style={{ width: 'min(560px, 84vw)' }} className="col">
          <p>The on-chain bazaar isn't configured yet. Your postcards and souvenirs are safe in your local journal and can become NFTs on Avalanche once the contracts are deployed.</p>
          <div className="panel" style={{ padding: 10, fontSize: 17 }}>
            1. Copy <code>.env.example</code> to <code>.env</code> and add your wallet keys<br />
            2. <code>npm run nft:assets</code><br />
            3. <code>npm run chain:deploy</code> (Fuji)<br />
            4. <code>npm run server</code>, then restart the game.<br />
            See <b>BLOCKCHAIN.md</b> for details.
          </div>
        </div>
      </Modal>
    );
  }

  const unminted = local.filter((l) => !onchain.has(l.id));
  const myListings = listings.filter((l) => l.seller.toLowerCase() === me);

  return (
    <Modal onClose={onClose} wide>
      <h2>The Bazaar <span className="muted" style={{ fontSize: 18 }}>· {CHAIN.name}</span></h2>
      {/* wallet bar */}
      <div className="panel dark row" style={{ padding: '6px 10px', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 8 }}>
        {wallet.address ? (
          <span className="row" style={{ flexWrap: 'wrap' }}>
            <span>Wallet <b>{short(wallet.address)}</b></span>
            {rightChain ? <span className="muted">{balance ? `${Number(balance).toFixed(3)} AVAX` : ''}</span> : <Btn variant="small" onClick={switchChain}>Switch to {CHAIN.name}</Btn>}
            <Btn variant="small" onClick={disconnectWallet}>Disconnect</Btn>
          </span>
        ) : (
          <span className="row" style={{ flexWrap: 'wrap' }}>
            <Btn variant="primary" onClick={connectWallet} disabled={wallet.connecting}>{wallet.connecting ? 'Connecting…' : 'Connect wallet'}</Btn>
            {!hasWallet() && (isMobile
              // Phone browsers have no wallet extension: open the game inside the MetaMask app's browser instead.
              ? <a className="btn small" style={{ textDecoration: 'none' }} href={`https://metamask.app.link/dapp/${location.host}${location.pathname}`}>Open in MetaMask app</a>
              : <span className="muted">Needs Core or MetaMask</span>)}
          </span>
        )}
        <span className="muted" style={{ fontSize: 15 }}>
          Collection <a href={explorerAddress(ADDRESSES.collection)} target="_blank" rel="noreferrer">{short(ADDRESSES.collection)}</a>
          {CHAIN.isFuji && <> · <a href="https://core.app/tools/testnet-faucet/" target="_blank" rel="noreferrer">Fuji faucet</a></>}
        </span>
      </div>
      {wallet.error && <div style={{ color: '#b8453a' }}>{wallet.error}</div>}

      <div className="tabs">
        {([['mint', `Mint (${unminted.length})`], ['mine', `My NFTs (${owned.size})`], ['market', `Market (${listings.length})`], ['listings', `My listings (${myListings.length})`]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => { audio.click(); setTab(k); setMsg(null); }}>{label}</button>
        ))}
        <button className="tab" onClick={() => refresh()} title="Refresh from chain">↻</button>
      </div>
      {msg && <div className={`panel ${msg.error ? '' : 'dark'}`} style={{ padding: '6px 10px', marginBottom: 8, color: msg.error ? '#b8453a' : undefined }}>{msg.text} <TxLink hash={msg.tx} /></div>}
      {busy && <div className="muted" style={{ marginBottom: 6 }}>{busy}… confirm in your wallet if asked.</div>}

      {tab === 'mint' && (
        <div className="col">
          <div className="muted">Turn the postcards and souvenirs you earned into NFTs in your wallet. {MINT_MODE === 'relayer' ? 'Minting is gasless: the Window Seat relayer pays the fee.' : 'You pay a small gas fee in AVAX.'}</div>
          <div className="row">
            <Btn variant="primary" disabled={!wallet.address || !rightChain || !!busy || ![...selected].some((id) => !onchain.has(id))}
              onClick={() => run('Minting', async () => {
                const arts = local.filter((l) => selected.has(l.id) && !onchain.has(l.id)).map(({ kind, ref }) => ({ kind, ref }));
                const r = await mintArtifacts(arts);
                setSelected(new Set());
                return { text: `Minted ${r.minted.length} NFT${r.minted.length === 1 ? '' : 's'} to your wallet.${r.already.length ? ` ${r.already.length} were already on-chain.` : ''}`, tx: r.txHash };
              })}>Mint selected ({[...selected].filter((id) => !onchain.has(id)).length})</Btn>
            <Btn variant="small" onClick={() => setSelected(new Set(unminted.map((u) => u.id)))}>Select all</Btn>
            <Btn variant="small" onClick={() => setSelected(new Set())}>Clear</Btn>
          </div>
          <div className="inv-grid" style={{ maxHeight: '46vh', overflow: 'auto' }}>
            {local.map((l) => {
              const t = tokenInfo(l.id)!;
              const done = onchain.has(l.id);
              return (
                <div key={l.id} className={`inv-item ${selected.has(l.id) ? 'on' : ''}`} style={{ opacity: done ? 0.6 : 1 }} onClick={() => { if (done) return; const n = new Set(selected); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); setSelected(n); }}>
                  <span className="badge">{done ? '⛓ on-chain' : selected.has(l.id) ? '✓' : ''}</span>
                  <TokenArt id={l.id} size={48} />
                  <div>{t.name}</div>
                  <div className="muted" style={{ fontSize: 12 }}>#{l.id} · <span style={{ color: RARITY_COL[t.rarity] }}>{t.rarity}</span></div>
                </div>
              );
            })}
            {local.length === 0 && <div className="muted">Solve station puzzles to earn collectibles first.</div>}
          </div>
        </div>
      )}

      {tab === 'mine' && (
        <div className="inv-grid" style={{ maxHeight: '52vh', overflow: 'auto', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
          {!wallet.address && <div className="muted">Connect your wallet to see your NFTs.</div>}
          {[...owned.entries()].map(([id, qty]) => {
            const t = tokenInfo(id)!;
            const listedQty = myListings.filter((l) => l.tokenId === id).reduce((s, l) => s + l.amount, 0);
            return (
              <div key={id} className="inv-item" style={{ cursor: 'default' }}>
                <TokenArt id={id} size={56} />
                <div><b>{t.name}</b></div>
                <div className="muted" style={{ fontSize: 13 }}>#{id} · owned {qty}{listedQty ? ` · listed ${listedQty}` : ''}</div>
                {qty > listedQty && (
                  <div className="row" style={{ marginTop: 4, justifyContent: 'center' }}>
                    <input aria-label="Price in AVAX" style={{ width: 64, fontFamily: 'inherit', fontSize: 16 }} placeholder="AVAX" value={prices[id] ?? ''} onChange={(e) => setPrices({ ...prices, [id]: e.target.value })} />
                    <Btn variant="small" disabled={!!busy || !(Number(prices[id]) > 0)} onClick={() => run('Listing', async () => ({ text: `Listed ${t.name} for ${prices[id]} AVAX.`, tx: await listToken(id, 1, prices[id]) }))}>Sell</Btn>
                  </div>
                )}
                {CHAIN.explorer && <a style={{ fontSize: 12 }} href={explorerToken(id)} target="_blank" rel="noreferrer">explorer ↗</a>}
              </div>
            );
          })}
          {wallet.address && owned.size === 0 && <div className="muted">No NFTs yet. Mint some from the Mint tab, or buy from the market.</div>}
        </div>
      )}

      {(tab === 'market' || tab === 'listings') && (
        <div className="col">
          {fee !== null && tab === 'market' && <div className="muted" style={{ fontSize: 15 }}>Prices in AVAX. A {fee / 100}% bazaar fee and the creator royalty are included in the price.</div>}
          <div className="inv-grid" style={{ maxHeight: '50vh', overflow: 'auto', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {(tab === 'market' ? listings : myListings).map((l) => {
              const t = tokenInfo(l.tokenId);
              if (!t) return null;
              const mine = l.seller.toLowerCase() === me;
              return (
                <div key={l.listingId} className="inv-item" style={{ cursor: 'default' }}>
                  <TokenArt id={l.tokenId} size={56} />
                  <div><b>{t.name}</b></div>
                  <div className="muted" style={{ fontSize: 13 }}><span style={{ color: RARITY_COL[t.rarity] }}>{t.rarity}</span> · x{l.amount}</div>
                  <div style={{ fontSize: 20 }}><b>{l.price}</b> AVAX</div>
                  <div className="muted" style={{ fontSize: 12 }}>seller {mine ? 'you' : short(l.seller)}</div>
                  {mine
                    ? <Btn variant="small" disabled={!!busy} onClick={() => run('Cancelling', async () => ({ text: 'Listing cancelled.', tx: await cancelListing(l.listingId) }))}>Cancel</Btn>
                    : <Btn variant="small" disabled={!!busy || !wallet.address || !rightChain} onClick={() => run('Buying', async () => ({ text: `Bought ${t.name}!`, tx: await buyListing(l, 1) }))}>Buy</Btn>}
                </div>
              );
            })}
            {(tab === 'market' ? listings : myListings).length === 0 && <div className="muted">{tab === 'market' ? 'Nothing for sale yet. List one of your NFTs from My NFTs.' : 'You have no active listings.'}</div>}
          </div>
        </div>
      )}
    </Modal>
  );
}
