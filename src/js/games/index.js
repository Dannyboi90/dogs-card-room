import klondike from './klondike.js';
import freecell from './freecell.js';
import pairs from './pairs.js';
import tripeaks from './tripeaks.js';
import pyramid from './pyramid.js';
import spider from './spider.js';
import golf from './golf.js';
import eights from './eights.js';
import balot from './balot.js';

// The published order of the room. A game is listed only when it is complete.
export const GAMES = [klondike, freecell, pairs, tripeaks, pyramid, spider, golf, eights, balot];
export const byId = id => GAMES.find(g => g.id === id) || klondike;
export const defaults = g => Object.fromEntries(g.opts.map(o => [o.k, o.d]));
