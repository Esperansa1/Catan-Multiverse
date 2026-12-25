import { test, expect, type Page } from '@playwright/test';
import { chooseMode } from './lobby';

const GENERATED_NAME = /^[A-Z][a-z]+ [A-Z][a-z]+$/;

async function join(page: Page, url: string, name: string) {
  await page.goto(url);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: /Join a table/ }).click();
  await expect(page.getByRole('heading', { name: 'Game mode' })).toBeVisible();
}

test('the host changes every lobby setting, the others see it read-only, and the game starts with them', async ({ browser }) => {
  const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ viewport: { width: 1440, height: 900 } })));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [host, guest, third] = pages as [Page, Page, Page];
  try {
    // A blank name gets a generated one, which the pencil button renames.
    await host.goto('/');
    await host.getByRole('button', { name: /Host a game/ }).click();
    await host.getByLabel('Your name').fill('');
    await host.getByRole('button', { name: /Create a private table/ }).click();
    await expect(host.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    const generated = (await host.locator('.seat .seat-name').first().evaluate(n => n.firstChild?.textContent ?? '')).trim();
    expect(generated).toMatch(GENERATED_NAME);
    await host.getByRole('button', { name: 'Rename' }).click();
    await host.getByLabel('Your name').fill('  Ada  ');
    await host.getByRole('button', { name: 'Save name' }).click();
    await expect(host.locator('.seat .seat-name').first()).toContainText('Ada');

    // The invite field holds the full join link.
    const roomId = new URL(host.url()).searchParams.get('room')!;
    await expect(host.getByRole('textbox', { name: 'Invite link' })).toHaveValue(new RegExp(`\\?room=${roomId}$`));
    await expect(host.getByRole('button', { name: 'Copy invite link' })).toBeVisible();

    // Every playable mode has a picture tile; the Classic island map has a drawn preview.
    await expect(host.locator('[data-mode]')).toHaveCount(6);
    for (const mode of ['base', 'base56', 'seafarers', 'citiesKnights', 'tradersBarbarians', 'explorersPirates'])
      await expect(host.locator(`[data-mode="${mode}"] img`)).toHaveAttribute('src', /\.svg$/);
    await chooseMode(host, 'seafarers', 'fourIslands');
    await expect(host.locator('[data-scenario="fourIslands"] svg .preview-sea').first()).toBeVisible();
    await chooseMode(host, 'base');
    await expect(host.locator('[data-map="classic"] svg .preview-land')).toHaveCount(19);
    await expect(host.locator('[data-map="classic"] svg .preview-harbor')).toHaveCount(18);
    await expect(host.getByLabel('Map seed')).toHaveCount(0);

    await join(guest, host.url(), 'Bea');
    await join(third, host.url(), 'Cam');

    // Host: house rules on, 60 s turns, 3 players, 3 points to win, discard above 5.
    for (const rule of ['Friendly robber', 'Balanced dice', 'Hide bank cards'])
      await host.getByRole('group', { name: 'House rules' }).getByRole('button', { name: new RegExp(rule) }).click();
    await host.getByRole('button', { name: 'Longer turn timer' }).click();
    await host.getByRole('button', { name: 'Longer turn timer' }).click();
    await host.getByRole('button', { name: 'Fewer players' }).click();
    await host.getByRole('slider', { name: 'Points to win' }).fill('3');
    await host.getByRole('slider', { name: 'Card discard limit' }).fill('5');

    // Everyone sees the same settings; only the host can change them.
    for (const page of pages) {
      for (const rule of ['Friendly robber', 'Balanced dice', 'Hide bank cards'])
        await expect(page.getByRole('group', { name: 'House rules' }).getByRole('button', { name: new RegExp(rule) })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('group', { name: 'Turn timer' })).toContainText('60 s');
      await expect(page.getByRole('group', { name: 'Max players' })).toContainText('3');
      await expect(page.getByRole('slider', { name: 'Points to win' })).toHaveValue('3');
      await expect(page.getByRole('slider', { name: 'Card discard limit' })).toHaveValue('5');
      await expect(page.locator('.lobby-heading small').first()).toHaveText('3/3');
    }
    await expect(guest.getByRole('slider', { name: 'Points to win' })).toBeDisabled();
    await expect(guest.locator('[data-mode="base56"]')).toBeDisabled();
    await expect(guest.getByRole('button', { name: 'Longer turn timer' })).toBeDisabled();
    // A guest may rename only themself.
    await expect(guest.getByRole('button', { name: 'Rename' })).toHaveCount(1);
    await host.screenshot({ path: 'test-results/lobby-settings.png', fullPage: true });

    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await host.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    // The settings reached the game: target, discard limit, timer and the hidden bank.
    await expect(host.locator('.player-line.current [role="timer"]')).toBeVisible();
    for (const page of [host, guest]) {
      await expect(page.locator('.bank-card[data-bank-resource] strong').first()).toHaveText('?');
      await page.getByRole('button', { name: 'Table menu' }).first().click();
      await expect(page.getByText('First to 3 points · Discard above 5 cards')).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('stepper and house-rule clicks made before the server answers all count', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Host a game/ }).click();
  await page.getByLabel('Your name').fill('Ada');
  await page.getByRole('button', { name: /Create a private table/ }).click();
  await chooseMode(page, 'explorersPirates');
  // Clicks in one browser task: no snapshot can arrive between them.
  const clickFast = (name: string, times: number) => page.getByRole('button', { name }).evaluate((button: HTMLButtonElement, count) => {
    for (let i = 0; i < count; i++) button.click();
  }, times);
  const timer = page.getByRole('group', { name: 'Turn timer' });
  const players = page.getByRole('group', { name: 'Max players' });
  await clickFast('Longer turn timer', 3);
  await expect(timer).toContainText('90 s');
  await clickFast('Shorter turn timer', 2);
  await expect(timer).toContainText('30 s');
  await expect(players).toContainText('6');
  await clickFast('Fewer players', 2);
  await expect(players).toContainText('4');
  // Clicks past the last step stop there.
  await clickFast('More players', 5);
  await expect(players).toContainText('6');
  await clickFast('Longer turn timer', 9);
  await expect(timer).toContainText('180 s');
  // Two clicks on a house rule cancel out; the third turns it on. The timer step proves the server handled them.
  const rule = page.getByRole('button', { name: /Friendly robber/ });
  await clickFast('Friendly robber', 2);
  await clickFast('Shorter turn timer', 1);
  await expect(timer).toContainText('120 s');
  await expect(rule).toHaveAttribute('aria-pressed', 'false');
  await clickFast('Friendly robber', 3);
  await expect(rule).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('on a narrow screen the lobby stacks setup, then players, then chat', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /Host a game/ }).click();
  await page.getByLabel('Your name').fill('Ada');
  await page.getByRole('button', { name: /Create a private table/ }).click();
  const top = (name: string) => page.getByRole('region', { name }).evaluate(n => n.getBoundingClientRect().top);
  const [setup, players, chat] = [await top('Game setup'), await top('Players'), await top('Chat')];
  expect(setup).toBeLessThan(players);
  expect(players).toBeLessThan(chat);
});
