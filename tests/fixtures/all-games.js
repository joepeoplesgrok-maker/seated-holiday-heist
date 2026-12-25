// The browser tests written before the v1.4.3 game picker play every game; this turns them all on for those pages.
// (The picker's own tests in tests/v143.spec.js use the real defaults.)
const base = require('@playwright/test');
const ALL = () => { globalThis.HEIST_DEFAULT_GAMES = { dice: true, trivia: true, price: true, truths: true, auction: true, steal: true }; };
const test = base.test.extend({
  browser: [async ({ browser }, use) => {
    const orig = browser.newContext.bind(browser);
    browser.newContext = async (...a) => { const c = await orig(...a); await c.addInitScript(ALL); return c; };
    await use(browser); browser.newContext = orig;
  }, { scope: 'worker' }],
  context: async ({ context }, use) => { await context.addInitScript(ALL); await use(context); }
});
module.exports = { ...base, test, ALL };
