import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const screenshot = (name: string) => path.resolve('../docs/design/screenshots', `${name}.png`);
const emptyHome = { recent: [], running: [], projects: [], recentOutputs: [] };
const populatedHome = {
  recent: [
    { id: 'creation-1', title: '轻盈通勤鞋 · 参考复刻', mode: 'REMAKE', stage: 'STORYBOARD_READY', progress: 65, productName: '轻盈通勤鞋', coverUrl: null, updatedAt: '2026-12-02T00:00:00Z' },
    { id: 'creation-2', title: '冬季保湿霜 · 产品介绍', mode: 'QUICK', stage: 'RENDERING', progress: 38, productName: '冬季保湿霜', coverUrl: null, updatedAt: '2026-12-02T00:00:00Z' },
  ],
  running: [{ id: 'task-1', creationId: 'creation-2', type: 'RENDER', status: 'RUNNING', progress: 38, message: '出片中' }],
  projects: [{ id: 'project-1', name: '冬季上新', folderId: null, creationCount: 2, outputCount: 1, updatedAt: '2026-12-02T00:00:00Z' }],
  recentOutputs: [{ id: 'output-1', name: '轻盈通勤鞋 · 竖版', type: 'VIDEO', url: '/test-video.mp4', thumbUrl: '/demo/shoe.jpg', createdAt: '2026-12-02T00:00:00Z' }],
};

async function mockApi(page: Page, authenticated: boolean, populated = false) {
  let loggedIn = authenticated;
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/api/auth/me') return loggedIn ? json({ username: 'editor', displayName: '内容编辑', canManage: true }) : json({ message: '未登录' }, 401);
    if (url.pathname === '/api/auth/csrf') return json({ token: 'test', headerName: 'X-CSRF-TOKEN' });
    if (url.pathname === '/api/auth/login') { loggedIn = true; return json({}); }
    if (url.pathname === '/api/auth/logout') { loggedIn = false; return json({}); }
    if (url.pathname === '/api/clients') return json([{ id: 'brand-1', name: '示例品牌', category: '服饰', createdAt: '' }, { id: 'brand-2', name: '另一品牌', category: '美妆', createdAt: '' }]);
    if (url.pathname.endsWith('/home')) return json(populated ? populatedHome : emptyHome);
    if (url.pathname.endsWith('/projects')) return json(populated ? populatedHome.projects : []);
    if (url.pathname.endsWith('/usage')) return json({ items: [], totalEst: '18.50', totalActual: null });
    if (url.pathname.endsWith('/products')) return json({ items: url.searchParams.has('q') && populated ? [{ id: 'sku-1', name: '轻盈通勤鞋', skuCode: 'SHOE-01', specLabel: '米白', dossierStatus: 'APPROVED' }] : [], total: populated ? 2 : 0, page: 1, pageSize: 8 });
    return json({ items: [], total: 0, page: 1, pageSize: 24 });
  });
}

test('登录保持 CSRF 并进入首页', async ({ page }) => {
  await mockApi(page, false);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: '登录' })).toBeVisible();
  await page.screenshot({ path: screenshot('login'), fullPage: true });
  await page.getByLabel('账号').fill('editor');
  await page.getByLabel('密码').fill('example-password');
  const login = page.waitForRequest((request) => request.url().endsWith('/api/auth/login'));
  await page.getByRole('button', { name: '登录', exact: true }).click();
  expect((await login).headers()['x-csrf-token']).toBe('test');
  await expect(page.getByRole('heading', { name: '新建视频' })).toBeVisible();
});

test('空工作台、导航和品牌方切换', async ({ page }) => {
  await mockApi(page, true);
  await page.goto('/');
  await expect(page.getByText('还没有创作，从上方选择一种方式开始')).toBeVisible();
  await expect(page.getByRole('button', { name: /故事/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /复刻/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('我的待办')).toHaveCount(0);
  await page.screenshot({ path: screenshot('home-empty'), fullPage: true });
  await page.getByLabel('切换品牌方').selectOption('brand-2');
  await expect(page.getByLabel('切换品牌方')).toHaveValue('brand-2');
  await page.getByRole('link', { name: '投放台' }).click();
  await expect(page.getByText('投放数据与复盘功能后续开放')).toBeVisible();
  await page.screenshot({ path: screenshot('navigation'), fullPage: true });
  await page.getByRole('link', { name: '知识库', exact: true }).click();
  await expect(page.getByText('品牌知识与平台规则功能后续开放')).toBeVisible();
});

test('有数据时查看创作、预览成片并传递创作输入', async ({ page }) => {
  await mockApi(page, true, true);
  await page.goto('/');
  await expect(page.getByText('分镜待确认')).toBeVisible();
  await expect(page.getByText('出片中')).toBeVisible();
  await page.screenshot({ path: screenshot('home-populated'), fullPage: true });
  await page.getByRole('link', { name: /查看全部项目/ }).click();
  await expect(page.getByRole('heading', { name: '项目', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '卡片视图' }).click();
  await expect(page.getByText('2 个创作 · 1 个成片')).toBeVisible();
  await page.getByRole('link', { name: '首页', exact: true }).click();
  await page.getByRole('button', { name: '预览轻盈通勤鞋 · 竖版' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();
  await expect(page.getByRole('link', { name: '导出' })).toHaveAttribute('href', '/api/clients/brand-1/assets/output-1/export?format=FILE');
  await page.getByLabel('商品 SKU').fill('通勤');
  await page.getByRole('button', { name: /轻盈通勤鞋.*SHOE-01/ }).click();
  await page.getByLabel('创作想法').fill('展示轻便的日常穿搭');
  await page.getByRole('button', { name: /简易/ }).click();
  await page.getByRole('button', { name: /开始创作/ }).click();
  await expect(page).toHaveURL(/\/create\/quick\?productId=sku-1&idea=/);
  await expect(page.getByText('创作流程正在建设中')).toBeVisible();
});
