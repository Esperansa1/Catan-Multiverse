import { test, expect, type Page } from '@playwright/test';
import { EXPANSIONS } from '@hex/rules';
import { chooseMode, hostTable, joinBots, joinTable, startGame } from './lobby';

const GENERATED_NAME = /^[A-Z][a-z]+ [A-Z][a-z]+$/;

test('the host changes every lobby setting, the others see it read-only, and the game starts with them', async ({ browser }) => {
  const contexts = await Promise.all(Array.from({ length: 2 }, () => browser.newContext({ viewport: { width: 1440, height: 900 } })));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [host, guest] = pages as [Page, Page];
  try {
    // A blank name gets a generated one, which the pencil button renames.
    await hostTable(host, '');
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

    await joinTable(guest, host.url(), 'Bea');
    const [third] = await joinBots(host, ['Cam']);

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

    // A changed setting clears every ready mark, the third player's too.
    third!.send({ type: 'ready', value: true });
    await startGame(host, guest);
    // The settings reached the game: target, discard limit, timer and the hidden bank.
    await expect(host.locator('.islet.current [role="timer"]')).toBeVisible();
    for (const page of [host, guest]) {
      await expect(page.locator('.islet-bank [data-bank-resource] .islet-count').first()).toHaveText('?');
      await page.getByRole('button', { name: 'Table menu' }).first().click();
      await expect(page.getByText('First to 3 points · Discard above 5 cards')).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('every scenario can be picked, stepper and house-rule clicks made before the server answers all count, and a narrow lobby stacks', async ({ page }) => {
  await hostTable(page);
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) await chooseMode(page, id, scenario === id && id === 'citiesKnights' ? undefined : scenario);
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

  // On a narrow screen the lobby stacks setup, then players, then chat.
  await page.setViewportSize({ width: 390, height: 844 });
  const tops = () => page.evaluate(() => ['Game setup', 'Players', 'Chat'].map(name => document.querySelector(`[aria-label="${name}"]`)!.getBoundingClientRect().top));
  await expect(async () => {
    const [setup, players, chat] = await tops() as [number, number, number];
    expect(setup).toBeLessThan(players);
    expect(players).toBeLessThan(chat);
  }).toPass({ timeout: 5_000 });
});
