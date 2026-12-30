// On azreborn.com/leaderboards: shows the board of this extension in place of the site's own, with a button to switch between the two.
// The site changes pages without reloading, so the address is checked on a timer.
const KEY = 'azpf-site-view';
const css = document.createElement('style');
css.textContent = `
html.azpf-on #main-content > :not(#azpf-board, #azpf-switch) { display: none !important; }
#azpf-board { display: block; width: min(1460px, 100%); height: 930px; margin: 0 auto; border: 0; background: transparent; color-scheme: dark; }
#azpf-switch { position: fixed; right: 20px; bottom: 20px; z-index: 50; padding: 12px 20px; border: 1px solid #e6bf73; border-radius: 6px; background: #0b0f16; color: #ffd100; font: 600 15px/1.2 system-ui, sans-serif; cursor: pointer; box-shadow: 0 4px 18px #000c; }
html.azpf-on #azpf-switch { position: static; display: block; margin: 6px max(14px, calc(50% - 716px)) 0 auto; padding: 7px 14px; font-size: 14px; }`;
const button = document.createElement('button');
button.type = 'button';
button.id = 'azpf-switch';
let siteView = false;
try { siteView = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked: start with our board */ }
let frame = null;
// Adding the board while the site is still starting can stop the site from starting at all, so a slow page gets time. The limit is only for a site that never gets ready.
const started = Date.now(), ready = () => 'azpfReady' in document.documentElement.dataset || Date.now() - started > 45_000;

function place() {
  const here = /^\/leaderboards\/?$/.test(location.pathname), main = document.getElementById('main-content');
  const on = here && !siteView && !!main;
  document.documentElement.classList.toggle('azpf-on', on);   // hides the site's board at once; ours follows when the site is ready
  if (!ready()) return;
  if (on && (!frame || frame.parentNode !== main)) {
    frame?.remove();
    frame = document.createElement('iframe');
    frame.id = 'azpf-board';
    frame.title = 'Leaderboards by patch';
    frame.src = chrome.runtime.getURL('board.html') + location.search;
    main.append(button, frame);
  } else if (!on && frame) { frame.remove(); frame = null; }
  if (!here) button.remove();
  else if (!on && button.parentNode !== document.body) document.body.append(button);
  button.textContent = on ? 'Show the site\'s board' : 'Filter by patch';
}
button.addEventListener('click', () => {
  if (!document.getElementById('main-content')) { chrome.runtime.sendMessage({open: 'board', query: location.search}); return; }
  siteView = !siteView;
  try { localStorage.setItem(KEY, siteView ? '1' : '0'); } catch { /* only not remembered */ }
  place();
});
document.head.append(css);
place();
setInterval(place, 250);
