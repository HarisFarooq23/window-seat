# WINDOW SEAT: A Pakistani Railway Adventure

A cozy 2D pixel-art railway game. Board a train, travel across Pakistan, meet a stranger on every platform, solve their puzzle, collect postcards and souvenirs, and turn your train cabin into a little museum of the journey.

**Ten cities are playable on the express line.** The map shows the full 50-city network (express trains pass through the other stations):
Karachi → Hyderabad → Sukkur → (Quetta via the Bolan Pass) → Multan → Lahore → Rawalpindi → Islamabad → Abbottabad, plus Rawalpindi → Peshawar.
All 50 cities, characters, puzzles, items and routes are already in the data. Set `DEMO = false` in `src/data/cities.ts` to make all 50 playable.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Controls: ← → or A / D to walk · E / Space / Enter to talk · click the platform to walk there · Esc closes windows. Sound starts after the first click.

## Avalanche NFTs and the Bazaar

Postcards and cabin items can be minted as ERC-1155 NFTs on **Avalanche Fuji** (gasless, through a claim server) and traded for AVAX in the in-game **Bazaar** marketplace. Contracts, claim server, NFT art and metadata generator, and deploy scripts are all included. Fill in your wallet keys in `.env` and run `npm run chain:deploy`. Full guide: **[BLOCKCHAIN.md](BLOCKCHAIN.md)**. Production deployment (Vercel + Firebase + Fuji): **[DEPLOYMENT.md](DEPLOYMENT.md)**.

## The loop

Main menu → arrival (camera pulls in as the train stops) → walk to the waiting character → dialogue → puzzle → postcard and souvenirs → decorate the cabin → journal entry → open the map → departure (camera pulls back and the train leaves) → parallax travel through the region's landscapes and landmarks → next station.

Puzzles: Pakistan Wordle (7 curated categories with a validated dictionary and hints), Guess the Landmark, City Clues, and three railway puzzles (connect the tracks, order the stations, timetable).

## How it's built

- **React + TypeScript + Vite** for the menus and overlays; **Phaser 3** for the pixel world (station, travel, cabin and menu scenes).
- **All art is procedural pixel art** painted on small canvases (`src/art/`): stations in 11 architectural styles, around 40 landmarks, characters with idle, walk and wave frames, trains, tiling landscapes in 20 biomes, cabin items, postcards. There are no image files and no emoji.
- **All sound is synthesised** with WebAudio (`src/audio/`): a tanpura drone with plucked notes, wheel clack, wind, birds, rain, and UI sounds.
- **Data-driven** (`src/data/`): `cities.ts` (scene config, character, puzzle, rewards per city), `routes.ts` (network, biomes, sights, unlocks; add a route by appending one line), `items.ts`, `puzzles.ts`.
- **Persistence and ownership** (`src/state/`): progress is saved to localStorage. Every collectible goes through a `CollectibleLedger` interface whose records carry a `chain` status, so a blockchain-backed ledger can be added later without touching gameplay or requiring a wallet.

Routes marked *heritage* revive closed lines, and *imagined* routes (e.g. to Abbottabad) exist only in the game. Both are labelled that way on the map and in the station notes.

`?bg` in the URL drives the game loop with timers instead of animation frames. It's useful for automated testing in a background tab.
