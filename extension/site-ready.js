// Runs in the page's own world, because only there can one see when the site (Vue/Nuxt) has finished starting.
// Adding elements before that would disturb its start, so site-button.js waits for this mark.
{
  const timer = setInterval(() => {
    const root = document.getElementById('__nuxt'), app = root?.__vue_app__;
    if (root && (!app || app.$nuxt?.isHydrating)) return;   // still starting; a site built in another way has nothing to wait for
    clearInterval(timer);
    document.documentElement.dataset.azpfReady = '';
  }, 50);
}
