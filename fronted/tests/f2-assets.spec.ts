import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const screenshot = (name: string) => path.resolve('../docs/design/screenshots', `f2-${name}.png`);
const image = (color: string, label: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="${color}"/><circle cx="240" cy="135" r="68" fill="#ffffff" opacity=".32"/><text x="240" y="250" text-anchor="middle" fill="#645d54" font-size="20" font-family="sans-serif">${label}</text></svg>`)}`;
const asset = (id: string, name: string, section = 'OUTPUT', category = null as string | null) => ({
  id, name, type: 'VIDEO', library: section === 'OUTPUT' ? 'PLATFORM' : 'UPLOAD', section, category, mime: 'video/mp4', sizeBytes: 12000,
  width: 1080, height: 1920, durationSec: 20, url: '/fixture.mp4', thumbUrl: image(id === 'asset-1' ? '#ddd0c2' : '#ccd6cd', name),
  spu: { id: 'spu-1', name: '轻盈通勤鞋' }, sku: null, project: { id: 'project-1', name: '春季上新' }, creationMode: 'REMAKE',
  shop: '品牌旗舰店', favorite: false, tags: { system: ['成片'], custom: ['春季'] }, creator: '内容编辑',
  createdAt: '2026-12-01T08:00:00Z', deliveredAt: null, export: { status: 'NOT_EXPORTED', exportedAt: null, count: 0 }, revision: 1,
});
const sku = {
  id: 'sku-1', spuId: 'spu-1', spuName: '轻盈通勤鞋', skuCode: 'SHOE-01', name: '轻盈通勤鞋 · 米白', specLabel: '米白 / 38',
  coverUrl: null, completeness: 80, dossierStatus: 'PENDING_REVIEW', effectiveDossier: { ownerType: 'SPU', ownerId: 'spu-1', version: 1 }, updatedAt: '2026-12-01T08:00:00Z',
  facts: { sellingPoints: ['轻便'], specs: [{ name: '颜色', value: '米白' }], price: { list: '299.00', promo: null }, bannedWords: [] },
  inheritedFacts: { sellingPoints: ['日常通勤'], bannedWords: [] },
  completenessItems: [{ key: 'images', label: '商品图片', done: true, hint: '已上传主图' }, { key: 'price', label: '价格', done: false, hint: '可补充活动价' }],
  assetCounts: { image: 1, video: 0, ref: 0 }, revision: 1,
};
const spu = { id: 'spu-1', name: '轻盈通勤鞋', category: '鞋履', brand: '示例品牌', shop: '品牌旗舰店', coverUrl: image('#dcd3c9', 'SPU'), skuCount: 1, dossierStatus: 'APPROVED', completeness: 85, updatedAt: '2026-12-01T08:00:00Z', skus: [sku], revision: 1 };
const initialDossier = {
  ownerType: 'SKU', ownerId: 'sku-1', status: 'PENDING_REVIEW', currentVersion: null, draftVersion: 2,
  versions: [{ version: 1, status: 'APPROVED', approvedBy: '内容编辑', approvedAt: '2026-11-01T00:00:00Z' }],
  dimensions: [{ key: 'sellingPoints', label: '商品卖点', items: [{ id: 'item-1', text: '轻便舒适', source: 'AI', confidence: 0.9, confirmed: false }] }, { key: 'audience', label: '目标人群', items: [{ id: 'item-2', text: '日常通勤人群', source: 'AI', confidence: 0.8, confirmed: false }] }],
};

async function mockApi(page: Page) {
  let outputs = [asset('asset-1', '春日通勤 · 竖版'), asset('asset-2', '轻盈日常 · 15秒')];
  let materials = [asset('material-1', '棚拍模特素材', 'MATERIAL', 'MODEL')];
  let dossier = structuredClone(initialDossier);
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/api/auth/me') return json({ username: 'editor', displayName: '内容编辑', canManage: true });
    if (url.pathname === '/api/auth/csrf') return json({ token: 'test', headerName: 'X-CSRF-TOKEN' });
    if (url.pathname === '/api/clients') return json([{ id: 'brand-1', name: '示例品牌', category: '鞋履', createdAt: '' }]);
    if (url.pathname.endsWith('/home')) return json({ recent: [], running: [], projects: [], recentOutputs: [] });
    if (url.pathname.endsWith('/assets/counts')) return json({ PLATFORM: outputs.length, UPLOAD: materials.length, FAVORITE: 0, SPU: 1 });
    if (url.pathname.endsWith('/assets/groups')) {
      if (url.searchParams.get('section') === 'MATERIAL') return json([{ key: 'GENERAL', label: '全部素材', count: materials.length }, { key: 'MODEL', label: '模特库', count: materials.length }]);
      const by = url.searchParams.get('by');
      return json(by === 'product' ? [{ key: 'spu-1', label: '轻盈通勤鞋', count: 2 }] : by === 'project' ? [{ key: 'project-1', label: '春季上新', count: 2 }] : [{ key: 'REMAKE', label: '复刻', count: 2 }]);
    }
    if (url.pathname.endsWith('/assets') && method === 'POST') {
      materials = [...materials, asset('material-2', '新模特素材', 'MATERIAL', 'MODEL')];
      return json([materials[1]], 201);
    }
    if (url.pathname.endsWith('/assets') && method === 'GET') {
      let items = url.searchParams.get('section') === 'MATERIAL' ? materials : outputs;
      if (url.searchParams.get('exportStatus')) items = items.filter((item) => item.export.status === url.searchParams.get('exportStatus'));
      return json({ items, total: items.length, page: 1, pageSize: 24 });
    }
    if (url.pathname.endsWith('/assets/export') && method === 'POST') return json({ taskId: 'export-1' }, 202);
    if (url.pathname.endsWith('/assets/export/export-1')) {
      outputs = outputs.map((item) => ({ ...item, export: { status: 'EXPORTED', exportedAt: '2026-12-02T08:00:00Z', count: 1 } }));
      return json({ status: 'SUCCEEDED', progress: 100, downloadUrl: '/export-1.zip', failed: [] });
    }
    if (/\/assets\/asset-\d\/export$/.test(url.pathname)) {
      outputs = outputs.map((item) => item.id === 'asset-1' ? { ...item, export: { status: 'EXPORTED', exportedAt: '2026-12-02T08:00:00Z', count: 1 } } : item);
      return route.fulfill({ status: 200, contentType: 'video/mp4', body: 'fixture' });
    }
    if (/\/assets\/asset-\d$/.test(url.pathname)) {
      const item = outputs.find((candidate) => url.pathname.endsWith(candidate.id));
      return json({ ...item, prevId: null, nextId: 'asset-2' });
    }
    if (url.pathname.endsWith('/spus') && method === 'GET') return json({ items: [spu], total: 1, page: 1, pageSize: 24 });
    if (url.pathname.endsWith('/spus/spu-1')) return json(spu);
    if (url.pathname.endsWith('/products/sku-1')) return json(sku);
    if (url.pathname.endsWith('/products/sku-1/dossier') && method === 'GET') return json(url.searchParams.has('version') ? { ...dossier, status: 'APPROVED', draftVersion: null } : dossier);
    if (url.pathname.endsWith('/products/sku-1/dossier/draft') && method === 'PUT') {
      dossier = { ...dossier, dimensions: request.postDataJSON().dimensions };
      return json(dossier);
    }
    if (url.pathname.endsWith('/products/sku-1/dossier/approve') && method === 'POST') {
      dossier = { ...dossier, status: 'APPROVED', currentVersion: 2, draftVersion: null };
      return json(dossier);
    }
    return json({ code: 'NOT_FOUND', message: `未模拟接口 ${method} ${url.pathname}` }, 404);
  });
}

test('成片分组、单个和批量导出', async ({ page }) => {
  await mockApi(page);
  await page.goto('/assets');
  await expect(page.getByRole('heading', { name: '全部成片' })).toBeVisible();
  await expect(page.getByText('按方向')).toHaveCount(0);
  await page.screenshot({ path: screenshot('outputs'), fullPage: true });
  await page.getByRole('button', { name: '按商品' }).click();
  await expect(page.getByRole('button', { name: /轻盈通勤鞋 2/ })).toBeVisible();
  const groupRequest = page.waitForRequest((request) => request.url().includes('spuId=spu-1'));
  await page.getByRole('button', { name: /轻盈通勤鞋 2/ }).click();
  await groupRequest;
  await page.getByRole('button', { name: '按项目' }).click();
  await expect(page.getByRole('button', { name: /春季上新 2/ })).toBeVisible();
  await page.getByRole('button', { name: '按创作方式' }).click();
  await expect(page.getByRole('button', { name: /复刻 2/ })).toBeVisible();
  const taskView = page.waitForRequest((request) => request.url().includes('view=task'));
  await page.getByRole('button', { name: '任务视图' }).click();
  await taskView;
  const single = page.waitForRequest((request) => request.url().includes('/asset-1/export?format=FILE'));
  await page.getByRole('button', { name: '导出春日通勤 · 竖版' }).click();
  await single;
  await expect(page.getByText(/已导出 ·/).first()).toBeVisible();
  await page.getByLabel('选择春日通勤 · 竖版').check();
  await page.getByLabel('选择轻盈日常 · 15秒').check();
  const batch = page.waitForRequest((request) => request.url().endsWith('/assets/export') && request.method() === 'POST');
  await page.getByRole('button', { name: '批量导出' }).click();
  expect((await batch).postDataJSON()).toEqual({ ids: ['asset-1', 'asset-2'], format: 'FILE' });
  await expect(page.getByRole('link', { name: '下载压缩包' })).toHaveAttribute('href', '/export-1.zip');
  await page.getByRole('button', { name: '查看春日通勤 · 竖版' }).click();
  await expect(page.getByRole('dialog', { name: '素材详情' })).toBeVisible();
  await expect(page.getByRole('button', { name: /剪映工程/ })).toBeDisabled();
});

test('生产资料上传并按分类归集', async ({ page }) => {
  await mockApi(page);
  await page.goto('/assets');
  await page.getByRole('button', { name: /模特库/ }).click();
  await expect(page.getByRole('heading', { name: '模特库' })).toBeVisible();
  await page.screenshot({ path: screenshot('materials'), fullPage: true });
  await page.getByRole('button', { name: '上传资料', exact: true }).first().click();
  await page.getByLabel('选择文件').setInputFiles({ name: 'model.png', mimeType: 'image/png', buffer: Buffer.from('fixture') });
  const upload = page.waitForRequest((request) => request.url().endsWith('/assets') && request.method() === 'POST');
  await page.getByRole('dialog').getByRole('button', { name: '上传资料' }).click();
  expect((await upload).postData()).toContain('MODEL');
  await expect(page.getByRole('tab', { name: /我的上传/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('资料上传成功。')).toBeVisible();
  await expect(page.getByText('新模特素材')).toBeVisible();
});

test('SPU 展开 SKU 并逐条审核档案', async ({ page }) => {
  await mockApi(page);
  await page.goto('/assets');
  await page.getByRole('tab', { name: /SPU 商品/ }).click();
  await page.getByRole('button', { name: /轻盈通勤鞋.*1 个 SKU/ }).click();
  await expect(page.getByText('回落 SPU 档案')).toBeVisible();
  await page.getByRole('button', { name: '查看 SKU' }).click();
  await expect(page.getByText('当前回落使用所属 SPU 档案')).toBeVisible();
  await page.screenshot({ path: screenshot('sku'), fullPage: true });
  await page.getByRole('button', { name: '查看 SKU 档案' }).click();
  await expect(page.getByRole('button', { name: '确认并生效' })).toBeDisabled();
  await page.screenshot({ path: screenshot('dossier'), fullPage: true });
  await page.getByLabel('档案版本').selectOption('1');
  await expect(page.getByText('历史版本仅供查看，不会覆盖当前生效档案。')).toBeVisible();
  await expect(page.getByLabel('确认商品卖点：轻便舒适')).toBeDisabled();
  await page.getByLabel('档案版本').selectOption('');
  await page.getByLabel('确认商品卖点：轻便舒适').check();
  await page.getByLabel('确认目标人群：日常通勤人群').check();
  const saved = page.waitForRequest((request) => request.url().endsWith('/dossier/draft') && request.method() === 'PUT');
  const approved = page.waitForRequest((request) => request.url().endsWith('/dossier/approve') && request.method() === 'POST');
  await page.getByRole('button', { name: '确认并生效' }).click();
  expect((await saved).postDataJSON().dimensions.every((dimension: { items: { confirmed: boolean }[] }) => dimension.items.every((item) => item.confirmed))).toBe(true);
  await approved;
  await expect(page.getByText('档案已确认并生效。')).toBeVisible();
  await expect(page.getByText(/当前生效 v2/)).toBeVisible();
});
