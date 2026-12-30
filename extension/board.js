import {TABS, DIFFICULTIES, GROUPS, RARITIES, UNTAGGED, patchOf, byPatch, sortPatches, talentsOf, clock, requests, ownRow, boardKey, remember, recall, mondayOf, shamed, confirmedGone, top16, compared, fewest, SCAN, nextScan, canUpdate, isPaused, isScanned, isNewer, releaseOf, BOARD_KEY, toBackup, readBackup, mergeRuns} from './core.js';

const API = document.querySelector('meta[name=board-api]').content;
const REFRESH = 60_000;                         // how often an open, visible page asks again
const ICON = 'https://wow.zamimg.com/images/wow/icons/medium/';
const TIER_COLORS = ['#ffd200', '#fb9b37', '#fb7828', '#f5551e', '#eb3219', '#da0f0f', '#cc1a51'];
const EXPANSIONS = ['Classic', 'The Burning Crusade', 'Wrath of the Lich King', 'Cataclysm'];
const TAB_NAMES = {runs: 'Runs', endless: 'Endless', torghast: 'Torghast', rating: 'Rating', event: 'Event', top16: 'Top 16'};
const TIER_TAGS = ['N', 'H1', 'H2', 'H3', 'H4', 'H5', 'M'];
const MAX_PLAYERS = 4, NAME = /^[A-Za-z][A-Za-z0-9]{2,15}$/;
const $ = id => document.getElementById(id);
if (window !== top) document.documentElement.classList.add('embedded');

/** Small element builder. Text always goes in as text, never as markup. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false));
  return e;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: the page still works */ } },
};
// Two map icons the site names don't exist under that name on the icon host.
const ICON_FIX = {achievement_zone_mounthyjal: 'achievement_zone_cataclysm', achievement_boss_madnessofdeathwing: 'achievment_boss_madnessofdeathwing'};
const picture = (icon, size) => {
  const file = String(icon).toLowerCase(), img = h('img', {src: ICON + encodeURIComponent(ICON_FIX[file] || file) + '.jpg', alt: '', loading: 'lazy'});
  img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
  return h('span', {class: size || 'crop'}, img);
};

// ---------- the view, kept in the address ----------
const int = (x, lo, hi, or) => { const n = Number(x); return x !== null && Number.isInteger(n) && n >= lo && n <= hi ? n : or; };
function readView(search) {
  const q = new URLSearchParams(search), old = q.get('tab');
  return {
    tab: q.get('zone') === 'torghast' ? 'torghast' : q.get('category') === 'endless' ? 'endless' : TABS.includes(old) ? old : 'runs',
    zone: /^[a-z_]{1,32}$/.test(q.get('zone') || '') ? q.get('zone') : 'elwynn',
    difficulty: int(q.get('difficulty'), 0, 6, 0), class: int(q.get('class'), 1, 13, 0), party: int(q.get('party'), 1, 5, 1),
    period: q.get('period') === 'week' ? 'week' : 'all', discord: q.get('discord') === '1', shame: q.get('shame') === '1',
    patch: /^(\d+(\.\d+){1,3}|untagged)$/.test(q.get('patch') || '') ? q.get('patch') : '',
    players: [...new Set((q.get('players') || '').split(',').filter(n => NAME.test(n)))].slice(0, MAX_PLAYERS), sort: ['gain', 'map'].includes(q.get('sort')) ? q.get('sort') : 'best',
  };
}
function writeView() {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(view)) if (k === 'players' || k === 'sort') { if (view.tab === 'top16' && v.length && v !== 'best') q.set(k, String(v)); } else if (v && !(k === 'tab' && v === 'runs') && !(k === 'period' && v === 'all') && !(k === 'party' && v === 1)) q.set(k, v === true ? '1' : v);
  history.replaceState(null, '', q.size ? '?' + q : location.pathname);
  store.set('view', location.search);
}
const view = readView(location.search || store.get('view') || '');
let data = null;                                // {boards, reply} of the view on screen
let game = null;                                // names, icons and colors from the site's public data files
let known = store.get('patches') || [];
const tagged = () => !['rating', 'event', 'top16'].includes(view.tab);
const shaming = () => view.shame && tagged();

// ---------- loading ----------
const cache = new Map();
async function get(path, fresh) {
  const hit = cache.get(path);
  if (hit && !fresh && Date.now() - hit.at < REFRESH) return hit.body;
  const r = await fetch(API + path, {credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000)});
  if (!r.ok) throw Object.assign(new Error('The server answered ' + r.status), {status: r.status});
  const body = await r.json();
  for (const [k, x] of cache) if (Date.now() - x.at > REFRESH) cache.delete(k);
  cache.set(path, {at: Date.now(), body});
  return body;
}
async function loadGame() {
  const names = ['classes', 'zones', 'spells', 'jewelry', 'amulets', 'legends', 'talents'];
  const lists = await Promise.all(names.map(async n => {
    const r = await fetch(`${API}/data/v1/${n}.json`, {credentials: 'omit'});
    if (!r.ok) throw new Error('The server answered ' + r.status);
    const d = await r.json();
    return Array.isArray(d) ? d : Object.values(d).find(Array.isArray);
  }));
  const [classes, zones, spells, jewelry, amulets, legends, talents] = lists, map = (l, k = x => x.key) => new Map(l.map(x => [k(x), x]));
  game = {
    classes: map(classes, c => c.id), 
    // Torghast has a tab of its own and is ranked by floor, so it must not be read as a map of the Runs tab.
    zones: zones.filter(z => z.key !== 'torghast' && z.page >= 1 && z.page <= EXPANSIONS.length).sort((a, b) => a.page - b.page || a.order - b.order),
    spells: map(spells), jewels: map(jewelry), amulets: map([...amulets, ...legends]), talents: map(talents, t => t.class + ' ' + t.key),
    trees: map(talents, t => t.class + ' ' + t.tree),
  };
  if (!game.zones.some(z => z.key === view.zone)) view.zone = game.zones[0].key;
}

// ---------- memory of runs, shared by the site page and the extension's own tab ----------
const box = globalThis.chrome?.storage?.local;
let shameIndex = {};
const locked = work => navigator.locks ? navigator.locks.request('azpf-memory', work) : work();
async function keep(asked, replies) {
  if (!box) return [];
  const key = boardKey(asked), periods = replies.length > 1 ? ['all', 'week'] : [asked.period];
  const fresh = replies.map((r, i) => ({rows: r.rows || [], period: periods[i], class: asked.class, discord: asked.discord}));
  const work = async () => {
    const {rows, changed} = remember((await box.get(key))[key] || [], fresh, asked.tab, new Date().toISOString().slice(0, 10));
    if (changed) await box.set({[key]: rows});
    // Which boards hold cheated runs, so an empty Board of Shame can point to them.
    const count = rows.filter(confirmedGone).length, index = (await box.get('shame-index'))['shame-index'] || {};
    if ((index[key] || 0) !== count) { if (count) index[key] = count; else delete index[key]; await box.set({'shame-index': index}); }
    shameIndex = index;
    if (isScanned(asked)) { const {scan = {}} = await box.get('scan'); scan.seen = {...scan.seen, [asked.zone]: Date.now()}; await box.set({scan}); drawScan(scan); }
    return rows;
  };
  // Two open pages must not overwrite each other's additions.
  try { return await locked(work); } catch (e) { console.warn('Runs could not be saved', e); return []; }
}

let turn = 0, timer = 0, lastLoad = 0;
async function load({fresh = false, quiet = false} = {}) {
  const mine = ++turn;
  clearTimeout(timer);
  if (!quiet) $('board').classList.add('busy');
  try {
    if (!game) await loadGame();
    const asked = {...view, patch: tagged() ? view.patch : ''};
    const top = view.tab === 'top16' ? await loadTop(fresh) : null;
    if (mine !== turn) return;
    if (top) { view.players = top.players.map(p => p.name); writeView(); }
    const replies = top ? [{}] : await Promise.all(requests(asked).map(p => get(p, fresh)));
    if (mine !== turn) return;
    const saved = tagged() ? await keep(asked, replies) : [];
    if (mine !== turn) return;
    data = {boards: replies.map(r => r.rows || []), reply: replies[0], saved, top};
    if (tagged()) learn([...data.boards.flat(), ...saved]);
    lastLoad = Date.now();
    $('live').className = ''; $('live').textContent = 'Live, updated ' + new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
    draw();
  } catch (e) {
    if (mine !== turn) return;
    $('live').className = 'off'; $('live').textContent = 'Could not update';
    if (!quiet || !data) failed(e);
  } finally {
    if (mine === turn) { $('board').classList.remove('busy'); timer = setTimeout(tick, REFRESH); }
  }
}
/** The armory records behind the Top 16 tab, and the rating ladder for names to offer. It starts with your hero, or with the leader. */
async function loadTop(fresh) {
  const ladder = ((await get('/api/v1/ratings?party=1&period=all&limit=50', fresh).catch(() => null))?.rows || []).map(r => r.name), me = String(store.get('me') || '');
  const names = view.players.length ? view.players : [NAME.test(me) ? me : ladder[0]].filter(Boolean);
  const players = await Promise.all(names.map(n => get('/api/v1/armory/' + encodeURIComponent(n), fresh).then(top16, e => ({name: n, error: e}))));
  const broken = players.find(p => p.error && p.error.status !== 404);
  if (broken) throw broken.error;
  // The same player typed twice in different letters is one player.
  return {ladder, players: players.filter((p, i) => players.findIndex(x => x.name.toLowerCase() === p.name.toLowerCase()) === i)};
}
const tick = () => { if (document.visibilityState === 'visible') load({fresh: true, quiet: true}); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad >= REFRESH) load({fresh: true, quiet: true}); });
function learn(rows) {
  const all = sortPatches([...known, ...rows.map(patchOf)]);
  if (all.join() !== known.join()) { known = all; store.set('patches', known); }
}
let soon = 0;
let runDifficulty = view.tab === 'torghast' ? 0 : view.difficulty;
function change(next) {
  // Torghast keeps its own difficulty: it opens on Normal, and the zone boards get theirs back afterwards.
  if (next.tab && next.tab !== view.tab) {
    if (view.tab !== 'torghast') runDifficulty = view.difficulty;
    if (next.tab === 'torghast') next.difficulty = 0; else if (view.tab === 'torghast') next.difficulty = runDifficulty;
  }
  Object.assign(view, next);
  hideCard(); writeView(); drawFilters();
  $('board').classList.add('busy'); turn++;
  clearTimeout(soon); soon = setTimeout(load, 140);   // holding an arrow asks once, not once per step
}

// ---------- filters ----------
let menu = null;
function closeMenu(focus) { if (!menu) return; const b = menu.button; menu.box.remove(); menu = null; b.setAttribute('aria-expanded', 'false'); if (focus) b.focus(); }
function openMenu(button, options, value, choose) {
  const same = menu?.button === button;
  closeMenu();
  if (same) return;
  const box = h('div', {class: 'menu', role: 'listbox'});
  let group;
  for (const o of options()) {
    if (o.group && o.group !== group) box.append(h('p', {}, group = o.group));
    box.append(h('button', {type: 'button', role: 'option', 'aria-selected': String(o.value === value), style: o.color ? {'--c': o.color} : {},
      onclick: () => { closeMenu(true); choose(o.value); }}, o.icon ? picture(o.icon) : null, o.label));
  }
  const r = button.getBoundingClientRect();
  Object.assign(box.style, {left: r.left + scrollX + 'px', top: r.bottom + scrollY + 2 + 'px', minWidth: r.width + 'px'});
  document.body.append(box);
  menu = {box, button};
  button.setAttribute('aria-expanded', 'true');
  (box.querySelector('[aria-selected=true]') || box.querySelector('button'))?.focus();
}
document.addEventListener('pointerdown', e => { if (menu && !menu.box.contains(e.target) && !menu.button.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => {
  if (!menu) return;
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); return; }
  const list = [...menu.box.querySelectorAll('button')], at = list.indexOf(document.activeElement);
  const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1}[e.key];
  if (to !== undefined) { e.preventDefault(); list[(to + list.length) % list.length].focus(); }
});

function picker(label, key, options, {cls = '', set = v => change({[key]: v}), value = view[key], extra, before} = {}) {
  const list = options(), at = list.findIndex(o => o.value === value), cur = list[at] || {label: String(value)};
  const step = d => { const l = options(), i = l.findIndex(o => o.value === value); set(l[(i + d + l.length) % l.length].value); };
  const main = h('button', {type: 'button', class: 'hex value', 'data-key': key, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': `${label}: ${cur.label}`,
    onclick: async () => { if (before) await before(); openMenu(main, options, value, set); }}, cur.icon ? picture(cur.icon) : null, h('b', cur.color ? {style: {color: cur.color}} : {}, cur.short || cur.label), h('i'));
  return h('div', {class: `pick ${key} ${cls}`}, h('span', {}, label), h('div', {},
    h('button', {type: 'button', class: 'hex step back', 'data-key': key + '-', 'aria-label': 'Previous ' + label.toLowerCase(), disabled: list.length < 2, onclick: () => step(-1)}), main,
    h('button', {type: 'button', class: 'hex step next', 'data-key': key + '+', 'aria-label': 'Next ' + label.toLowerCase(), disabled: list.length < 2, onclick: () => step(1)})), extra);
}
const patchLabel = p => p === UNTAGGED ? 'No version' : p;
const patchOptions = () => [{value: '', label: 'All patches'}, ...sortPatches(view.patch ? [...known, view.patch] : known).map(p => ({value: p, label: patchLabel(p)}))];

function drawFilters() {
  const focus = document.activeElement?.dataset?.key;
  $('tabs').replaceChildren(...TABS.map(t => h('button', {type: 'button', class: 'hex', role: 'tab', 'data-key': 'tab-' + t, 'aria-selected': String(view.tab === t), onclick: () => change({tab: t})}, TAB_NAMES[t])));
  const cls = [[0, 'All'], ...(game ? [...game.classes.values()].map(c => [c.id, c.name, c.key]) : [])];
  $('classes').replaceChildren(...cls.map(([id, name, key]) => h('button', {type: 'button', class: 'hex', role: 'radio', 'data-key': 'class-' + id, 'aria-checked': String(view.class === id), 'aria-label': id ? name : 'All classes', title: id ? name : 'All classes', onclick: () => change({class: id})}, id ? picture('classicon_' + key) : 'All')));
  $('classes').hidden = !tagged();
  $('shame').hidden = !tagged();
  $('shame').setAttribute('aria-pressed', String(shaming()));
  $('shame').textContent = shaming() ? 'Back to the boards' : 'Board of Shame';
  document.querySelector('.window').classList.toggle('shame', shaming());
  document.querySelector('h1').textContent = shaming() ? 'Board of Shame' : 'Leaderboards';
  document.querySelector('.classes').hidden = $('filters').hidden = view.tab === 'event' || view.tab === 'top16';
  $('who').hidden = view.tab !== 'top16';
  $('event').hidden = view.tab !== 'event';
  $('discord').checked = view.discord;
  const f = [];
  if (view.tab === 'event') return;
  if (view.tab === 'top16') { drawPlayers(); if (focus && !menu) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({preventScroll: true}); return; }
  if (view.tab === 'torghast') f.push(h('div', {class: 'pick zone'}, h('span', {}, 'Zone'), h('div', {class: 'fixed'}, 'Torghast, Tower of the Damned')));
  if (view.tab === 'runs' || view.tab === 'endless') f.push(picker('Zone', 'zone', () => (game?.zones || []).map(z => ({value: z.key, label: z.name, icon: z.icon, group: EXPANSIONS[z.page - 1]}))));
  if (tagged()) {
    f.push(picker('Difficulty', 'difficulty', () => DIFFICULTIES.map((d, i) => ({value: i, label: d, short: d.toUpperCase(), color: TIER_COLORS[i]})), {
      extra: h('div', {class: 'pips'}, DIFFICULTIES.map((d, i) => h('button', {type: 'button', title: d, 'aria-label': d, 'aria-current': String(i === view.difficulty), style: {'--c': TIER_COLORS[i]}, onclick: () => change({difficulty: i})})))}));
  }
  {
    f.push(picker('Group', 'party', () => GROUPS.map((g, i) => ({value: i + 1, label: g}))));
    if (tagged()) f.push(picker('Patch', 'patch', patchOptions, {before: async () => {
      // The newest patch may only be on the weekly board so far, so look there before listing.
      try { for (const p of requests({...view, period: 'week'})) learn((await get(p)).rows || []); } catch { /* the known list still opens */ }
    }}));
    f.push(h('div', {class: 'pick period'}, h('span', {}, 'Period'), h('div', {role: 'radiogroup', 'aria-label': 'Period'}, [['all', 'All time'], ['week', 'This week']].map(([v, l]) =>
      h('button', {type: 'button', class: 'hex', role: 'radio', 'data-key': 'period-' + v, 'aria-checked': String(view.period === v), onclick: () => change({period: v})}, l)))));
  }
  $('filters').className = view.tab;
  $('filters').replaceChildren(...f);
  if (focus && !menu) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({preventScroll: true});
}

/** The players of the Top 16 tab. The first one is the one the others are compared with. */
const setPlayers = players => change({tab: 'top16', players: players.slice(0, MAX_PLAYERS)});
function drawPlayers() {
  const picked = view.players, has = n => picked.some(p => p.toLowerCase() === n.toLowerCase()), missing = n => data?.top?.players.some(p => p.error && p.name === n), ladder = data?.top?.ladder || [], me = String(store.get('me') || '');
  const offer = picked.length < MAX_PLAYERS ? [...(NAME.test(me) ? [me] : []), ...ladder.slice(0, 5)].filter((n, i, l) => !has(n) && l.findIndex(x => x.toLowerCase() === n.toLowerCase()) === i).slice(0, 3) : [];
  $('picked').replaceChildren(...picked.map((n, i) => h('span', {class: `chip${i ? '' : ' first'}${missing(n) ? ' none' : ''}`},
    h('button', {type: 'button', 'data-key': 'player-' + n, title: i ? 'Compare the others with this player' : 'The others are compared with this player', onclick: () => { if (i) setPlayers([n, ...picked.filter(p => p !== n)]); }}, n),
    picked.length > 1 ? h('button', {type: 'button', 'aria-label': 'Remove ' + n, title: 'Remove', onclick: () => setPlayers(picked.filter(p => p !== n))}, '×') : null)),
    ...offer.map(n => h('button', {type: 'button', class: 'quick', 'data-key': 'quick-' + n, onclick: () => setPlayers([...picked, n])}, '+ ' + n)));
  $('names').replaceChildren(...ladder.filter(n => !has(n)).map(n => h('option', {value: n})));
  $('add').querySelector('button').disabled = $('add-name').disabled = picked.length >= MAX_PLAYERS;
  $('sort').replaceChildren(...(picked.length > 1 ? [picker('Sort', 'sort', () => [{value: 'best', label: 'Best maps first'}, {value: 'gain', label: 'Biggest gain first'}, {value: 'map', label: 'Map order'}])] : []));
}

// ---------- rows ----------
const cell = (cls, ...kids) => h('span', {class: cls}, ...kids);
const classOf = r => game.classes.get(r.class) || {name: 'Hero', color: '#cccccc', key: ''};
const isMe = r => r.me || (myName && r.name.toLowerCase() === myName);
let myName = String(store.get('me') || '').toLowerCase();
const icon = (name, border, count) => { const e = picture(name || 'inv_misc_questionmark', 'ico'); if (border) e.style.setProperty('--b', border); if (count) e.append(h('b', {}, String(count))); return e; };
const RARITY_BY_NAME = Object.fromEntries(RARITIES.map(([n, c]) => [n.toLowerCase(), c]));
const amuletColor = a => a?.spell ? RARITY_BY_NAME.legendary : RARITY_BY_NAME[a?.rarity] || RARITIES[0][1];

function points(row) {
  const cls = classOf(row).key, sum = [0, 0, 0];
  for (const [k, n] of talentsOf(row.build?.talents)) { const t = game.talents.get(cls + ' ' + k); if (t) sum[t.tree] += n; }
  return sum;
}
function buildCell(row) {
  const b = row.build;
  if (!b) return cell('build dim', '-');
  const am = b.amulet && game.amulets.get(b.amulet[0]);
  return cell('build',
    (b.spells || []).map(([k, n]) => icon(game.spells.get(k)?.icon, null, n)), cell('gap'),
    b.amulet ? icon(am?.icon, amuletColor(am), b.amulet[1] > 1 ? b.amulet[1] : 0) : null,
    (b.jewels || []).map(([k, tier]) => icon(game.jewels.get(k)?.icon, RARITIES[tier]?.[1])),
    cell('points', points(row).join('/')));
}
const nameCell = (r, color) => h('span', {class: 'name', style: {color}}, r.name, isMe(r) ? h('em', {}, ' (you)') : null);
const place = n => n > 100 ? '100+' : String(n);   // the armory counts places up to 100 and gives 101 for everything below
const rankCell = r => cell('rank' + (r.own && r.rank > 100 ? ' long' : ''), r.own ? place(r.rank) : String(r.rank));
const discord = r => r.discord ? h('img', {src: 'discord.svg', width: 20, height: 20, alt: 'Discord linked', title: 'Linked Discord'}) : cell('');

const runColumns = [
  ['#', 'c', rankCell], ['', '', discord], ['', '', r => picture('classicon_' + classOf(r).key)], ['Player', '', r => nameCell(r, classOf(r).color)],
  ['Time', 'n', r => cell('n', clock(r.time_ms))], ['Result', '', r => cell(r.won ? 'won' : 'fell', r.won ? 'Victory' : 'Fell')], ['Kills', 'n', r => cell('n', String(r.kills))],
  ['Lvl', 'n', r => cell('n', String(r.level))], ['Paragon', 'n asis', r => cell('n dim', r.paragon == null ? '-' : String(r.paragon))], ['Build', '', buildCell], ['Patch', 'n', r => cell('n ver', r.saved ? h('b', {title: 'Saved by this browser'}, '* ') : null, patchLabel(patchOf(r)))]];
const COLUMNS = {
  runs: runColumns, endless: runColumns,
  torghast: runColumns.map(c => c[0] === 'Result' ? ['Floor', '', r => cell('', String(r.floor ?? '-'))] : c),
  rating: [['#', 'c', rankCell], ['', '', discord], ['Player', '', r => nameCell(r, '#ffffff')], ['Rating', 'n', r => cell('n gold', String(r.points))], ['Won', 'n', r => cell('n', `${r.wins}/${r.cells}`)],
    ['Best tier', '', r => h('span', {class: 'tier', style: {color: TIER_COLORS[r.best_tier] || '#fff'}}, DIFFICULTIES[r.best_tier] || '-')],
    ...DIFFICULTIES.map((d, i) => [d.replace('Heroic ', ''), i && i < 6 ? 'n sub' : 'n', r => { const p = r.tiers?.[i]?.[0]; return h('span', {class: p ? 'n' : 'n dim', style: p ? {color: TIER_COLORS[i]} : {}}, p ? String(p) : '-'); }, TIER_COLORS[i]]), ['Date', 'n', r => cell('n date', r.date)]],
  event: [['#', 'c', rankCell], ['', '', () => cell('')], ['Player', '', r => nameCell(r, '#ffffff')], ['Marks', 'n asis', r => cell('n gold', String(r.marks))]],
};

function shown() {
  if (!data) return [];
  if (shaming()) return shamed(data.saved, view, mondayOf(Date.now()));
  return tagged() && view.patch ? byPatch([...data.boards, recall(data.saved, view, mondayOf(Date.now()))], view.patch, view.tab) : data.boards[0];
}
let rowsNow = [];
function draw() {
  if (view.tab === 'top16') return drawTop();
  drawFilters();
  const cols = COLUMNS[view.tab], scroll = $('rows').scrollTop, sameView = $('board').dataset.view === location.search;
  $('board').dataset.tab = view.tab; $('board').dataset.view = location.search; delete $('board').dataset.n;
  // Every heading has its own column, so the shared "Heroic" heading of the rating can lie over five of them.
  const heads = cols.map(([t, c, , color], i) => h('span', {class: c, style: {'grid-area': `1 / ${i + 1}`, ...(color ? {color} : {})}}, view.tab === 'event' && t === 'Marks' ? data.reply.currency?.en || t : t));
  if (view.tab === 'rating') { const at = cols.findIndex(c => c[0] === 'I') + 1; heads.push(h('span', {class: 'over', style: {'grid-area': `1 / ${at} / 2 / ${at + 5}`}}, 'Heroic')); }
  $('head').replaceChildren(h('div', {class: 'line'}, heads));
  if (view.tab === 'event') {
    const e = data.reply, what = e.currency?.en || 'marks';
    $('event').querySelector('h2').textContent = e.event ? `Ranking: ${e.name?.en || e.event} ${e.edition.slice(0, 4)}` : 'No holiday has run yet.';
    $('event').querySelector('p').textContent = e.event ? `Most ${what} collected${e.active ? ' so far' : ''}.` : '';
  }
  rowsNow = shown();
  $('rows').replaceChildren(...(rowsNow.length ? rowsNow.map((r, i) => line(r, i, cols))
    : shaming() ? [shameEmpty()] : [h('div', {class: 'empty'}, view.patch && tagged() ? `No ${patchLabel(view.patch)} run is on this board, or saved from it.` : 'Nobody on this board yet.', view.patch && tagged() ? h('button', {type: 'button', class: 'hex', onclick: () => change({patch: ''})}, 'Show all patches') : null)]));
  $('rows').scrollTop = sameView ? scroll : 0;
  const found = shaming() ? null : ownRow(view, armory, rowsNow), own = found && {...found, own: true};
  $('mine').hidden = !own;
  $('mine').replaceChildren(...(own ? [h('p', {}, 'YOUR BEST'), line(own, rowsNow.length, cols)] : []));
  if (own) rowsNow = [...rowsNow, own];
  hideCard();
  note(rowsNow.length - (own ? 1 : 0));
}
const line = (r, i, cols) => h('a', {class: `line${r.rank <= 3 ? ' top' + r.rank : ''}${isMe(r) ? ' you' : ''}`, 'data-i': i, href: 'https://azreborn.com/armory/' + encodeURIComponent(r.name), target: '_blank', rel: 'noopener', 'aria-label': `Place ${r.rank}, ${r.name}, open ${view.tab === 'rating' ? 'top 16 maps' : 'armory'}`,
  onclick: view.tab === 'rating' ? e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); setPlayers([r.name]); } : null}, cols.map(c => c[2](r)));

// ---------- top 16 maps ----------
const zoneOf = key => game.zones.find(z => z.key === key) || {key, name: key, icon: 'inv_misc_map_01'};
const mapCell = z => h('span', {class: 'map'}, picture(z.icon), h('span', {class: 'name'}, z.name));
const tier = (r, names) => h('span', {class: 'tier', title: DIFFICULTIES[r.difficulty], style: {color: TIER_COLORS[r.difficulty]}}, names[r.difficulty]);
/** A map row leads to the board of that map, on the difficulty of the run. */
function mapLine(zone, r, kids, i) {
  const to = {zone, difficulty: r.difficulty, class: 0, party: 1, patch: '', period: 'all', discord: false, shame: false};
  return h('a', {class: 'line', 'data-i': i, href: `?zone=${zone}&difficulty=${r.difficulty}`, 'aria-label': `${zoneOf(zone).name}, open its board`, onclick: e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); change({tab: 'runs'}); change(to); }}, kids);
}
const timeCell = r => h('span', {class: r.won ? 'n' : 'n fell', title: r.won ? null : 'Fell: a loss scores a part of the points'}, clock(r.time_ms));
const say = (...kids) => h('p', {class: 'say'}, ...kids);
const mapsText = zones => zones.length === 1 ? zoneOf(zones[0]).name : `${zones.length} maps${zones.length <= 6 ? ' (' + zones.map(z => zoneOf(z).name).join(', ') + ')' : ''}`;
function passLine(a, b) {
  const f = fewest(a, b), gap = a.sum - b.sum;
  if (gap > 0) return say(`${a.name} is ${gap} ahead of ${b.name}.`);
  const now = gap ? `${a.name} is ${-gap} behind ${b.name}.` : `${a.name} is level with ${b.name}.`;
  return f.zones.length ? h('p', {class: 'say', title: f.zones.map(z => zoneOf(z).name).join(', ')}, `${now} Fewest maps to ${f.tie ? 'draw level' : 'pass'}: match their run on ${mapsText(f.zones)}, for ${f.sum}.`) : say(now);
}
function drawTop() {
  drawFilters();
  if (!data?.top) return;
  const all = data.top.players, good = all.filter(p => !p.error), [a] = good, board = $('board'), scroll = $('rows').scrollTop, sameView = board.dataset.view === location.search;
  board.dataset.tab = 'top16'; board.dataset.view = location.search;
  if (good.length > 1) { board.dataset.n = good.length; board.style.setProperty('--n', good.length); } else delete board.dataset.n;
  rowsNow = [];
  const say404 = all.filter(p => p.error).map(p => say(h('span', {class: 'fell'}, `No player named ${p.name} on azreborn.com.`)));
  let head = [], lines = [], below = [];
  if (good.length === 1) {
    rowsNow = a.counted;
    head = [['#', 'c'], ['', ''], ['Map', ''], ['Points', 'n'], ['Tier', ''], ['Time', 'n'], ['Place', 'n'], ['Build', ''], ['Patch', 'n']].map(([t, c]) => cell(c, t));
    lines = a.counted.map((r, i) => mapLine(r.zone, r, [cell('rank', String(i + 1)), picture('classicon_' + classOf(r).key), mapCell(zoneOf(r.zone)), cell('n gold', String(r.points)), tier(r, DIFFICULTIES), timeCell(r),
      cell('n' + (r.rank === 1 ? ' gold' : ''), place(r.rank), h('span', {class: 'dim'}, ` of ${r.field}`)), buildCell(r), cell('n ver', patchLabel(patchOf(r)))], i));
    if (a.counted.length) below = [say(h('b', {class: 'gold'}, `${a.name}: rating ${a.rating}`), a.rank ? `, place ${place(a.rank)}. ` : '. ', a.counted.length < a.size ? `Only ${a.counted.length} of ${a.size} maps so far, so every new map adds points. ` : `Another map counts from ${a.counted.at(-1).points + 1} points. `,
      h('a', {href: 'https://azreborn.com/armory/' + encodeURIComponent(a.name), target: '_blank', rel: 'noopener'}, 'Armory'))];
  } else if (good.length) {
    const {zones, add} = compared(good, view.sort, game.zones.map(z => z.key));
    head = [cell('', 'Map'), ...good.map(p => cell('run', h('span', {class: 'name', style: {color: '#fff'}}, p.name), h('span', {class: 'gold'}, String(p.rating)), p.rank ? h('span', {class: 'dim'}, '#' + place(p.rank)) : null))];
    lines = zones.map(z => {
      const runs = good.map(p => p.best.get(z)), most = Math.max(...runs.map(r => r?.points ?? 0));
      return mapLine(z, runs.find(r => r?.points === most), [mapCell(zoneOf(z)), ...runs.map((r, i) => {
        if (!r) return cell('run off', cell(''), cell('', '-'));
        const plus = i ? add[i - 1].get(z) : 0;
        return h('span', {class: 'run' + (good[i].zones.has(z) ? '' : ' off'), 'data-i': rowsNow.push(r) - 1}, picture('classicon_' + classOf(r).key), tier(r, TIER_TAGS), timeCell(r), cell('n' + (r.points === most ? ' gold' : ''), String(r.points)), cell('n dim', '#' + place(r.rank)), plus ? cell('up', '+' + plus) : null);
      })]);
    });
    below = good.slice(1).map(b => passLine(a, b));
  }
  $('head').replaceChildren(h('div', {class: 'line'}, head));
  $('rows').replaceChildren(...(lines.length ? lines : [h('div', {class: 'empty'}, a ? `${a.name} has no solo run that counts for the rating yet.` : 'Type a player name above to see their top 16 maps.')]));
  $('rows').scrollTop = sameView ? scroll : 0;
  $('mine').replaceChildren(...say404, ...below);
  $('mine').hidden = !(say404.length + below.length);
  hideCard();
  note(0);
}
function shameEmpty() {
  const spots = Object.entries(shameIndex).sort((a, b) => b[1] - a[1]).slice(0, 12).flatMap(([key, n]) => {
    const [, tab, zone, difficulty, party] = key.split('|'), z = game.zones.find(x => x.key === zone);
    if (key === boardKey(view) || !(z || tab === 'torghast')) return [];
    const label = `${tab === 'torghast' ? 'Torghast' : z.name}${tab === 'endless' ? ' Endless' : ''}, ${DIFFICULTIES[difficulty]}${party > 1 ? ', ' + GROUPS[party - 1] : ''} (${n})`;
    // The tab goes first and alone, because changing it also swaps the difficulty.
    return [h('button', {type: 'button', class: 'hex', onclick: () => { if (view.tab !== tab) change({tab}); change({...(z ? {zone} : {}), difficulty: Number(difficulty), party: Number(party), class: 0, patch: '', period: 'all', discord: false}); }}, label)];
  });
  return h('div', {class: 'empty'}, 'No cheated run on this board so far.', h('br'), spots.length ? 'This browser noticed some here:' : 'They are only noticed on boards you opened before the site removed them.', spots.length ? h('div', {class: 'links'}, spots) : null);
}
function note(n) {
  const kept = rowsNow.filter(r => r.saved).length;
  $('note').textContent = shaming() ? 'Cheated runs: they ranked here until they were removed from the site.'
    : view.tab === 'top16' ? (data.top.players.filter(p => !p.error).length > 1 ? `Each run: tier, time (red: a loss), points, place. Grey runs don't count for that player. Green is what matching the run adds to ${data.top.players.find(p => !p.error).name}'s rating.` : 'The maps that make up a solo rating, live from the armory. Hover a map for the build, click it for its board.')
    : view.tab === 'rating' ? 'Click a player for their top 16 maps. A rating adds up runs from many patches, so it has no patch filter.'
    : view.tab === 'event' ? 'Event ranks carry no patch, so they have no patch filter.'
    : view.patch ? `${n} ${n === 1 ? 'run' : 'runs'} from ${patchLabel(view.patch)}: ${n - kept} on the site's top 50 now, ${kept} saved earlier by this browser (*). Pick a class to see more.`
    : 'Top 50 runs. Hover a run for its build, click it for the armory. Runs you see here are saved for the patch filter.';
}
function failed(e) {
  $('rows').replaceChildren(h('div', {class: 'empty'}, 'The board could not be loaded.', h('br'), String(e?.message || e), h('button', {type: 'button', class: 'hex', onclick: () => load({fresh: true})}, 'Try again')));
  rowsNow = []; $('mine').hidden = true; hideCard();
}

// ---------- build card ----------
let over = null, shift = false, mouse = [0, 0];
function hideCard() { over = null; $('card').hidden = true; }
const item = (img, name, color, right) => h('li', {}, picture(img || 'inv_misc_questionmark'), h('span', {style: {color: color || '#fff'}}, name), right ? h('span', {class: 'right'}, right) : null);
const list = (title, items) => items.length ? [h('h3', {}, title), h('ul', {}, items)] : [];
// A set is saved once per bonus it reached (4 pieces, 6 pieces): show it once, with the most pieces.
const fullSets = sets => [...(sets || []).reduce((m, s) => m.get(s.name)?.pieces >= s.pieces ? m : m.set(s.name, s), new Map()).values()];
function drawCard() {
  const r = rowsNow[over];
  if (!r || view.tab === 'rating' || view.tab === 'event') return hideCard();
  const b = r.build, cls = classOf(r), card = $('card');
  const head = [h('h2', {style: {color: cls.color}}, r.name), h('p', {class: 'dim'}, `${cls.name}, patch ${patchLabel(patchOf(r))}${r.date ? ', ' + r.date : ''}`), view.tab === 'top16' ? h('p', {}, `${zoneOf(r.zone).name}, ${DIFFICULTIES[r.difficulty]}: ${clock(r.time_ms)}${r.won ? '' : ' (fell)'}, ${r.points} points${r.counted ? '' : ', not counted'}`) : null, r.mates?.length ? h('p', {class: 'dim'}, 'Played with ' + r.mates.join(', ')) : null,
    r.gone ? h('p', {class: 'fell'}, `Cheated run, removed from the site. Last listed ${r.seen}`) : r.saved ? h('p', {class: 'gold'}, `Saved run, last on the site ${r.seen}`) : null];
  if (!b) card.replaceChildren(...head.filter(Boolean), h('p', {class: 'hint'}, 'No build was saved for this run.'));
  else {
    const trees = [0, 1, 2].map(t => ({name: game.trees.get(cls.key + ' ' + t)?.tree_name || 'Tree ' + (t + 1), got: []}));
    for (const [k, n] of talentsOf(b.talents)) { const t = game.talents.get(cls.key + ' ' + k); if (t) trees[t.tree].got.push([t, n]); }
    const talents = t => t.got.map(([x, n]) => item(x.icon, x.name, '#fff', `${n}/${x.ranks}`)), total = t => t.got.reduce((s, [, n]) => s + n, 0);
    const am = b.amulet && game.amulets.get(b.amulet[0]);
    const cols = shift ? trees.map(t => h('div', {}, h('h3', {}, `${t.name} (${total(t)})`), h('ul', {}, talents(t)))) : [
      h('div', {}, list('Spells', (b.spells || []).map(([k, n]) => { const s = game.spells.get(k); return item(s?.icon, s?.name || k, '#fff', 'Rank ' + n); })),
        list('Jewelry', [...(b.amulet ? [item(am?.icon, am?.name || b.amulet[0], amuletColor(am), 'Rank ' + b.amulet[1])] : []),
          ...(b.jewels || []).map(([k, tier, n]) => { const j = game.jewels.get(k); return item(j?.icon, j?.name || k, RARITIES[tier]?.[1], n > 1 ? `Picked ${n}x` : ''); })])),
      h('div', {}, h('h3', {}, 'Talents'), h('ul', {}, trees.map(t => h('li', {}, h('span', {}, t.name), h('span', {class: 'right'}, String(total(t)))))),
        list('Gear', (b.gear || []).map(g => item(g.icon, g.name, RARITIES[g.rarity]?.[1], `${g.ilvl}${g.stars ? ' ' + '★'.repeat(Math.min(g.stars, 10)) : ''}`))),
        list('Sets', fullSets(b.sets).map(s => h('li', {}, h('span', {}, s.name), h('span', {class: 'right'}, s.pieces + ' pieces')))))];
    card.replaceChildren(...head.filter(Boolean), h('div', {class: 'cols'}, cols), h('p', {class: 'hint'}, [b.pending_levels ? `${b.pending_levels} unspent level-ups. ` : '', shift ? (view.tab === 'top16' ? 'Click for the board of this map.' : 'Click for the armory.') : 'Hold Shift for every talent.']));
  }
  card.hidden = false;
  const w = card.offsetWidth, t = card.offsetHeight, x = mouse[0] + 18, y = mouse[1] + 18;
  card.style.left = Math.max(8, x + w > innerWidth - 8 ? mouse[0] - w - 14 : x) + 'px';
  card.style.top = Math.max(8, Math.min(y, innerHeight - t - 8)) + 'px';
}
for (const id of ['rows', 'mine']) $(id).addEventListener('mousemove', e => {
  mouse = [e.clientX, e.clientY];
  const line = e.target.closest?.('[data-i]'), i = line ? Number(line.dataset.i) : null;
  if (i === null) return hideCard();
  shift = e.shiftKey; over = i; drawCard();
});
for (const id of ['rows', 'mine']) $(id).addEventListener('mouseleave', hideCard);
$('rows').addEventListener('scroll', hideCard);
for (const type of ['keydown', 'keyup']) addEventListener(type, e => { if (e.key === 'Shift' && over !== null && shift !== (type === 'keydown')) { shift = type === 'keydown'; drawCard(); } });

$('shame').addEventListener('click', () => change({shame: !view.shame}));
$('discord').addEventListener('change', e => change({discord: e.target.checked}));
$('me').value = store.get('me') || '';
let armory = null, typing = 0;
// Not while another view loads: that one draws itself, and the data on hand belongs to the old one.
const redraw = () => { if (data && game && !menu && !$('board').classList.contains('busy')) draw(); };
$('add').addEventListener('submit', e => {
  e.preventDefault();
  const n = $('add-name').value.trim();
  if (!NAME.test(n)) return $('add-name').focus();
  $('add-name').value = '';
  if (!view.players.some(p => p.toLowerCase() === n.toLowerCase())) setPlayers([...view.players, n]);
});
/** The hero's public armory record, for the "Your best" row. An unknown name just means no such row. */
async function loadArmory() {
  const name = String(store.get('me') || '');
  armory = null;
  if (/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(name)) try { const a = await get('/api/v1/armory/' + encodeURIComponent(name)); if (name === store.get('me')) armory = a; } catch { /* no record */ }
  redraw();
}
$('me').addEventListener('input', e => { const v = e.target.value.trim(); store.set('me', v); myName = v.toLowerCase(); armory = null; redraw(); clearTimeout(typing); typing = setTimeout(loadArmory, 700); });
// ---------- Mythic scan ----------
// While a page is open it reads the solo Mythic boards one by one, so runs are saved and removals noticed without opening each map.
// The pace is kept in the shared storage: several open pages together read no faster than one.
const scanZones = () => game.zones.map(z => z.key).filter(k => k !== 'rainbow_road');   // the kart track has no Mythic runs
const editScan = fn => locked(async () => { const {scan = {}} = await box.get('scan'), was = JSON.stringify(scan), out = fn(scan); if (JSON.stringify(scan) !== was) await box.set({scan}); drawScan(scan); return out; });
function drawScan(s) {
  if (!game) return;
  const now = Date.now(), zones = scanZones(), done = zones.filter(z => now - (s.seen?.[z] || 0) < 2 * SCAN.again).length;
  $('scan').checked = !s.off;
  const paused = isPaused(s, now), rest = !canUpdate(s, now), button = $('scan-now');
  $('scan-state').textContent = paused ? 'paused' : s.off ? 'off' : `${done}/${zones.length}`;
  button.disabled = !!round || rest;
  button.textContent = round ? `Updating ${round.done}/${round.all}` : rest && !paused ? 'Updated' : 'Update all';
  button.title = round ? '' : paused ? 'Paused until ' + new Date(s.pause).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) : rest ? 'Ready again a minute after the last update' : `Reads all ${zones.length} solo Mythic boards now`;
  $('scan-box').title = `Reads the solo Mythic boards while this page is open: one a second, each again after ${SCAN.again / 60_000} minutes. It pauses for an hour when the site refuses.`;
  $('scan-box').hidden = $('scan-now').hidden = false;
}
let scanTimer = 0, round = null;                 // round: the progress of a running "Update all"
async function scan() {
  clearTimeout(scanTimer);
  let wait = 0;                                 // after a read, nextScan says how much of the second is left
  try {
    const next = game ? await editScan(s => { const n = nextScan(s, scanZones(), Date.now()); if (n.zone) { s.last = Date.now(); s.seen = {...s.seen, [n.zone]: s.last}; } return n; }) : {wait: 1000};
    if (next.zone) await scanBoard(next.zone); else wait = next.wait;
  } catch (e) { console.warn('The scan could not go on', e); wait = SCAN.look; }
  scanTimer = setTimeout(scan, Math.max(50, Math.min(wait, SCAN.look)));   // looks again now and then, in case another page changed the switch
}
async function scanBoard(zone) {
  const asked = {tab: 'runs', zone, difficulty: 6, class: 0, party: 1, period: 'all', discord: false, patch: ''}, before = JSON.stringify(shameIndex);
  let reply;
  try { reply = await get(requests(asked)[0], true); } catch (e) {
    const refused = e.status === 403 || e.status === 429, unknown = e.status >= 400 && e.status < 500 && !refused;
    await editScan(s => { s.pause = Date.now() + (refused ? SCAN.refused : SCAN.failed); if (!unknown) delete s.seen?.[zone]; });   // read it again after the pause
    return unknown;
  }
  const saved = await keep(asked, [reply]);
  learn(saved);
  if (shaming() && JSON.stringify(shameIndex) !== before) redraw();
  return true;
}
/** Reads every board right away, several at a time. One refusal or failure ends the round. */
async function updateAll() {
  const zones = scanZones(), start = Date.now();
  // All boards count as read from here on, so the slow scan leaves them alone; the ones not reached are handed back at the end.
  if (round || !await editScan(s => { if (!canUpdate(s, start)) return false; s.force = s.last = start; s.seen = Object.fromEntries(zones.map(z => [z, start])); return true; })) return;
  round = {done: 0, all: zones.length};
  const queue = [...zones];
  let going = true;
  try {
    await Promise.all(Array.from({length: SCAN.lanes}, async () => {
      while (going && queue.length) { if (await scanBoard(queue.shift())) round.done++; else going = false; }
    }));
  } finally {
    round = null;
    await editScan(s => { for (const z of queue) delete s.seen[z]; });
  }
  load({fresh: !isScanned(view), quiet: true});   // the board on screen too; a Mythic one was just read
}
$('scan-now').addEventListener('click', updateAll);
$('scan').addEventListener('change', async e => { const off = !e.target.checked; await editScan(s => { s.off = off; }); scan(); });
// ---------- updates ----------
// By its number the repository is found even after a rename.
const RELEASE = 'https://api.github.com/repositories/1517998619/releases/latest', DAY = 24 * 60 * 60_000;
/** Asks GitHub for the newest release, at most once a day. */
async function newestRelease() {
  if (!box) return null;
  const {release} = await box.get('release');
  if (release && release.at <= Date.now() && Date.now() - release.at < DAY) return release.found;
  const r = await fetch(RELEASE, {credentials: 'omit', signal: AbortSignal.timeout(15_000)}), found = r.ok ? releaseOf(await r.json()) : null;
  await box.set({release: {at: Date.now(), found}});
  return found;
}
/**
 * The browser takes new page files from the folder by itself, but a new version (and what it is allowed to do) only after a reload of
 * the extension. So the page says when that is still to do, and otherwise when a newer release is out.
 */
async function checkUpdate() {
  const running = globalThis.chrome?.runtime?.getManifest?.();
  if (!running) return;
  const inFolder = await (await fetch('manifest.json', {cache: 'no-store'})).json(), bar = $('update'), [text, button, link] = bar.children;
  if (inFolder.version !== running.version) {
    // Versions before 1.5.0 had an ID made from the folder's path. The browser keeps data per ID, so that one step needs a backup.
    let moves = inFolder.key !== running.key && box && Object.keys(await box.get(null)).some(k => BOARD_KEY.test(k));
    text.textContent = moves ? `Version ${inFolder.version} gives the extension a fixed ID, so later updates keep your runs from any folder. The browser starts it empty this one time, so save a backup first.`
      : `Version ${inFolder.version} is here, but the browser still runs ${running.version}. Until you finish the update, some parts are missing${box ? '' : ' and no runs are saved'}.`;
    if (moves) button.textContent = 'Save backup';
    button.addEventListener('click', async () => {
      if (!moves) return chrome.runtime.reload();
      // Two clicks, because the reload must not come before the file is written (the browser may ask where to put it).
      try { await saveBackup(); } catch (e) { text.textContent = 'The backup could not be saved, so nothing was changed. ' + (e?.message || e); return; }
      moves = false;
      button.textContent = 'Finish update';
      text.textContent = 'Is the file azreborn-runs in your downloads? Then click Finish update, and after that choose Load backup at the bottom of the page.';
    });
    button.hidden = bar.hidden = false;
    return;
  }
  const found = await newestRelease();
  if (!found || !isNewer(found.version, running.version)) return;
  text.textContent = `Version ${found.version} is out. Unzip it over the extension's folder, then open this page again. Your saved runs stay.`;
  link.href = found.url;
  link.hidden = bar.hidden = false;
}

// ---------- backup ----------
const tell = t => { $('backup').querySelector('span').textContent = t; };
const plural = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
async function saveBackup() {
  const data = toBackup(await box.get(null), chrome.runtime.getManifest().version), boards = Object.values(data.boards), url = URL.createObjectURL(new Blob([JSON.stringify(data)], {type: 'application/json'}));
  h('a', {href: url, download: `azreborn-runs-${data.saved.slice(0, 10)}.json`}).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  tell(`${plural(boards.reduce((s, b) => s + b.length, 0), 'run')} from ${plural(boards.length, 'board')} saved to your downloads.`);
}
async function loadBackup(file) {
  const {boards, runs, broken, version} = readBackup(await file.text());
  let added = 0;
  await locked(async () => {
    const keys = Object.keys(boards), stored = await box.get([...keys, 'shame-index']), index = stored['shame-index'] || {}, next = {};
    for (const key of keys) {
      const merged = mergeRuns(stored[key] || [], boards[key], key.split('|')[1]), count = merged.rows.filter(confirmedGone).length;
      next[key] = merged.rows; added += merged.added;
      if (count) index[key] = count; else delete index[key];
    }
    await box.set({...next, 'shame-index': index});
    shameIndex = index;
  });
  learn(Object.values(boards).flat());
  tell(`Backup loaded: ${plural(added, 'run')} added, ${runs - added} already here or beaten.${broken ? ` ${plural(broken, 'entry', 'entries')} could not be read.` : ''}${isNewer('1.5.0', version) ? ' The old copy on the extensions page is switched off and can be removed.' : ''}`);
  load({quiet: true});
}
$('backup').hidden = !box;
$('backup-save').addEventListener('click', () => saveBackup().catch(e => tell('The backup could not be saved. ' + (e?.message || e))));
$('backup-load').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', e => { const [file] = e.target.files; e.target.value = ''; if (file) { tell('Loading the backup.'); loadBackup(file).catch(x => tell(x?.message || String(x))); } });

checkUpdate().catch(e => console.warn('Could not look for an update', e));
drawFilters();
writeView();
load().then(() => { if (box) scan(); });
loadArmory();
