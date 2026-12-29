# Dog's Card Room

Nine card games for [catnamed.dog](https://catnamed.dog/), played with a deck where Dog (a cat named Dog) has appointed herself Jack, Queen and King of all four houses.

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
| Balot | The Saudi partnership game. You and Dog against two, to 152 or one hand |

Every table has a **Learn with Dog** button: how to play, shown with cards from the deck, and the math behind the game. Dog asks a question, you guess, she deals 1,000 times to check it, and then works out the odds on the table in play from the cards you can see.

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
- `src/js/games/balot.js` also holds the three computer players. Each one knows its own cards and what everyone has seen, imagines the rest at random, and plays its ideas out. A test swaps the hidden cards and checks that nothing they do changes.
- `src/js/lesson.js` is the lesson window and `src/js/odds.js` holds its numbers: exact odds, the 1,000-deal experiment, and the odds on the current table. Both load the first time someone opens a lesson, together with one file from `src/js/i18n/lessons/`.
- `src/js/fx.js` is the sound feedback, loaded only when sound is switched on.
- `src/js/i18n/` holds one strings module per edition. English is the source. The other editions are AI adaptations that have not had native-speaker review yet.
- `src/deck/` is the supplied deck export, used as is. `scripts/build.mjs` compiles its manifest into a module because the pages allow no network requests (`connect-src 'none'`).
- The build has no bundler and no runtime dependencies. All URLs are relative, so the site works under a project path or on its own domain. Set `SITE_URL` when building for a different address (it is used for canonical and language-alternate tags only).

## Where the numbers come from

`test/lessons.test.mjs` recomputes every taught probability a second way and compares it with real opening deals.

- Klondike, FreeCell and Spider: Charlie Blake and Ian Gent, *The Winnability of Klondike Solitaire and Many Other Patience Games*, JAIR 85 (2026), https://doi.org/10.1613/jair.1.17167. The Spider figure is one that paper cites (Robinson, 2020).
- Midnight Pairs: Daniel Velleman and Gregory Warrington, *Matching Expectations* (2012), https://arxiv.org/abs/1208.4854.
- The Rooftops, The Box Fort and Nine Lives use house rules that the studies do not cover, so `scripts/count-winnable.mjs` counts them: `node scripts/count-winnable.mjs golf 4000 11`.
- Balot follows the rules at https://www.pagat.com/jass/baloot.html, without doubling. House rules vary.

Pushes to `main` are tested and then deployed to GitHub Pages by `.github/workflows/pages.yml`. Pull requests are tested and never deployed.

See [NOTICE.md](NOTICE.md) for rights and credits.
