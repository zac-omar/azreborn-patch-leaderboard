// Pure rules: ranking, patch filter, build strings. No page access, so they can be tested on their own.
export const UNTAGGED = 'untagged';
export const TABS = ['runs', 'endless', 'torghast', 'rating', 'event', 'top16'];
export const DIFFICULTIES = ['Normal', 'Heroic I', 'Heroic II', 'Heroic III', 'Heroic IV', 'Heroic V', 'Mythic'];
export const GROUPS = ['Solo', 'Co-op 2', 'Co-op 3', 'Co-op 4', 'Co-op 5'];
export const RARITIES = [['Common', '#ffffff'], ['Uncommon', '#1eff00'], ['Rare', '#0070dd'], ['Epic', '#a335ee'], ['Legendary', '#ff8000']];

export const patchOf = row => row?.build?.version || UNTAGGED;

const chain = (...keys) => (a, b) => { for (const k of keys) { const x = k(a), y = k(b); if (x !== y) return x < y ? -1 : 1; } return 0; };
// Same order as the server: wins first and faster is better, then losses by longest survival; kills, then the earlier run, break ties.
export const ORDER = {
  runs: chain(r => r.won ? 0 : 1, r => r.won ? r.time_ms : -r.time_ms, r => -r.kills, r => r.date),
  endless: chain(r => -r.time_ms, r => -r.kills, r => r.date),
  torghast: chain(r => -(r.floor ?? 0), r => -r.kills, r => r.date),
};

/** The rows of one patch from several boards, each player once with their best run, ranked again from 1. */
export function byPatch(boards, patch, tab, limit = 300) {
  const best = new Map(), order = ORDER[tab];
  for (const row of boards.flat()) {
    if (patchOf(row) !== patch) continue;
    const old = best.get(row.name);
    if (!old || order(row, old) < 0) best.set(row.name, row);
  }
  return [...best.values()].sort(order).slice(0, limit).map((r, i) => ({...r, rank: i + 1}));
}

// ---------- memory: runs seen earlier, kept after a player beats them ----------
export const boardKey = v => ['board', v.tab, v.tab === 'torghast' ? 'torghast' : v.zone, v.difficulty, v.party].join('|');
const slot = r => `${r.name}|${r.class}|${patchOf(r)}`;                       // one best run per player, class and patch
const same = (a, b) => a.name === b.name && a.class === b.class && a.time_ms === b.time_ms && a.kills === b.kills && a.date === b.date;
/** What the page shows of a run, without the rest. */
function slim(r) {
  const {rank, me, ...keep} = r, b = r.build;
  if (b) keep.build = {...b, gear: (b.gear || []).map(({name, icon, rarity, ilvl, stars}) => ({name, icon, rarity, ilvl, stars}))};
  return keep;
}

const CONFIRM = 10 * 60_000;                    // a removed run counts as cheated only if a check this much later still misses it

/**
 * Adds the runs of fresh replies to the saved ones of the same board. `replies`: [{rows, period, class, discord}]. Returns {rows, changed}.
 * A saved run that is no longer on the site was beaten by its player, pushed out of the top 50, or removed. Removed shows: it ranks
 * above the last run of the all-time list, yet its player has no run there that is as good. Then `gone` holds the time this was
 * first seen, and the run leaves the patch boards until the site lists it again. `sure` is set when a later check still misses it,
 * and stays when the board moves on. `twin` marks a run the site now lists under another name (a renamed player): never cheated.
 * If no saved run is still listed, or most vanish at once, the board was reset (or not opened for long): nothing can be told
 * about single runs, so they are marked `old` and kept for good.
 */
export function remember(saved, replies, tab, today, now = Date.now()) {
  const order = ORDER[tab], live = replies.flatMap(r => r.rows), rows = saved.map(r => ({...r}));
  const listed = r => live.some(l => same(l, r));
  const twin = r => live.some(l => l.name !== r.name && same({...l, name: r.name}, r));
  let changed = false;
  const set = (r, k, v) => { if (r[k] !== v) { if (v === undefined) delete r[k]; else r[k] = v; changed = true; } };
  const back = r => { set(r, 'gone', undefined); set(r, 'sure', undefined); set(r, 'twin', undefined); };
  for (const r of rows) if ((r.gone || r.old) && listed(r)) { back(r); set(r, 'old', undefined); }
  for (const b of replies) {
    if (b.period !== 'all' || b.discord) continue;
    const scope = rows.filter(r => !r.old && (!b.class || r.class === b.class)), missing = scope.filter(r => !listed(r));
    // Only runs above the last listed one can be judged. The weekly board and the class boards also hold runs that never made this list.
    const last = b.rows.at(-1), beaten = r => b.rows.some(l => (l.name === r.name || l.mates?.includes(r.name)) && order(l, r) <= 0);
    const vanished = missing.filter(r => last && !beaten(r) && (order(r, last) < 0 || twin(r)));
    const fresh = vanished.filter(r => !r.gone).length;
    if (missing.length === scope.length || (fresh > 5 && fresh > scope.length / 2)) { for (const r of missing) if (!r.gone) set(r, 'old', true); continue; }
    for (const r of missing) if (r.gone && !r.sure && !vanished.includes(r)) back(r);
    for (const r of vanished) {
      if (typeof r.gone !== 'number') set(r, 'gone', now);
      if (twin(r)) set(r, 'twin', true);
      else if (now - r.gone >= CONFIRM) set(r, 'sure', true);
    }
  }
  const best = new Map();
  for (const r of rows) if (!r.gone) { const had = best.get(slot(r)); if (!had || order(r, had) < 0) best.set(slot(r), r); }
  for (const r of live) {
    const had = best.get(slot(r));
    if (had && same(had, r)) set(had, 'seen', today);
    else if (!had || order(r, had) < 0) { best.set(slot(r), {...slim(r), seen: today}); changed = true; }
  }
  return {rows: [...best.values(), ...rows.filter(r => r.gone)], changed};
}

const fits = (r, v, monday) => (!v.patch || patchOf(r) === v.patch) && (!v.class || r.class === v.class) && (!v.discord || r.discord) && (v.period !== 'week' || r.date >= monday);
export const confirmedGone = r => !!(r.gone && r.sure && !r.twin);
/** Cheated runs of a view, best first. */
export const shamed = (saved, v, monday) => saved.filter(r => confirmedGone(r) && fits(r, v, monday)).sort(ORDER[v.tab]).map((r, i) => ({...r, rank: i + 1}));

/** The saved runs that belong to a view. `monday` is the first day of the running week. */
export const recall = (saved, v, monday) => saved.filter(r => !r.gone && fits(r, v, monday)).map(r => ({...r, saved: true}));

/** First day of the week the site counts in: Monday, UTC. */
export function mondayOf(ms) { const d = new Date(ms); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }

const parts = v => v.split('.').map(n => parseInt(n, 10) || 0);
/** Newest first; runs without a version go last. */
export function sortPatches(list) {
  return [...new Set(list)].sort((a, b) => {
    if (a === UNTAGGED || b === UNTAGGED) return (a === UNTAGGED) - (b === UNTAGGED);
    const x = parts(a), y = parts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return 0;
  });
}

/** "v1.101.5divine_strength,..." -> [[key, ranks], ...]. The hub digits are left out, as the game's own window does. */
export function talentsOf(text) {
  const m = /^v1\.\d+\.(.*)$/.exec(text || '');
  return m ? m[1].split(',').filter(Boolean).map(t => [t.replace(/^\d+/, ''), parseInt(t, 10) || 0]) : [];
}

export function clock(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), z = n => String(n).padStart(2, '0');
  return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`;
}

/** The hero's own row when it ranks below the listed ones. The public armory knows two cases: solo all-time Runs, and the rating. */
export function ownRow(v, armory, listed) {
  if (!armory || v.period !== 'all' || v.discord || listed.some(r => r.name === armory.name)) return null;
  if (v.tab === 'rating') { const r = armory.ratings?.find(x => x.party === v.party); return r ? {date: '', ...r, name: armory.name} : null; }
  if (v.tab !== 'runs' || v.party !== 1 || v.patch) return null;
  const r = armory.runs?.find(x => x.zone === v.zone && x.difficulty === v.difficulty && (!v.class || x.class === v.class));
  return r ? {...r, name: armory.name, rank: v.class ? r.class_rank : r.rank} : null;
}

/** Board request(s) for a view. A patch over all time also reads the weekly board, which holds newer runs that a player's older best hides. */
export function requests(v) {
  const q = o => new URLSearchParams(Object.entries(o).filter(([, x]) => x !== undefined && x !== '')).toString();
  const discord = v.discord ? 1 : undefined;
  if (v.tab === 'event') return ['/api/v1/event-board?limit=50'];
  if (v.tab === 'rating') return ['/api/v1/ratings?' + q({party: v.party, period: v.period, discord, limit: 50})];
  const board = period => '/api/v1/boards?' + q({
    zone: v.tab === 'torghast' ? 'torghast' : v.zone, difficulty: v.difficulty, class: v.class, party: v.party, period,
    category: v.tab === 'endless' ? 'endless' : undefined, discord, limit: 50});
  return v.patch && v.period === 'all' ? [board('all'), board('week')] : [board(v.period)];
}

// ---------- top 16: the maps that make up a solo rating ----------
const rate = (points, size) => [...points].sort((a, b) => b - a).slice(0, size).reduce((s, p) => s + p, 0);
/** A player's best run per map, and the ones that count, from the public armory record. The site marks the counted runs itself. */
export function top16(a) {
  const best = new Map();
  for (const r of a.runs || []) {
    if (r.points == null) continue;               // Torghast adds nothing to a rating
    const had = best.get(r.zone);
    if (!had || r.points > had.points || (r.points === had.points && r.counted)) best.set(r.zone, {...r, name: a.name});
  }
  const counted = [...best.values()].filter(r => r.counted).sort((x, y) => y.points - x.points || x.rank - y.rank);
  const size = a.counted_zones || 16, solo = a.ratings?.find(x => x.party === 1), sum = rate([...best.values()].map(r => r.points), size);
  return {name: a.name, best, counted, zones: new Set(counted.map(r => r.zone)), size, sum, rating: solo?.points ?? sum, rank: solo?.rank ?? null};
}
/** What matching a run of `b` would add to the rating of `a`: zone -> points, only where it adds something. */
export function gains(a, b) {
  const out = new Map();
  for (const [zone, r] of b.best) {
    if (r.points <= (a.best.get(zone)?.points ?? 0)) continue;
    const add = rate([...[...a.best].filter(([z]) => z !== zone).map(([, x]) => x.points), r.points], a.size) - a.sum;
    if (add > 0) out.set(zone, add);
  }
  return out;
}
/** The fewest runs of `b` that `a` has to match to have the higher rating: {zones, sum, tie}. `tie` is set when
 *  even all of them only draw level, which is so when `b` is at least as good on every counted map. */
export function fewest(a, b) {
  if (a.sum > b.sum) return {zones: [], sum: a.sum, tie: false};
  const all = [...new Set([...a.best.keys(), ...b.best.keys()])], steps = all.length;
  // table[maps counted][runs matched] = best sum so far, with the matched maps as a chain
  const table = Array.from({length: a.size + 1}, () => Array(steps + 1).fill(null));
  table[0][0] = {sum: 0, zone: null, prev: null};
  for (const zone of all) {
    const mine = a.best.get(zone)?.points ?? 0, theirs = b.best.get(zone)?.points ?? 0;
    for (let n = a.size; n > 0; n--) for (let k = steps; k >= 0; k--) {
      const keep = mine ? table[n - 1][k] : null, match = theirs > mine && k ? table[n - 1][k - 1] : null;
      if (keep && !(table[n][k]?.sum >= keep.sum + mine)) table[n][k] = {...keep, sum: keep.sum + mine};
      if (match && !(table[n][k]?.sum >= match.sum + theirs)) table[n][k] = {sum: match.sum + theirs, zone, prev: match};
    }
  }
  const tops = Array.from({length: steps + 1}, (_, k) => table.map(row => row[k]).filter(Boolean).sort((x, y) => y.sum - x.sum)[0]);
  for (const tie of [false, true]) for (const top of tops) {
    if (!top || (tie ? top.sum < b.sum : top.sum <= b.sum)) continue;
    const zones = [];
    for (let at = top; at; at = at.prev) if (at.zone) zones.unshift(at.zone);
    return {zones, sum: top.sum, tie};
  }
}
/** The maps of a comparison, seen from the first player: everybody's counted maps, and those where matching a rival would still help. */
export function compared(players, sort, order) {
  const [a, ...rest] = players, add = rest.map(b => gains(a, b)), most = z => Math.max(0, ...add.map(g => g.get(z) || 0));
  const points = (p, z) => p.best.get(z)?.points ?? 0, theirs = z => Math.max(0, ...rest.map(p => points(p, z)));
  const zones = [...new Set([...players.flatMap(p => [...p.zones]), ...add.flatMap(g => [...g.keys()])])].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  if (sort === 'gain') zones.sort((x, y) => most(y) - most(x) || points(a, y) - points(a, x));
  else if (sort !== 'map') zones.sort((x, y) => a.zones.has(y) - a.zones.has(x) || points(a, y) - points(a, x) || theirs(y) - theirs(x));
  return {zones, add};
}

// ---------- scan of the solo Mythic boards ----------
// One board a second, each again after 10 minutes. `look`: how often an idle page checks the switch.
// "Update all" reads `lanes` boards at a time, and rests a minute afterwards.
export const SCAN = {step: 1000, again: 10 * 60_000, look: 5000, lanes: 8, rest: 60_000, refused: 60 * 60_000, failed: 5 * 60_000};
export const isPaused = (state, now) => state.pause > now && state.pause <= now + SCAN.refused;
/** "Update all" may start: not while the site has refused, and not within a minute of the last one. */
export const canUpdate = (state, now) => !isPaused(state, now) && !(state.force <= now && now - state.force < SCAN.rest);
/** Which board to read now: {zone}, or {wait} in ms. `state`: {off, last, pause, force, seen: {zone: time}}. The one read longest ago comes first. */
export function nextScan(state, zones, now) {
  if (state.off || !zones.length) return {wait: Infinity};
  const at = t => t > now ? 0 : t || 0;           // a clock that was set back must not stop the scan
  const start = Math.max(at(state.last) + SCAN.step, isPaused(state, now) ? state.pause : 0);
  if (now < start) return {wait: start - now};
  const seen = z => at(state.seen?.[z]), zone = zones.reduce((a, b) => seen(b) < seen(a) ? b : a), due = seen(zone) + SCAN.again;
  return now < due ? {wait: due - now} : {zone};
}
export const isScanned = v => v.tab === 'runs' && v.difficulty === 6 && v.party === 1 && !v.class && !v.discord && (v.period === 'all');

// ---------- versions ----------
export const isNewer = (a, b) => { const x = parts(a || '0'), y = parts(b || '0'); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
/** Version and page of the newest release, from GitHub's answer. Anything unexpected counts as no release. */
export function releaseOf(d) {
  const version = /^v?(\d{1,4}(\.\d{1,4}){1,3})$/.exec(d?.tag_name || '')?.[1], url = String(d?.html_url || '');
  return version && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\//.test(url) ? {version, url} : null;
}

// ---------- backup file ----------
const BACKUP = 'azreborn-patch-leaderboard';
export const BOARD_KEY = /^board\|(runs|endless|torghast)\|[a-z0-9_]{1,32}\|[0-6]\|[1-5]$/;
export const toBackup = (stored, version) => ({app: BACKUP, format: 1, version, saved: new Date().toISOString(), boards: Object.fromEntries(Object.entries(stored).filter(([k]) => BOARD_KEY.test(k)))});

const num = x => typeof x === 'number' && Number.isFinite(x), str = (x, n = 80) => typeof x === 'string' && x.length <= n;
const none = (x, ok) => x === undefined || x === null || ok(x), many = (x, ok) => none(x, l => Array.isArray(l) && l.length <= 60 && l.every(ok));
const goodBuild = b => typeof b === 'object' && !Array.isArray(b) && none(b.version, v => /^\d{1,4}(\.\d{1,4}){1,3}$/.test(v)) && none(b.talents, t => str(t, 4000)) && none(b.pending_levels, num)
  && many(b.spells, x => Array.isArray(x) && str(x[0]) && num(x[1])) && many(b.jewels, x => Array.isArray(x) && str(x[0]) && num(x[1]) && none(x[2], num)) && none(b.amulet, x => Array.isArray(x) && str(x[0]) && num(x[1]))
  && many(b.gear, g => g && str(g.name) && none(g.icon, str) && none(g.rarity, num) && none(g.ilvl, num) && none(g.stars, num)) && many(b.sets, s => s && str(s.name) && num(s.pieces));
/** Whether a run from a file has everything the page shows, in the right form. */
export const goodRun = r => !!r && typeof r === 'object' && str(r.name, 32) && r.name.length > 1 && Number.isInteger(r.class) && num(r.time_ms) && num(r.kills) && num(r.level) && typeof r.won === 'boolean'
  && /^\d{4}-\d\d-\d\d$/.test(r.date) && /^\d{4}-\d\d-\d\d$/.test(r.seen) && none(r.floor, num) && none(r.paragon, num) && many(r.mates, x => str(x, 32)) && none(r.build, goodBuild)
  && (r.gone === undefined || r.gone === true || num(r.gone)) && ['sure', 'twin', 'old'].every(k => r[k] === undefined || r[k] === true);
/** Reads the text of a backup file: {boards, runs, broken, version}. Runs in a wrong form are left out and counted. */
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { d = null; }
  if (d?.app !== BACKUP || !d.boards || typeof d.boards !== 'object') throw new Error('This file is not a backup of this extension.');
  if (d.format !== 1) throw new Error('This backup comes from a newer version. Update the extension first.');
  const boards = {};
  let runs = 0, broken = 0;
  for (const [key, list] of Object.entries(d.boards)) {
    if (!BOARD_KEY.test(key) || !Array.isArray(list)) { broken++; continue; }
    boards[key] = list.filter(goodRun);
    runs += boards[key].length; broken += list.length - boards[key].length;
  }
  return {boards, runs, broken, version: str(d.version, 20) ? d.version : ''};
}
const dayOf = ms => ms === true ? '' : new Date(ms).toISOString().slice(0, 10);
/**
 * Adds the runs of a backup to the saved ones of the same board: {rows, added}. The best run per player, class and patch stays.
 * A run only the backup knows is marked `old`: it may have left the site at any time since, so its absence alone proves nothing.
 * The mark goes when the site lists the run. Removals the backup had already noticed are taken over as they are.
 */
export function mergeRuns(mine, theirs, tab) {
  const order = ORDER[tab], id = r => [r.name, r.class, r.time_ms, r.kills, r.date].join('|'), all = mine.map(r => ({...r})), at = new Map(all.map(r => [id(r), r])), had = new Set(at.keys());
  for (const t of theirs) {
    const m = at.get(id(t));
    if (!m) { const r = t.gone ? {...t} : {...t, old: true}; all.push(r); at.set(id(r), r); continue; }
    if (t.gone && m.gone) { if (t.sure) m.sure = true; if (t.twin) m.twin = true; if (num(t.gone)) m.gone = num(m.gone) ? Math.min(m.gone, t.gone) : t.gone; }
    else if (t.gone && dayOf(t.gone) > m.seen) { m.gone = t.gone; if (t.sure) m.sure = true; if (t.twin) m.twin = true; }
    else if (m.gone && !t.gone && t.seen > dayOf(m.gone)) { delete m.gone; delete m.sure; delete m.twin; }
    if (t.seen > m.seen) m.seen = t.seen;
  }
  const best = new Map();
  for (const r of all) if (!r.gone) { const b = best.get(slot(r)); if (!b || order(r, b) < 0) best.set(slot(r), r); }
  const rows = [...best.values(), ...all.filter(r => r.gone)];
  return {rows, added: rows.filter(r => !had.has(id(r))).length};
}
