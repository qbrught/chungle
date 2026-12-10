// Two-player race through the real UI and backend, in two browser contexts.
// Usage: node scripts/e2e-race.mjs https://chungle.vercel.app [shotDir]
import { createRequire } from 'node:module';

// Uses the machine's installed Playwright; not a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const SHOTS = process.argv[3] || '/tmp/chungle-shots';
const ok = [];
const check = (name, pass, detail = '') => {
  ok.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// Today's puzzle numbers (New York date), from the 8 Dec 2026 anchors.
const ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const [y, m, d] = ny.split('-').map(Number);
const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 8)) / 86400000);
const krillionId = 146 + days;
const wordleId = (1998 + days).toLocaleString('en-US');
const KRILLION = (score) => `Krillion #${krillionId} 🦐\n${score}\nhttps://krillion.io/\n🏮🏮🦑🦑🏮🏮🫧`;
const WORDLE = (g) => `Wordle ${wordleId} ${g}/6\n\n⬛🟨⬛⬛⬛\n🟩⬛🟩🟨⬛\n🟩🟩🟩🟩🟩`;

const browser = await chromium.launch();
const mk = async (viewport) => {
  return browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
};
const ca = await mk({ width: 1280, height: 860 });
const cb = await mk({ width: 390, height: 844 });
const host = await ca.newPage();
const guest = await cb.newPage();
// Close game tabs as they open.
for (const p of [host, guest]) p.on('popup', (tab) => tab.close().catch(() => {}));

async function pasteAndSubmit(page, text, expectOk = true) {
  await page.getByRole('button', { name: /^(Paste it myself|Paste result)$/ }).first().waitFor({ timeout: 15000 });
  if (await page.getByRole('button', { name: 'Paste it myself' }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Paste it myself' }).click();
  }
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.getByRole('button', { name: 'Paste result' }).click();
  if (!expectOk) return;
  await page.getByText(/^Read: /).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Submit and stop my clock' }).click();
}

try {
  // Host builds a two-game map.
  await host.goto(`${BASE}/create`);
  await host.getByRole('button', { name: /Krillion/ }).first().click();
  await host.getByRole('button', { name: /^Wordle/ }).first().click();
  await host.getByLabel('Your name').fill('maya');
  await host.getByRole('button', { name: 'Create room' }).click();
  await host.waitForURL(/\/r\/[A-Z0-9]{4}$/, { timeout: 20000 });
  const code = host.url().slice(-4);
  check('host creates room', true, code);
  await host.getByText('Ready when you are').waitFor();
  await host.screenshot({ path: `${SHOTS}/lobby-desktop.png` });

  // Guest joins on a phone-sized screen.
  await guest.goto(`${BASE}/r/${code}`);
  await guest.getByText(/Join .* chungle/i).waitFor({ timeout: 20000 });
  await guest.screenshot({ path: `${SHOTS}/join-phone.png` });
  await guest.getByLabel('Pick a username').fill('jonno');
  await guest.getByRole('button', { name: 'Join room' }).click();
  await guest.getByText('Waiting for host').waitFor({ timeout: 20000 });
  await host.getByText('jonno').waitFor({ timeout: 20000 });
  check('lobby updates live when guest joins', true);
  await guest.screenshot({ path: `${SHOTS}/lobby-phone.png` });

  // Start and count down.
  await host.getByRole('button', { name: 'Start the race' }).click();
  await guest.getByText(/^(Ready|3|2|1)$/).first().waitFor({ timeout: 15000 });
  check('countdown shows on guest', true);
  await guest.screenshot({ path: `${SHOTS}/countdown-phone.png` });
  await host.getByRole('button', { name: /Open Krillion/ }).waitFor({ timeout: 15000 });
  await guest.getByRole('button', { name: /Open Krillion/ }).waitFor({ timeout: 15000 });

  // Leg 1: Krillion.
  await host.getByRole('button', { name: /Open Krillion/ }).click();
  await guest.getByRole('button', { name: /Open Krillion/ }).click();
  await host.waitForTimeout(1500);
  await pasteAndSubmit(host, KRILLION(512));
  await host.getByText('Locked in').waitFor({ timeout: 15000 });
  check('host submits Krillion', true);
  await host.screenshot({ path: `${SHOTS}/locked-in-desktop.png` });

  // Guest: wrong game is rejected, typing is refused, then a real paste.
  await guest.getByRole('button', { name: 'Paste it myself' }).click();
  await guest.locator('#paste').click();
  await guest.keyboard.type('hello');
  check('typing into the result box does nothing', (await guest.locator('#paste').inputValue()) === '');
  await pasteAndSubmit(guest, WORDLE(3), false);
  await guest.getByText(/That's a Wordle result/).waitFor({ timeout: 5000 });
  check('wrong game rejected in preview', true);
  await guest.screenshot({ path: `${SHOTS}/paste-wrong-phone.png` });
  await guest.getByRole('button', { name: 'Clear' }).click();
  await pasteAndSubmit(guest, KRILLION(470));

  // Reveal for both.
  await host.getByText('Krillion placings').waitFor({ timeout: 20000 });
  await guest.getByText('Krillion placings').waitFor({ timeout: 20000 });
  check('leg 1 revealed to both players', true);
  await guest.waitForTimeout(1200);
  await guest.screenshot({ path: `${SHOTS}/reveal-phone.png` });
  const hostRow = await host.getByText('+2').count();
  check('higher score takes 1st (+2 of 2)', hostRow > 0);

  // Leg 2: Wordle. Next opens directly from the reveal.
  await host.getByRole('button', { name: /Next: Wordle/ }).click();
  await guest.getByRole('button', { name: /Next: Wordle/ }).click();
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/race-desktop.png` });
  await guest.screenshot({ path: `${SHOTS}/race-phone.png` });
  await pasteAndSubmit(host, WORDLE(3));
  await host.getByText('Locked in').waitFor({ timeout: 15000 });
  await guest.getByText(/Shot clock on/).waitFor({ timeout: 20000 });
  check('shot clock banner shows after first finish', true);

  // Guest gives up through the in-page dialog.
  await guest.getByRole('button', { name: /Give up on Wordle/ }).click();
  await guest.getByRole('dialog').waitFor();
  await guest.screenshot({ path: `${SHOTS}/giveup-phone.png` });
  await guest.getByRole('dialog').getByRole('button', { name: 'Give up' }).click();

  await host.getByText('Wordle placings').waitFor({ timeout: 20000 });
  await host.getByRole('button', { name: 'See final results' }).click();
  await host.getByText(/wins it|share it/).waitFor({ timeout: 15000 });
  await guest.getByText('Wordle placings').waitFor({ timeout: 20000 });
  await guest.getByRole('button', { name: 'See final results' }).click();
  await guest.getByText(/wins it|share it/).waitFor({ timeout: 15000 });
  const headline = await guest.locator('h1').innerText();
  check('results show the winner', /MAYA WINS IT/i.test(headline), headline);
  await guest.screenshot({ path: `${SHOTS}/results-phone.png`, fullPage: true });
  await host.screenshot({ path: `${SHOTS}/results-desktop.png`, fullPage: true });

  // Copy my result.
  await guest.getByRole('button', { name: 'Copy my result' }).click();
  const cardText = await guest.evaluate(() => navigator.clipboard.readText());
  check('result card copies', cardText.startsWith(`CHUNGLE · ${code}`), cardText.split('\n')[1]);

  // Rematch: host builds, guest sees the join banner.
  await host.getByRole('button', { name: 'New game with this group' }).click();
  await host.waitForURL(/\/create\?from=/);
  await host.getByText('Played').first().waitFor({ timeout: 15000 });
  await host.getByRole('button', { name: /^Wordle/ }).first().click();
  await host.getByRole('button', { name: 'Create room' }).click();
  await host.waitForURL(/\/r\/[A-Z0-9]{4}$/, { timeout: 20000 });
  const code2 = host.url().slice(-4);
  await guest.getByText(`A new game is waiting in room ${code2}`).waitFor({ timeout: 25000 });
  await guest.getByRole('button', { name: 'Join the new game' }).click();
  await guest.waitForURL(new RegExp(`/r/${code2}$`));
  await guest.getByText('Waiting for host').waitFor({ timeout: 20000 });
  check('rematch brings the group along', true, `${code} -> ${code2}`);
} catch (e) {
  check('run completed', false, String(e).split('\n')[0]);
  await host.screenshot({ path: `${SHOTS}/fail-host.png` }).catch(() => {});
  await guest.screenshot({ path: `${SHOTS}/fail-guest.png` }).catch(() => {});
} finally {
  await browser.close();
  const failed = ok.filter((c) => !c.pass).length;
  console.log(`\n${ok.length - failed}/${ok.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
