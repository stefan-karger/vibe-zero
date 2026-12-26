// Wege durch die Menüs, für alle Prüfungen im Browser: Startbildschirm, Karten, Strecke, Gleiter, Aufstellung.

const until = (page, test, timeout = 60000) => page.waitForFunction(test, null, { timeout });

/** Der Startbildschirm wartet auf einen Druck. */
export const inTitle = (page) => until(page, () => window.vibeZero?.titled && !window.vibeZero.dark && document.querySelector('#game').dataset.title === 'wait');
/** Die drei Karten liegen da. */
export const inCards = (page) => until(page, () => window.vibeZero?.titled && !window.vibeZero.dark && document.querySelector('#game').dataset.title === 'cards');
export const inTracks = (page) => until(page, () => window.vibeZero?.choosing && !window.vibeZero.dark);
export const inHangar = (page) => until(page, () => window.vibeZero?.hangar && !window.vibeZero.dark);
/** In der Aufstellung. Den Flug darüber überspringt eine Taste, die sonst nichts tut. */
export async function inGrid(page) {
  await until(page, () => window.vibeZero?.racing && !window.vibeZero.dark);
  await skipFlight(page);
}
export async function skipFlight(page) {
  const { fly, touch } = await page.evaluate(() => { const { fly, device } = document.querySelector('#game').dataset; return { fly, touch: device === 'touch' }; });
  if (fly !== 'true') return;
  const { width, height } = page.viewportSize();
  if (touch) await page.touchscreen.tap(width / 2, height * 0.35); else await page.keyboard.press('KeyF');
  await until(page, () => document.querySelector('#game').dataset.fly !== 'true');
}

/** Weiter: Enter oder die große Taste für den Daumen. */
export async function next(page) {
  if (await page.evaluate(() => document.querySelector('#game').dataset.device === 'touch')) {
    const r = await page.locator('.go').boundingBox();
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  } else await page.keyboard.press('Enter');
}

/** Beim ersten Besuch liegt der Cup vorn. Diese Seite hat zuletzt etwas anderes gespielt: `time` oder `race`. */
export const last = (page, mode) => page.addInitScript((m) => { try { localStorage.getItem('vibe-zero.mode.v1') ?? localStorage.setItem('vibe-zero.mode.v1', m); } catch { /* gesperrt */ } }, mode);

/** Vom Startbildschirm zu den Karten. */
export async function toCards(page) {
  await inTitle(page);
  const { width, height } = page.viewportSize();
  if (await page.evaluate(() => document.querySelector('#game').dataset.device === 'touch')) await page.touchscreen.tap(width / 2, height / 2); else await page.keyboard.press('Enter');
  await inCards(page);
}

/** Vom Startbildschirm über die Karten zur Strecke. Davor `last` aufrufen, sonst geht es in den Cup. */
export async function toTracks(page) {
  await toCards(page);
  await next(page);
  await inTracks(page);
}
