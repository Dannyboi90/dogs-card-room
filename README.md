# Dog's Card Room

Eight card games for [catnamed.dog](https://catnamed.dog/), played with a deck where Dog (a cat named Dog) has appointed herself Jack, Queen and King of all four houses.

**Play:** https://dannyboi90.github.io/dogs-card-room/

| Game | In the room |
| --- | --- |
| Klondike | Draw 1 and Draw 3 |
| FreeCell | Eight columns, four cells |
| Midnight Pairs | 6, 10 or 15 pairs |
| The Rooftops | TriPeaks |
| The Box Fort | Pyramid |
| The Window Web | Spider with 1, 2 or 4 houses |
| Nine Lives | Golf, quick round or nine holes |
| Crazy Eights | One player against Dog |

The four houses stand in for the classic suits: Paws (hearts) and Fish (diamonds) are red, Moons (spades) and Boxes (clubs) are dark.

Twenty language editions, each on its own page. Free to play. No account, no ads, no tracking, no network calls after load. Sound is off until you turn it on.

## Run it

Requires Node 20 or newer.

```sh
npm ci
npm test            # rule tests (node:test)
npm run build       # static site in dist/
npm run serve       # http://localhost:4173/dogs-card-room/
npx playwright install chromium firefox webkit
npm run test:e2e    # browser tests against the built site
```

`npm run check` runs the rule tests, the build and the release gate on `dist/`.

To run the browser tests against a deployed copy instead of the local build, set `SITE_ORIGIN`:

```sh
SITE_ORIGIN=https://dannyboi90.github.io npx playwright test
```

## How it is put together

- `src/js/games/` holds one pure rule engine per game. State is plain JSON; every move returns a new state, so undo is a stack of earlier states.
- `src/js/table.js` draws whatever a game's `view()` describes and turns pointer, touch and keyboard input into taps and drops. The resting layout always comes from game state.
- `src/js/app.js` is the shell: games menu, modes, undo, hints, saving, dialogs, Dog's few lines.
- `src/js/fx.js` is the sound feedback, loaded only when sound is switched on.
- `src/js/i18n/` holds one strings module per edition. English is the source. The other editions are AI adaptations that have not had native-speaker review yet.
- `src/deck/` is the supplied deck export, used as is. `scripts/build.mjs` compiles its manifest into a module because the pages allow no network requests (`connect-src 'none'`).
- The build has no bundler and no runtime dependencies. All URLs are relative, so the site works under a project path or on its own domain. Set `SITE_URL` when building for a different address (it is used for canonical and language-alternate tags only).

Pushes to `main` are tested and then deployed to GitHub Pages by `.github/workflows/pages.yml`. Pull requests are tested and never deployed.

See [NOTICE.md](NOTICE.md) for rights and credits.
