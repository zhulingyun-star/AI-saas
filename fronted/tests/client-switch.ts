import { expect, type Page } from '@playwright/test';

/** 顶栏客户切换现在是弹层菜单（不再是原生 select）：测试统一用这几个小工具 */
export const clientButton = (page: Page) => page.locator('.shell-top .client-switch');

export async function switchClient(page: Page, id: string) {
  await clientButton(page).click();
  await page.locator(`.client-pop [data-client-id="${id}"]`).click();
}

export async function expectClient(page: Page, id: string) {
  await expect(clientButton(page)).toHaveAttribute('data-client-id', id);
}

export async function currentClient(page: Page) {
  return (await clientButton(page).getAttribute('data-client-id')) ?? '';
}

/** 打开菜单读出所有客户（id、名字），读完关上 */
export async function listClients(page: Page) {
  await clientButton(page).click();
  const items = page.locator('.client-pop [data-client-id]');
  const out = await items.evaluateAll((els) =>
    els.map((e) => ({ id: e.getAttribute('data-client-id') ?? '', name: e.textContent?.trim() ?? '' })),
  );
  await page.keyboard.press('Escape');
  return out;
}
