import { test, expect, type Page } from '@playwright/test';
import { EXPANSIONS } from '@hex/rules';
import { chooseMode, hostTable, joinBots, joinTable, openStop, startGame, tap } from './lobby';

const GENERATED_NAME = /^[A-Z][a-z]+ [A-Z][a-z]+$/;

test('the host changes every lobby setting, the others see it read-only, and the game starts with them', async ({ browser }) => {
  const contexts = await Promise.all(Array.from({ length: 2 }, () => browser.newContext({ viewport: { width: 1440, height: 900 } })));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [host, guest] = pages as [Page, Page];
  try {
    // A blank name gets a generated one, which the pencil button renames.
    await hostTable(host, '');
    await openStop(host, 'Crew');
    const generated = (await host.locator('.seat .seat-name').first().evaluate(n => n.firstChild?.textContent ?? '')).trim();
    expect(generated).toMatch(GENERATED_NAME);
    await tap(host.getByRole('button', { name: 'Rename' }));
    await host.getByLabel('Your name').fill('  Ada  ');
    await tap(host.getByRole('button', { name: 'Save name' }));
    await expect(host.locator('.seat .seat-name').first()).toContainText('Ada');

    // The invite field holds the full join link.
    const roomId = new URL(host.url()).searchParams.get('room')!;
    await expect(host.getByRole('textbox', { name: 'Invite link' })).toHaveValue(new RegExp(`\\?room=${roomId}$`));
    await expect(host.getByRole('button', { name: 'Copy invite link' })).toBeVisible();

    // Every playable mode has a picture tile; the Classic island map has a drawn preview.
    await openStop(host, 'Game');
    await expect(host.locator('[data-mode]')).toHaveCount(6);
    for (const mode of ['base', 'base56', 'seafarers', 'citiesKnights', 'tradersBarbarians', 'explorersPirates'])
      await expect(host.locator(`[data-mode="${mode}"] img`)).toHaveAttribute('src', /\.svg$/);
    await chooseMode(host, 'seafarers', 'fourIslands');
    await expect(host.locator('[data-scenario="fourIslands"] svg .preview-sea').first()).toBeVisible();
    await chooseMode(host, 'base');
    await tap(host.getByRole('button', { name: 'Next stop: Map' }));
    await expect(host.getByRole('heading', { name: 'Where do you land?' })).toBeFocused();
    await expect(host.locator('[data-map="classic"] svg .preview-land')).toHaveCount(19);
    await expect(host.locator('[data-map="classic"] svg .preview-harbor')).toHaveCount(18);

    // The robber chosen among the looks stands on the map; a scenario without a robber offers none.
    const robbers = (page: Page) => page.getByRole('group', { name: 'Robber' }), standing = (page: Page) => page.locator('.map-cards [aria-pressed="true"] svg image');
    await expect(standing(host)).toHaveAttribute('href', '/icon_robber.svg');
    await openStop(host, 'Looks');
    await expect(robbers(host).getByRole('button', { name: 'Classic', pressed: true })).toBeVisible();
    await chooseMode(host, 'tradersBarbarians', 'barbarianAttack');
    await expect(standing(host)).toHaveCount(0);
    await openStop(host, 'Looks');
    await expect(host.getByRole('group', { name: 'For the whole table' })).toHaveCount(0); await expect(host.getByRole('group', { name: 'Settlement' })).toBeVisible();
    await chooseMode(host, 'base');
    await openStop(host, 'Looks');
    await tap(robbers(host).getByRole('button', { name: 'Burglar' }));
    await expect(host.getByRole('button', { name: '4. Looks' })).toHaveAccessibleDescription('Burglar');
    await expect(host.getByRole('group', { name: 'For the whole table' }).getByRole('button', { name: 'Robber Burglar', pressed: true })).toBeVisible();
    // The licence of three models asks for a credit where players can see it.
    await tap(host.getByText('Who made these models'));
    await expect(host.getByRole('link', { name: 'CC BY 3.0' })).toHaveCount(3);
    await openStop(host, 'Map');
    await expect(standing(host)).toHaveAttribute('href', '/skins/robber/burglar.svg');

    await joinTable(guest, host.url(), 'Bea');
    await openStop(guest, 'Looks');
    // A guest dresses their own pieces, in their colour, and the host sees them; the robber is the host's.
    await tap(guest.getByRole('group', { name: 'Only yours' }).getByRole('button', { name: /^City/ }));
    await tap(guest.getByRole('group', { name: 'City', exact: true }).getByRole('button', { name: 'Twice as high' }));
    await expect(guest.getByRole('button', { name: '4. Looks' })).toHaveAccessibleDescription('Burglar, Twice as high');
    await tap(guest.getByRole('group', { name: 'Only yours' }).getByRole('button', { name: /^Settlement/ }));
    await tap(guest.getByRole('group', { name: 'Settlement' }).getByRole('button', { name: 'Windmill' }));
    await expect(host.locator('.route image[href="/skins/settlement/windmill_green.svg"]')).toHaveCount(1);
    await expect(host.getByRole('button', { name: '4. Looks' })).toHaveAccessibleDescription('Burglar');
    await tap(guest.getByRole('group', { name: 'For the whole table' }).getByRole('button', { name: /^Robber/ }));
    await expect(robbers(guest).getByRole('button', { name: 'Burglar', pressed: true })).toBeDisabled();
    await openStop(guest, 'Map');
    await expect(standing(guest)).toHaveAttribute('href', '/skins/robber/burglar.svg');
    const [third] = await joinBots(host, ['Cam']);

    // Host: house rules on, 60 s turns, 3 players, 3 points to win, discard above 5.
    await openStop(host, 'Rules');
    for (const rule of ['Friendly robber', 'Balanced dice', 'Hide bank cards'])
      await tap(host.getByRole('group', { name: 'House rules' }).getByRole('button', { name: new RegExp(rule) }));
    await tap(host.getByRole('button', { name: 'Longer turn timer' }));
    await tap(host.getByRole('button', { name: 'Longer turn timer' }));
    await tap(host.getByRole('button', { name: 'Fewer players' }));
    await host.getByRole('slider', { name: 'Points to win' }).fill('3');
    await host.getByRole('slider', { name: 'Card discard limit' }).fill('5');

    // Everyone sees the same settings; only the host can change them.
    await expect(host.getByRole('button', { name: '3. Rules' })).toHaveAccessibleDescription('3 house rules · 3 points');
    for (const page of pages) {
      await openStop(page, 'Rules');
      for (const rule of ['Friendly robber', 'Balanced dice', 'Hide bank cards'])
        await expect(page.getByRole('group', { name: 'House rules' }).getByRole('button', { name: new RegExp(rule) })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('group', { name: 'Turn timer' })).toContainText('60 s');
      await expect(page.getByRole('group', { name: 'Max players' })).toContainText('3');
      await expect(page.getByRole('slider', { name: 'Points to win' })).toHaveValue('3');
      await expect(page.getByRole('slider', { name: 'Card discard limit' })).toHaveValue('5');
    }
    // Everyone sees who is ready from any stop.
    await expect(guest.getByRole('list', { name: 'Crew' }).getByRole('listitem')).toHaveCount(3);
    await expect(guest.getByRole('slider', { name: 'Points to win' })).toBeDisabled();
    await expect(guest.getByRole('button', { name: 'Longer turn timer' })).toBeDisabled();
    await openStop(guest, 'Game');
    await expect(guest.locator('[data-mode="base56"]')).toBeDisabled();
    await openStop(guest, 'Crew');
    await expect(guest.locator('.lobby-heading small')).toHaveText('3/3');
    // A guest may rename only themself.
    await expect(guest.getByRole('button', { name: 'Rename' })).toHaveCount(1);

    // A changed setting clears every ready mark, the third player's too.
    third!.send({ type: 'ready', value: true });
    await startGame(host, guest);
    // The settings reached the game: target, discard limit, timer and the hidden bank.
    await expect(host.locator('.islet.current [role="timer"]')).toBeVisible();
    for (const page of [host, guest]) {
      await expect(page.locator('image.board-robber')).toHaveAttribute('href', '/skins/robber/burglar.svg');
      await expect(page.locator('.islet [src="/skins/city/tall_green.svg"], .islet [href="/skins/city/tall_green.svg"]')).toHaveCount(1); // the city on the guest's islet
      await expect(page.locator('.islet-bank [data-bank-resource] .islet-count').first()).toHaveText('?');
      await tap(page.getByRole('button', { name: 'Table menu' }).first());
      await expect(page.getByText('First to 3 points · Discard above 5 cards')).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('every scenario can be picked, stepper and house-rule clicks made before the server answers all count, and a phone fits every stop', async ({ page }) => {
  await hostTable(page);
  for (const { id, scenarios } of EXPANSIONS) await chooseMode(page, id, ...scenarios.filter(scenario => scenario !== 'citiesKnights')); // it has no map to pick
  await openStop(page, 'Rules');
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

  // On a phone nothing sticks out sideways, and the buttons stay in sight.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const stop of ['Game', 'Map', 'Rules', 'Looks', 'Crew'] as const) {
    await openStop(page, stop);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), stop).toBeLessThanOrEqual(390);
    await expect(page.getByRole('button', { name: 'Ready to sail' })).toBeInViewport({ ratio: 1 });
  }
  // On its side it is only as high as a few buttons, and still shows what there is to choose.
  await page.setViewportSize({ width: 844, height: 390 });
  for (const stop of ['Game', 'Map', 'Rules', 'Looks', 'Crew'] as const) {
    await openStop(page, stop);
    await page.evaluate(() => scrollTo(0, 0));
    const seen = await page.evaluate(() => document.querySelector('.lobby-bar')!.getBoundingClientRect().top - document.querySelector('.stop')!.getBoundingClientRect().top);
    expect(seen, stop).toBeGreaterThan(110); // over 170 in the real font
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const top = async (name: string) => (await page.getByRole('region', { name }).boundingBox())!.y;
  expect(await top('Players')).toBeLessThan(await top('Chat'));
});
