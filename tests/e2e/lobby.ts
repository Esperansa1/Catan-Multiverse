import { expect, type Page } from '@playwright/test';

/** Pick a game mode tile (and a scenario map tile) in the lobby as the host, and wait for the server to confirm it. */
export async function chooseMode(page: Page, mode: string, scenario?: string): Promise<void> {
  const tile = page.locator(`[data-mode="${mode}"]`);
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  if (!scenario) return;
  const map = page.locator(`[data-scenario="${scenario}"]`);
  await map.click();
  await expect(map).toHaveAttribute('aria-pressed', 'true');
}
