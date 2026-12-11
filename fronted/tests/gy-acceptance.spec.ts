import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * gy-app 对齐验收：演示账号（Nike 鞋服组）逐页做布局和视觉断言，另测一遍新手机号注册进空白空间。
 * 需要先用 `node deploy/run-demo.cjs --reset` 起好演示环境（后端带 --app.demo.seed=true）。
 *   E2E_BASE_URL=http://127.0.0.1:5174 npx playwright test tests/gy-acceptance.spec.ts
 * 截图写到 SHOT_DIR（默认 test-results/gy-shots）。
 */
const DEMO_USER = process.env.DEMO_USER ?? 'guangyingyunceshi';
const DEMO_PASS = process.env.DEMO_PASS ?? 'guangyingyun';
const SHOT_DIR = process.env.SHOT_DIR ?? path.join('test-results', 'gy-shots');

type Problems = { console: string[]; http: string[] };

function watch(page: Page): Problems {
  const p: Problems = { console: [], http: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') p.console.push(`${page.url()} :: ${m.text()}`);
  });
  page.on('pageerror', (e) => p.console.push(`${page.url()} :: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() === 404 || r.status() >= 500) p.http.push(`${r.status()} ${r.url()}`);
  });
  return p;
}

async function login(page: Page, user: string, pass: string) {
  await page.goto('/');
  await page.locator('input[name="username"]').fill(user);
  await page.locator('input[name="password"]').fill(pass);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page.locator('.shell-top')).toBeVisible();
}

/** 页面里所有已加载的 <img> 都要真有像素（懒加载的先滚一遍） */
async function expectImagesLoaded(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  const broken = await page.evaluate(() =>
    [...document.images]
      .filter((i) => i.src && (!i.complete || i.naturalWidth === 0))
      .map((i) => i.src),
  );
  expect(broken, `裂图：${broken.join(', ')}`).toEqual([]);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
}

test.describe.configure({ mode: 'serial' });

test('演示账号：逐页布局与视觉断言', async ({ page }) => {
  const problems = watch(page);
  await login(page, DEMO_USER, DEMO_PASS);

  // ---------- 1. 极光：.dz 根节点带三色径向渐变，顶部区域没有被纯白容器盖住 ----------
  await page.goto('/home');
  await expect(page.locator('.view-home .stage-title')).toBeVisible();
  const aurora = await page.evaluate(() => {
    const root = document.querySelector('.dz') as HTMLElement;
    const bg = getComputedStyle(root).backgroundImage;
    // 从顶栏下方 80px 处往上找第一个不透明背景：必须是 .dz 本身（或透明），不能是内层白底
    const probe = (x: number, y: number) => {
      let el = document.elementFromPoint(x, y) as HTMLElement | null;
      while (el && el !== root) {
        const s = getComputedStyle(el);
        const c = s.backgroundColor;
        const opaque = c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
        if (opaque && /rgba?\(255,\s*255,\s*255(,\s*1)?\)/.test(c) && s.backgroundImage === 'none')
          return `${el.tagName}.${el.className}`;
        el = el.parentElement;
      }
      return '';
    };
    const w = window.innerWidth;
    return {
      bg,
      cover: [probe(w * 0.5, 80), probe(w * 0.85, 70), probe(w * 0.15, 70)].filter(Boolean),
    };
  });
  expect(aurora.bg).toContain('radial-gradient');
  expect((aurora.bg.match(/radial-gradient/g) ?? []).length).toBeGreaterThanOrEqual(3);
  expect(aurora.cover, `极光被这些白底容器盖住：${aurora.cover.join(' / ')}`).toEqual([]);
  await expectImagesLoaded(page);
  await shot(page, '01-首页-空态');

  // ---------- 2. 首页对话态：发 5 条消息，输入框不被顶出屏幕；有 ROI 表 + 下一步胶囊 ----------
  const input = page.locator('.view-home .composer-input');
  for (let i = 1; i <= 5; i++) {
    await input.fill(i === 1 ? '查近 7 天投流 ROI，按消耗排序' : `第 ${i} 条：看一下投流 ROI 排行`);
    await input.press('Enter');
    await expect(page.locator('.view-home .msg.is-ai')).toHaveCount(i, { timeout: 20000 });
  }
  await expect(page.locator('.view-home .ai-table').first()).toBeVisible();
  await expect(page.locator('.view-home .ai-table .ai-row.is-head').first()).toContainText('净成交ROI');
  await expect(page.locator('.view-home .ai-chip').first()).toBeVisible();
  const vp = page.viewportSize()!;
  const box = await page.locator('.view-home .composer').boundingBox();
  expect(box, '输入框不见了').not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
  await expect(page.locator('.view-home .chat-modes')).toBeVisible();
  const pageScroll = await page.evaluate(
    () => document.scrollingElement!.scrollHeight - window.innerHeight,
  );
  expect(pageScroll, '对话态整页不应再出现滚动').toBeLessThanOrEqual(1);
  await shot(page, '02-首页-对话态');

  // 左栏最近项目显示新模式名，不再出现「快捷制作」
  await expect(page.locator('.view-home .recent-item').first()).toBeVisible();
  await expect(page.locator('.view-home .sidebar')).not.toContainText('快捷制作');

  // ---------- 3. 资产库「全部」：分类侧栏在卡片网格左边 ----------
  await page.goto('/asset-library');
  await expect(page.locator('.view-assets .cards-grid .asset-card').first()).toBeVisible();
  const side = await page.locator('.view-assets .body-frame > .sidebar').boundingBox();
  const grid = await page.locator('.view-assets .cards-grid').boundingBox();
  expect(side && grid).toBeTruthy();
  expect(side!.x + side!.width).toBeLessThanOrEqual(grid!.x);
  expect(Math.round(side!.width)).toBe(224);
  await expectImagesLoaded(page);
  await shot(page, '03-资产库-全部');

  // ---------- 4. 知识库：三种底色的知识卡，正文不夹「召回」 ----------
  await page.goto('/knowledge');
  await expect(page.locator('.view-knowledge .knote').first()).toBeVisible();
  const notes = await page.evaluate(() =>
    [...document.querySelectorAll('.view-knowledge .knote')].map((n) => ({
      bg: getComputedStyle(n).backgroundColor,
      title: n.querySelector('.knote-title')?.textContent ?? '',
      body: n.querySelector('.knote-body')?.textContent ?? '',
      hits: n.querySelector('.knote-hits')?.textContent ?? '',
    })),
  );
  expect(new Set(notes.map((n) => n.bg)).size).toBeGreaterThanOrEqual(3);
  for (const n of notes) {
    expect(n.title).not.toContain('召回');
    expect(n.body).not.toContain('召回');
  }
  expect(notes.some((n) => /召回 \d+/.test(n.hits))).toBe(true);
  await expect(page.locator('.view-knowledge .knote-foot .st').first()).toBeVisible();
  await shot(page, '04-知识库');

  // ---------- 5. 投放台：4 张 KPI、趋势、4 张 SKU 卡、没有「未规范化」「成片不在了」 ----------
  await page.goto('/library/data/materials');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.kpi-card')).toHaveCount(4);
  await expect(page.locator('.trend-card, .bl-chart, svg path').first()).toBeVisible();
  const launchText = await page.locator('main').innerText();
  expect(launchText).not.toContain('未规范化');
  expect(launchText).not.toContain('成片不在了');
  await shot(page, '05-投放台');

  // ---------- 6. 团队管理：12 人、消耗明细、TOP 5 ----------
  await page.goto('/team');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main')).toContainText('凯特琳');
  await expect(page.locator('main')).toContainText('共 12 人'); // 设计稿 10 人一页，第 2 页是李青、艾克
  const kpiTops = await page.locator('.view-team .kpi-card').evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().top)),
  );
  expect(new Set(kpiTops).size, '团队页统计卡应在一行').toBe(1);
  await expectImagesLoaded(page);
  await shot(page, '06-团队管理');

  // 每个演示项目的详情页都能打开（不 500、不裂图）
  const projectIds = await page.evaluate(async () => {
    const cs = (await fetch('/api/clients').then((r) => r.json())) as { id: string }[];
    const lib = await fetch(`/api/clients/${cs[0].id}/project-library`).then((r) => r.json());
    return (lib.projects as { id: string }[]).map((p) => p.id);
  });
  expect(projectIds.length).toBe(24);
  for (const id of projectIds) {
    await page.goto(`/p/${id}`);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.shell-main')).toBeVisible();
    await expect(page.locator('.shell-main')).not.toContainText('服务暂时异常');
  }

  // 其余页面过一遍：不报错、不裂图
  for (const url of ['/', '/products', '/references', '/billing', '/library']) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await expectImagesLoaded(page);
  }

  expect(problems.console, problems.console.join('\n')).toEqual([]);
  expect(problems.http, problems.http.join('\n')).toEqual([]);
});

test('新手机号注册：进入完全空白的独立空间', async ({ page }) => {
  const problems = watch(page);
  const phone = `139${String(Date.now()).slice(-8)}`;
  const pass = `Gy-${Date.now()}-acc`;
  await page.goto('/');
  await page.getByRole('button', { name: /手机号注册/ }).click();
  await page.locator('input[name="phone"]').fill(phone);
  await page.locator('input[name="new-password"]').fill(pass);
  await page.getByRole('button', { name: '注册并开通' }).click();
  await expect(page.getByText(/注册成功|已开通|去登录/).first()).toBeVisible();
  await page.goto('/');
  await login(page, phone, pass);

  const clients = await page.evaluate(async () => {
    const r = await fetch('/api/clients', { credentials: 'include' });
    return (await r.json()) as { id: string; name: string }[];
  });
  expect(clients.map((c) => c.name).join()).not.toContain('Nike');
  const counts = await page.evaluate(async (cid) => {
    const get = (u: string) =>
      fetch(`/api/clients/${cid}${u}`, { credentials: 'include' }).then((r) => r.json());
    const [assets, lib, videos, presets, memes] = await Promise.all([
      get('/assets'),
      get('/project-library'),
      get('/video-library'),
      get('/presets'),
      get('/memes'),
    ]);
    return {
      assets: assets.length,
      memes: memes.length,
      nikeRules: presets.filter((p: { name: string }) => /Nike|千川/.test(p.name)).length,
      projects: lib.projects?.length ?? -1,
      videos: Array.isArray(videos.videos) ? videos.videos.length : -1,
    };
  }, clients[0].id);
  expect(counts).toEqual({ assets: 0, memes: 0, nikeRules: 0, projects: 0, videos: 0 });

  for (const url of ['/home', '/asset-library', '/knowledge', '/library/data/materials']) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).not.toContainText('Nike');
  }
  expect(problems.console, problems.console.join('\n')).toEqual([]);
  expect(problems.http, problems.http.join('\n')).toEqual([]);
});
