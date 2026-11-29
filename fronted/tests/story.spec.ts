import { test, expect, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 故事模式：商品 → 剧本（左边对话、右边剧本）→ 分镜（每镜提示词）→ 出片。
 * 1. 主流程：这个项目的接口用 page.route 拦截成内存里的假后端（对话回复、剧本补丁、拆分镜、单镜重写都是写死的桩），
 *    登录、客户、商品图这些走本机真后端；不调用任何模型或视频接口。
 * 2. 本地模式：跑在本机真后端（AI_MODE=local，视频接口没启用）上：对话框禁用，剧本和分镜手写，出片只记下、不发出。
 * 设了 STORY_SHOTS（一个目录）时顺便截图。
 */

const SHOTS = process.env.STORY_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('账号', { exact: true }).fill(process.env.E2E_USERNAME ?? 'admin');
  await page
    .getByLabel('密码', { exact: true })
    .fill(process.env.E2E_PASSWORD ?? 'change-me-local');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '全部项目', exact: true })).toBeVisible();
});

type Any = Record<string, any>;
async function api(page: Page, method: string, path: string, data?: unknown) {
  const { token } = await (await page.request.get('/api/auth/csrf')).json();
  const r = await page.request.fetch(`/api${path}`, {
    method,
    data,
    headers: { 'X-CSRF-TOKEN': token },
  });
  expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy();
  return r.json();
}
async function realProduct(page: Page) {
  const clients: Any[] = await api(page, 'GET', '/clients');
  const client = clients[0].id as string;
  const lib = await api(page, 'GET', `/clients/${client}/product-library`);
  const products = Object.values(lib.products as Record<string, Any>);
  const product = products.find((p) => p.personaCount > 0) ?? products[0];
  expect(product, '本机开发库里要有商品').toBeTruthy();
  return { client, product };
}
const bar = (page: Page) => page.getByRole('toolbar', { name: '这一步的操作' });

// ---------- 假后端（只管这一个故事项目） ----------
function fakeStory(client: string, PID: string, card: Any) {
  const productProp = {
    id: 'product',
    name: card.name,
    look: '外观以商品参考图为准。',
    product: true,
  };
  const s: Any = {
    revision: 1,
    personaName: '',
    script: {
      saved: false,
      confirmed: false,
      revision: 0,
      source: '',
      origin: null,
      notReady: '剧本还没有标题',
      data: {
        title: '',
        logline: '',
        duration: 15,
        characters: [],
        places: [],
        props: [productProp],
        scenes: [],
      },
    },
    messages: [] as Any[],
    board: {
      saved: false,
      confirmed: false,
      revision: 0,
      source: '',
      stale: false,
      scriptRevision: 0,
      shots: [] as Any[],
      draftSegments: [],
    },
    versions: [] as Any[],
    turns: 0,
    failNext: true,
    calls: [] as string[],
  };
  const now = () => new Date().toISOString().replace('Z', '');
  const segmentsOf = () => [
    {
      key: 'style',
      title: '画面、商品和人物',
      text: `制作竖屏 9:16 商品短剧，时长 15 秒。商品「${card.name}」的参考图是图1。\n人物（每一镜都保持同样的长相、发型和穿着）：小林（上班族）：二十多岁，短发，灰色卫衣。`,
    },
    ...s.board.shots.map((x: Any, i: number) => ({
      key: `shot-${i + 1}`,
      title: `镜头 ${i + 1}`,
      text: `第 ${i + 1} 镜（第 ${x.start.toFixed(1)}~${x.end.toFixed(1)} 秒）：${x.prompt}`,
    })),
    { key: 'sound', title: '声音', text: '画外音只作为声音，不生成对白字幕。' },
  ];
  const timed = (shots: Any[]) => {
    let t = 0;
    return shots.map((x) => {
      const y = { ...x, start: t, end: t + x.duration };
      t += x.duration;
      return y;
    });
  };
  const flow = () => ({
    project: {
      id: PID,
      name: `${card.name} · 故事`,
      revision: s.revision,
      mode: 'STORY',
      flow: true,
      legacyPath: '',
      folderId: null,
      product: card,
      reference: null,
      ratio: '9:16',
      resolution: '720p',
      duration: 15,
      status: 'DRAFT',
      storyboardConfirmed: false,
      storyboardSaved: false,
      plan: { directions: 0, selected: 0, boardsConfirmed: 0 },
      story: {
        scriptSaved: s.script.saved,
        scriptConfirmed: s.script.confirmed,
        boardSaved: s.board.saved,
        boardConfirmed: s.board.confirmed,
      },
      versions: {
        count: s.versions.length,
        running: 0,
        unreviewed: 0,
        usable: 0,
        latestStatus: null,
      },
      updatedAt: now(),
      createdAt: now(),
    },
    revision: s.revision,
    mode: 'STORY',
    settings: {
      ratio: '9:16',
      resolution: '720p',
      personaName: s.personaName,
      personaId: '',
      approach: '',
      facts: '外观：灰白拼色网眼鞋面',
      duration: s.script.data.duration,
    },
    product: {
      ...card,
      analysis: {
        status: 'DONE',
        revision: 1,
        stale: false,
        hasReport: true,
        risks: [],
        hasPrice: false,
      },
      personas: [
        {
          id: 'p1',
          name: '下班跑步的上班族',
          pain: '下班累了不想动',
          want: '',
          tone: '',
          scene: '',
          worry: '',
          hooks: [],
          revision: 0,
        },
      ],
    },
    setup: { references: [], promo: '', clean: false, imageLabels: {} },
    script: s.script,
    messages: s.messages,
    board: { ...s.board, draftSegments: s.board.confirmed ? segmentsOf() : [] },
    ignores: [],
    versions: s.versions,
    videoEnabled: true,
    aiEnabled: true,
    options: { durations: [15, 30], narrator: '旁白', productId: 'product' },
  });
  const scriptV1 = {
    title: '下班夜跑',
    logline: '累了一天的小林回到家，换上跑鞋出门夜跑，越跑越轻松。',
    duration: 15,
    characters: [
      { id: 'c1', name: '小林', role: '上班族', look: '二十多岁，短发，灰色卫衣，背双肩包' },
    ],
    places: [
      { id: 'l1', name: '玄关', look: '暖黄灯，鞋柜' },
      { id: 'l2', name: '江边步道', look: '路灯、江面反光' },
    ],
    props: [productProp, { id: 'd1', name: '耳机', look: '白色头戴式', product: false }],
    scenes: [
      {
        id: 's1',
        place: '玄关',
        time: '晚上 8 点',
        action: '小林推门进来，瘫坐在鞋柜边，看了一眼门口的跑鞋',
        lines: [{ who: '旁白', text: '累了一天，还想动吗？' }],
        mood: '疲惫',
        product: '鞋柜上的跑鞋入画',
      },
      {
        id: 's2',
        place: '江边步道',
        time: '晚上',
        action: '小林换上跑鞋出门，沿江慢跑，步子越来越轻',
        lines: [{ who: '小林', text: '跑起来就不累了' }],
        mood: '放松',
        product: '跑步时鞋侧 N 字标识特写',
      },
    ],
  };
  const handle = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(`/api/clients/${client}/projects/${PID}`, '');
    const body = req.postData() ? JSON.parse(req.postData()!) : {};
    const ok = (x: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    s.calls.push(`${req.method()} ${path}`);
    if (req.method() === 'GET' && path === '/flow') return ok(flow());
    if (path === '/settings') {
      if (body.personaName !== undefined) s.personaName = body.personaName;
      s.revision++;
      return ok(flow());
    }
    if (path === '/story/turn') {
      await new Promise((r) => setTimeout(r, 600));
      if (s.failNext) {
        s.failNext = false;
        return route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'AI 没回上来，剧本没有改动，再发一次试试' }),
        });
      }
      s.turns++;
      const seq = s.messages.length;
      let reply: string;
      let changes: string[];
      if (s.turns === 1) {
        s.script = {
          ...s.script,
          saved: true,
          revision: 1,
          source: 'AI',
          data: scriptV1,
          origin: scriptV1,
          notReady: null,
        };
        reply =
          '先按“下班夜跑”写了两场：玄关换鞋、江边夜跑，15 秒。想让结尾有台词，还是只留跑步的画面？';
        changes = [
          'title',
          'logline',
          'characters.c1',
          'places.l1',
          'places.l2',
          'props.d1',
          'scenes.s1',
          'scenes.s2',
        ];
      } else {
        const data = JSON.parse(JSON.stringify(s.script.data));
        data.scenes[1].place = '雨夜的江边步道';
        data.scenes[1].mood = '畅快';
        s.script = {
          ...s.script,
          revision: s.script.revision + 1,
          data,
          origin: data,
          confirmed: false,
        };
        reply = '第二场改成了雨夜，情绪改成“畅快”，别的没动。';
        changes = ['scenes.s2.place', 'scenes.s2.mood'];
      }
      s.messages.push(
        {
          id: `m${seq + 1}`,
          seq: seq + 1,
          role: 'user',
          content: body.text,
          scriptRevision: null,
          changes: [],
          by: 'admin',
          createdAt: now(),
        },
        {
          id: `m${seq + 2}`,
          seq: seq + 2,
          role: 'assistant',
          content: reply,
          scriptRevision: s.script.revision,
          changes,
          by: 'admin',
          createdAt: now(),
        },
      );
      return ok({ ...flow(), changes });
    }
    if (path === '/story/script') {
      s.script = {
        ...s.script,
        data: { ...body.script, props: s.script.data.props },
        confirmed: body.confirmed,
        revision: s.script.revision + 1,
        saved: true,
      };
      return ok(flow());
    }
    if (path === '/story/board/generate') {
      const base = [
        [
          's1',
          3,
          '固定中景',
          '玄关暖黄灯',
          '小林推门进来，瘫坐在鞋柜边',
          '弯腰解鞋带',
          '鞋柜上的跑鞋入画',
          [{ who: '旁白', text: '累了一天，还想动吗？' }],
          '关门声',
          '晚上的玄关，暖黄灯下，二十多岁、短发、穿灰色卫衣的小林推门进来，瘫坐在鞋柜边，固定中景；鞋柜上那双灰白拼色跑鞋在画面右侧入画，外观以商品参考图为准。',
        ],
        [
          's1',
          3,
          '慢推近',
          '暖光',
          '小林看向跑鞋，拿起换上',
          '系紧鞋带',
          '鞋面网眼和侧面 N 字标识近景',
          [],
          '鞋带摩擦声',
          '镜头慢慢推近小林的手，他拿起灰白拼色跑鞋换上、系紧鞋带，鞋面网眼和侧面 N 字标识清楚可见；小林仍是短发、灰色卫衣。',
        ],
        [
          's2',
          5,
          '侧面跟拍',
          '路灯冷光、江面反光',
          '小林沿江慢跑，步子越来越轻',
          '慢跑',
          '跑步时鞋侧标识特写',
          [{ who: '小林', text: '跑起来就不累了' }],
          '脚步声、江风',
          '夜晚的江边步道，路灯冷光，侧面跟拍短发、灰色卫衣的小林慢跑，步子越来越轻；镜头带到脚下跑鞋侧面的 N 字标识。',
        ],
        [
          's2',
          4,
          '低机位定格',
          '路灯逆光',
          '小林停下，回头笑',
          '停步回头',
          '跑鞋定格在画面中央',
          [],
          '音乐收尾',
          '低机位，小林在路灯下停步回头笑，画面定格在那双灰白拼色跑鞋上，外观以商品参考图为准。',
        ],
      ];
      const shots = base.map(
        ([sceneId, duration, camera, light, visual, action, prod, lines, sound, prompt], i) => {
          const text = { camera, light, visual, action, product: prod, lines, sound, prompt };
          return { id: `k${i + 1}`, sceneId, duration, ...text, origin: text };
        },
      );
      s.board = {
        ...s.board,
        saved: true,
        confirmed: false,
        revision: s.board.revision + 1,
        source: 'AI',
        stale: false,
        scriptRevision: s.script.revision,
        shots: timed(shots),
      };
      return ok(flow());
    }
    const rw = path.match(/^\/story\/board\/shots\/([^/]+)\/rewrite$/);
    if (rw) {
      await new Promise((r) => setTimeout(r, 300));
      s.board.shots = s.board.shots.map((x: Any) => {
        if (x.id !== rw[1]) return x;
        const text = {
          ...x.origin,
          light: '雨夜路灯冷光',
          prompt:
            '雨夜，路灯冷光下小林系紧灰白拼色跑鞋的鞋带，雨水打在鞋面网眼上，镜头慢推近到侧面 N 字标识；小林仍是短发、灰色卫衣。',
        };
        return { ...x, ...text, origin: text };
      });
      s.board = { ...s.board, confirmed: false, revision: s.board.revision + 1 };
      return ok(flow());
    }
    if (path === '/story/board') {
      const old = new Map(s.board.shots.map((x: Any) => [x.id, x]));
      s.board = {
        ...s.board,
        confirmed: body.confirmed,
        revision: s.board.revision + 1,
        shots: timed(
          body.shots.map((x: Any) => ({ ...x, origin: (old.get(x.id) as Any)?.origin ?? null })),
        ),
      };
      return ok(flow());
    }
    if (path === '/versions' && req.method() === 'POST') {
      const v = {
        id: `v${s.versions.length + 1}`,
        no: s.versions.length + 1,
        status: 'QUEUED',
        message: '已排队',
        progress: 0,
        submitted: false,
        hasOutput: false,
        createdAt: now(),
        updatedAt: now(),
        ratio: '9:16',
        resolution: '720p',
        duration: 15,
        note: body.note || '首版：按已确认的剧本和分镜出片',
        basedOn: null,
        carriedReasons: [],
        segments: body.segments,
        verdict: null,
      };
      s.versions.unshift(v);
      return ok(v);
    }
    if (path === '/ad-ignores') return ok([]);
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ message: `假后端没有 ${req.method()} ${path}` }),
    });
  };
  return { s, handle };
}

test('故事模式主流程（拦截的桩）：对话写剧本、AI 改剧本高亮、确认剧本、拆分镜、单镜重写、确认分镜、出片', async ({
  page,
}) => {
  const { client, product } = await realProduct(page);
  // 新建页：故事卡点亮，专业还是即将开放
  await page.goto('/p/new');
  const story = page.getByRole('radio', { name: /故事/ });
  await expect(story).toBeEnabled();
  await expect(story).not.toContainText('即将开放');
  await expect(page.getByRole('radio', { name: /专业/ })).toBeDisabled();
  await story.click();
  await expect(story).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.gy-pjsum')).toContainText('15 或 30 秒，剧本里定');
  await shot(page, '01-new-story-card');

  // 建一个真项目拿商品卡（新建不出片），之后这个项目的接口全部走假后端
  const item = await api(page, 'POST', `/clients/${client}/project-library/projects`, {
    mode: 'STORY',
    productAnchorId: product.anchorId,
    ratio: '9:16',
    resolution: '720p',
    facts: '外观：灰白拼色网眼鞋面',
    factsConfirmed: true,
    name: `故事桩 ${Date.now()}`,
  });
  const PID = item.id as string;
  const fake = fakeStory(client, PID, item.product);
  await page.route(`**/api/clients/${client}/projects/${PID}/**`, fake.handle);
  await page.goto(`/p/${PID}`);
  await expect(page.getByRole('button', { name: /^第 2 步：剧本/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  // 剧本还没写：确认按钮灰着；出片前没有任何成片画面
  await expect(bar(page).getByRole('button', { name: '确认剧本，去分镜' })).toBeDisabled();
  await expect(page.locator('video')).toHaveCount(0);
  const input = page.getByLabel('对 AI 说');
  await expect(input).toBeEnabled();
  // 第一句：先失败（502），点重试成功
  await input.fill('下班累了回家换上这双鞋去夜跑');
  await page.getByRole('button', { name: '发送' }).click();
  await expect(page.getByRole('status').filter({ hasText: '正在写…' })).toBeVisible();
  await expect(input).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('AI 没回上来');
  await page.getByRole('button', { name: '重试' }).click();
  await expect(page.locator('.gy-msg.ai').first()).toContainText('先按“下班夜跑”写了两场');
  await expect(page.locator('.gy-sview h3')).toHaveText('下班夜跑');
  await expect(page.locator('.gy-chgbar')).toContainText('AI 改了剧本 8 处');
  // 第二句：「第二场改成雨夜」只改第二场，右边高亮那一处
  await input.fill('第二场改成雨夜');
  await input.press('Enter');
  await expect(page.locator('.gy-msg.ai').nth(1)).toContainText('第二场改成了雨夜');
  await expect(page.locator('.gy-chgbar')).toContainText('AI 改了剧本 2 处');
  const s2 = page.locator('#scene-s2');
  await expect(s2.locator('.sh.gy-chg')).toContainText('雨夜的江边步道');
  await expect(s2.locator('.gy-mood.gy-chg')).toHaveText('畅快');
  await expect(page.locator('#scene-s1 .gy-chg')).toHaveCount(0);
  await expect(page.locator('.gy-sview h3.gy-chg')).toHaveCount(0);
  await shot(page, '02-chat-script-highlight');
  // 点消息上的「看改动」可以再看第一回合改了哪些
  await page.getByRole('button', { name: /改了剧本 8 处/ }).click();
  await expect(page.locator('.gy-sview h3.gy-chg')).toHaveText('下班夜跑');
  // 确认剧本 → 第 3 步
  await bar(page).getByRole('button', { name: '确认剧本，去分镜' }).click();
  await expect(page.getByRole('button', { name: /^第 3 步：分镜/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.getByRole('button', { name: /^第 2 步：剧本.*已确认/ })).toBeVisible();
  await page.getByRole('button', { name: /^第 2 步：剧本/ }).click();
  await expect(bar(page)).toContainText('已确认');
  await shot(page, '03-script-confirmed');
  await page.getByRole('button', { name: /^第 3 步：分镜/ }).click();
  // 分镜：AI 拆
  await bar(page).getByRole('button', { name: 'AI 拆分镜' }).click();
  await expect(page.locator('.gy-sshot')).toHaveCount(4);
  await expect(page.locator('#sshot-1 .gy-sprompt')).toContainText(
    '二十多岁、短发、穿灰色卫衣的小林',
  );
  await expect(page.locator('video')).toHaveCount(0);
  // 改一镜的提示词 → 出现「恢复 AI 原文」→ 恢复
  await bar(page).getByRole('button', { name: '改分镜' }).click();
  await page.getByLabel('镜头 3 的出片提示词').fill('手改：小林在江边跑步');
  await bar(page).getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#sshot-3 .gy-sprompt')).toContainText('手改：小林在江边跑步');
  await page.locator('#sshot-3').getByRole('button', { name: '恢复 AI 原文' }).click();
  await expect(page.locator('#sshot-3 .gy-sprompt')).toContainText('侧面跟拍短发');
  // 单镜重写
  await page.locator('#sshot-2').getByRole('button', { name: '重写这一镜' }).click();
  await page.getByLabel('镜头 2 怎么改').fill('改成雨夜');
  await page.locator('#sshot-2').getByRole('button', { name: '重写' }).click();
  await expect(page.locator('#sshot-2 .gy-sprompt')).toContainText('雨夜，路灯冷光下');
  expect(fake.s.calls).toContain('POST /story/board/shots/k2/rewrite');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '04-board-prompts');
  await bar(page).getByRole('button', { name: '确认分镜，去出片' }).click();
  await expect(page.getByRole('button', { name: /^第 4 步：出片/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  // 出片：只有点了才提交
  expect(fake.s.calls.filter((c) => c.startsWith('POST /versions'))).toHaveLength(0);
  await bar(page).getByRole('button', { name: '出第一版' }).click();
  await bar(page).getByRole('button', { name: '确认出片' }).click();
  await expect(page.getByText('正在出第 1 版')).toBeVisible();
  expect(fake.s.calls.filter((c) => c.startsWith('POST /versions'))).toHaveLength(1);
  const posted = fake.s.versions[0].segments.map((x: Any) => x.text).join('\n');
  expect(posted).toContain('人物（每一镜都保持同样的长相');
  expect(posted).toContain('雨夜，路灯冷光下');
  await shot(page, '05-output');
  // 窄屏：对话在上、剧本在下
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^第 2 步：剧本/ }).click();
  const chatBox = await page.locator('.gy-chat').boundingBox();
  const scriptBox = await page.locator('.gy-script').boundingBox();
  expect(chatBox && scriptBox && scriptBox.y > chatBox.y + chatBox.height - 1).toBeTruthy();
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollW).toBeLessThanOrEqual(390);
  await page.locator('.gy-chat').scrollIntoViewIfNeeded();
  await page.waitForTimeout(3500);
  await shot(page, '06-mobile-390');
});

test('故事模式本地模式（真后端，AI_MODE=local）：对话框禁用，剧本和分镜手写，出片只记下', async ({
  page,
}) => {
  const { client, product } = await realProduct(page);
  const item = await api(page, 'POST', `/clients/${client}/project-library/projects`, {
    mode: 'STORY',
    productAnchorId: product.anchorId,
    ratio: '9:16',
    resolution: '720p',
    facts: '外观：灰白拼色网眼鞋面\n侧面 N 字标识',
    factsConfirmed: true,
    name: `故事验收 ${Date.now()}`,
  });
  expect(item.flow).toBe(true);
  expect(item.mode).toBe('STORY');
  await page.goto(`/p/${item.id}`);
  await expect(page.getByRole('button', { name: /^第 2 步：剧本/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  // 没有文字模型：明确写出来，输入框和发送都禁用，没有任何 AI 回复
  await expect(page.getByText('还没配置文字模型，暂时不能对话')).toBeVisible();
  await expect(page.getByLabel('对 AI 说')).toBeDisabled();
  await expect(page.getByRole('button', { name: '发送' })).toBeDisabled();
  await expect(page.locator('.gy-msg')).toHaveCount(0);
  await shot(page, '07-local-disabled');
  // 手写剧本
  await bar(page).getByRole('button', { name: '自己写' }).click();
  await page.getByLabel('剧本标题').fill('下班夜跑');
  await page.getByLabel('一句话梗概').fill('小林下班换上跑鞋去夜跑');
  await page.getByRole('button', { name: '加人物' }).click();
  await page.getByLabel('人物 1 名字').fill('小林');
  await page.getByLabel('人物 1 外观').fill('二十多岁，短发，灰色卫衣');
  for (const [i, place, action] of [
    [1, '玄关', '小林回家换上跑鞋'],
    [2, '江边步道', '小林沿江慢跑'],
  ] as const) {
    await page.getByRole('button', { name: '加一场' }).click();
    await page.getByLabel(`第 ${i} 场的场景`).fill(place);
    await page.getByLabel(`第 ${i} 场的动作`).fill(action);
  }
  await page.locator('.gy-sfscene').nth(1).getByRole('button', { name: '加一句' }).click();
  await page.getByLabel('第 2 场第 1 句台词').fill('这是最舒服的一双');
  await expect(page.locator('.gy-slines .gy-adlive.bad')).toContainText('1 处可能违规');
  await page.getByLabel('第 2 场第 1 句台词').fill('跑起来就不累了');
  await bar(page).getByRole('button', { name: '保存剧本' }).click();
  await expect(page.locator('.gy-sview h3')).toHaveText('下班夜跑');
  await bar(page).getByRole('button', { name: '确认剧本，去分镜' }).click();
  await expect(page.getByRole('button', { name: /^第 3 步：分镜/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  // AI 拆分镜禁用；按分场自己写
  await expect(bar(page).getByRole('button', { name: 'AI 拆分镜' })).toBeDisabled();
  await bar(page).getByRole('button', { name: '自己写分镜' }).click();
  await expect(page.locator('.gy-sshot')).toHaveCount(2);
  await expect(bar(page).getByRole('button', { name: '确认分镜，去出片' })).toBeDisabled();
  await bar(page).getByRole('button', { name: '改分镜' }).click();
  await page
    .getByLabel('镜头 1 的出片提示词')
    .fill('晚上玄关暖黄灯，短发灰色卫衣的小林坐下换上灰白跑鞋');
  await page
    .getByLabel('镜头 2 的出片提示词')
    .fill('夜晚江边步道，小林慢跑，镜头带到鞋侧 N 字标识');
  await bar(page).getByRole('button', { name: '保存' }).click();
  await bar(page).getByRole('button', { name: '确认分镜，去出片' }).click();
  await expect(page.getByRole('button', { name: /^第 4 步：出片/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.locator('video')).toHaveCount(0);
  await bar(page).getByRole('button', { name: '出第一版' }).click();
  await bar(page).getByRole('button', { name: '确认出片' }).click();
  await expect(page.getByText('没有发出').first()).toBeVisible();
  // 资产库筛选认得「故事」（这一版没有成片，所以只检查项目列表的创作方式）
  await page.goto('/');
  await expect(
    page.locator('td[data-label="创作方式"]', { hasText: '故事' }).first(),
  ).toBeVisible();
});

// ---------- 照参考视频改编：讨论优先、快捷回复、风格、活动、每镜文案和参考图、纯净版 ----------
/** 本机开发库里拿一条参考视频；没有就传一条（只存进本机开发库，不拆解） */
async function ensureReference(page: Page, client: string) {
  const lib = await api(page, 'GET', `/clients/${client}/reference-library`);
  if (lib.references.length) return lib.references[0] as Any;
  const { token } = await (await page.request.get('/api/auth/csrf')).json();
  const r = await page.request.post(`/api/clients/${client}/assets`, {
    headers: { 'X-CSRF-TOKEN': token },
    multipart: {
      kind: 'REFERENCE',
      file: {
        name: 'story-ref.mp4',
        mimeType: 'video/mp4',
        buffer: fs.readFileSync(path.resolve('tests/fixtures/remake-test.mp4')),
      },
    },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const again = await api(page, 'GET', `/clients/${client}/reference-library`);
  return again.references[0] as Any;
}

function fakeAdapt(client: string, PID: string, card: Any, ref: Any) {
  const refCard = {
    assetId: ref.assetId,
    name: ref.name,
    hook: '冲突型',
    ready: true,
    status: 'COMPLETED',
    duration: 12,
    shotCount: 6,
    summary: '退婚开场，当众反转',
  };
  const productProp = {
    id: 'product',
    name: card.name,
    look: '外观以商品参考图为准。',
    product: true,
  };
  const empty = {
    title: '',
    logline: '',
    duration: 15,
    characters: [],
    places: [],
    props: [productProp],
    scenes: [],
  };
  const s: Any = {
    revision: 1,
    setup: { references: [refCard], promo: '', clean: false, imageLabels: {} },
    script: {
      saved: false,
      confirmed: false,
      revision: 0,
      source: '',
      origin: null,
      notReady: '剧本还没有标题',
      data: empty,
    },
    messages: [] as Any[],
    board: {
      saved: false,
      confirmed: false,
      revision: 0,
      source: '',
      stale: false,
      scriptRevision: 0,
      shots: [] as Any[],
    },
    versions: [] as Any[],
    turns: 0,
    calls: [] as string[],
    bodies: {} as Record<string, Any[]>,
  };
  const now = () => new Date().toISOString().replace('Z', '');
  // 假后端的出片词只拼出页面要显示的几处（真实的拼法在后端测试和下面的真后端用例里验）
  const segmentsOf = () => {
    const extras: string[] = [];
    for (const x of s.board.shots)
      for (const r of x.refs ?? []) if (!extras.includes(r.id)) extras.push(r.id);
    const n = card.imageIds.length;
    const legend = extras
      .map((id, k) => {
        const where = s.board.shots
          .map((x: Any, i: number) => ((x.refs ?? []).some((r: Any) => r.id === id) ? i + 1 : 0))
          .filter(Boolean);
        const note = s.board.shots
          .flatMap((x: Any) => x.refs ?? [])
          .find((r: Any) => r.id === id)?.note;
        return `；图${n + k + 1} 是第 ${where.join('、')} 镜的参考图${note ? `（${note}）` : ''}`;
      })
      .join('');
    return [
      {
        key: 'style',
        title: '画面、商品和人物',
        text: `参考图按提交顺序编号：图1 是商品「${card.name}」${legend}。${s.setup.clean ? '这是纯净版：画面上不要出现任何字幕、文字、花字。' : '画面上的文字只按每一镜写的「画面文案」出现。'}\n风格：${s.script.data.style}`,
      },
      ...s.board.shots.map((x: Any, i: number) => ({
        key: `shot-${i + 1}`,
        title: `镜头 ${i + 1}`,
        text: `第 ${i + 1} 镜：${x.prompt}${!s.setup.clean && x.caption ? `\n画面文案（画面上要出现的文字，${x.captionLook || '画面中下方，醒目的大号花字'}）：「${x.caption}」` : ''}`,
      })),
    ];
  };
  const timed = (shots: Any[]) => {
    let t = 0;
    return shots.map((x) => {
      const y = { ...x, start: t, end: t + x.duration };
      t += x.duration;
      return y;
    });
  };
  const flow = () => ({
    project: {
      id: PID,
      name: `${card.name} · 故事`,
      revision: s.revision,
      mode: 'STORY',
      flow: true,
      legacyPath: '',
      folderId: null,
      product: card,
      reference: null,
      ratio: '9:16',
      resolution: '720p',
      duration: 15,
      status: 'DRAFT',
      storyboardConfirmed: false,
      storyboardSaved: false,
      plan: { directions: 0, selected: 0, boardsConfirmed: 0 },
      story: {
        scriptSaved: s.script.saved,
        scriptConfirmed: s.script.confirmed,
        boardSaved: s.board.saved,
        boardConfirmed: s.board.confirmed,
      },
      versions: {
        count: s.versions.length,
        running: 0,
        unreviewed: 0,
        usable: 0,
        latestStatus: null,
      },
      updatedAt: now(),
      createdAt: now(),
    },
    revision: s.revision,
    mode: 'STORY',
    settings: {
      ratio: '9:16',
      resolution: '720p',
      personaName: '',
      personaId: '',
      approach: '',
      facts: '外观：蓝色包装',
      duration: 15,
    },
    product: {
      ...card,
      analysis: {
        status: 'DONE',
        revision: 1,
        stale: false,
        hasReport: true,
        risks: [],
        hasPrice: false,
      },
      personas: [],
    },
    setup: s.setup,
    script: s.script,
    messages: s.messages,
    board: {
      ...s.board,
      draftSegments: s.board.confirmed ? segmentsOf() : [],
      imageCount: card.imageIds.length,
    },
    ignores: [],
    versions: s.versions,
    videoEnabled: true,
    aiEnabled: true,
    options: {
      durations: [15, 30],
      narrator: '旁白',
      productId: 'product',
      styles: [
        '真人短剧',
        'AI 短剧（霸总/反转）',
        '泰式广告',
        '微缩小人国',
        '抽象产品广告',
        '动画拟人',
      ],
      maxImages: 30,
      maxRefs: 2,
    },
  });
  const scriptV1 = {
    title: '退婚？先把猫粮还我',
    logline: '小猫苏圆圆被当众退婚，反手亮出在直播间全款拿下的乳鸽猫粮。',
    duration: 15,
    style: 'AI 短剧（霸总/反转）',
    adapt: {
      refs: [{ id: ref.assetId, name: ref.name }],
      keep: '退婚开场、当众反转打脸的节奏',
      change: '人物换成拟人小猫，底牌换成我们的猫粮',
    },
    characters: [
      { id: 'c1', name: '苏圆圆', role: '被退婚的小猫', look: '橘色短毛小猫，粉色蝴蝶结，圆滚滚' },
      { id: 'c2', name: '林少', role: '霸总小猫', look: '黑色长毛猫，西装领结' },
    ],
    places: [{ id: 'l1', name: '订婚宴大厅', look: '水晶灯、红毯' }],
    props: [productProp],
    scenes: [
      {
        id: 's1',
        place: '订婚宴大厅',
        time: '晚上',
        action: '林少当众提出退婚，宾客哗然',
        lines: [{ who: '林少', text: '苏圆圆，这婚我退定了！' }],
        mood: '紧张',
        product: '',
      },
      {
        id: 's2',
        place: '订婚宴大厅',
        time: '晚上',
        action: '苏圆圆亮出猫粮，包装上的卡通乳鸽飞起来',
        lines: [
          { who: '苏圆圆', text: '退婚可以，先把乳鸽猫粮还我！双十一直降6折' },
          { who: '旁白', text: '今天直降5折，拍一到手6袋' },
        ],
        mood: '反转',
        product: '猫粮包装特写',
      },
    ],
  };
  const handle = async (route: Route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname.replace(`/api/clients/${client}/projects/${PID}`, '');
    const body = req.postData() ? JSON.parse(req.postData()!) : {};
    const ok = (x: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    s.calls.push(`${req.method()} ${p}`);
    (s.bodies[p] ??= []).push(body);
    if (req.method() === 'GET' && p === '/flow') return ok(flow());
    if (p === '/story/setup') {
      if (body.referenceIds) s.setup.references = body.referenceIds.map(() => refCard);
      if (body.promo !== undefined) s.setup.promo = body.promo;
      if (body.clean !== undefined) s.setup.clean = body.clean;
      if (body.imageLabels) s.setup.imageLabels = body.imageLabels;
      s.revision++;
      return ok(flow());
    }
    if (p === '/story/turn') {
      await new Promise((r) => setTimeout(r, 300));
      s.turns++;
      const seq = s.messages.length;
      let reply: string;
      let changes: string[] = [];
      let suggestions: string[];
      if (s.turns === 1) {
        reply = `照「${ref.name}」可以这样改：①霸总退婚反转，小猫亮出猫粮当底牌 ②泰式先惨后爽，买不起变干瘪再变圆 ③小人国工厂溯源。人物用真人还是小猫？这次有活动吗？`;
        suggestions = ['人物换成小猫', '有双十一活动', '先看看第三个'];
      } else if (s.turns === 2) {
        reply = '好，人物用拟人小猫。还是第一个霸总反转最合适，15 秒够讲完。要按这个写吗？';
        suggestions = ['就第一个，写吧', '改成 30 秒'];
      } else {
        s.script = {
          ...s.script,
          saved: true,
          revision: 1,
          source: 'AI',
          data: scriptV1,
          origin: scriptV1,
          notReady: null,
        };
        reply = '按霸总退婚反转写好了：两场，15 秒，人物换成小猫。';
        changes = [
          'title',
          'logline',
          'style',
          'adapt',
          'characters.c1',
          'characters.c2',
          'places.l1',
          'scenes.s1',
          'scenes.s2',
        ];
        suggestions = ['开头再狠一点', '结尾加一句活动'];
      }
      s.messages.push(
        {
          id: `m${seq + 1}`,
          seq: seq + 1,
          role: 'user',
          content: body.text,
          scriptRevision: null,
          changes: [],
          by: 'admin',
          createdAt: now(),
        },
        {
          id: `m${seq + 2}`,
          seq: seq + 2,
          role: 'assistant',
          content: reply,
          scriptRevision: changes.length ? 1 : null,
          changes,
          by: 'admin',
          createdAt: now(),
          suggestions,
        },
      );
      return ok({ ...flow(), changes });
    }
    if (p === '/story/script') {
      s.script = {
        ...s.script,
        data: { ...body.script, props: s.script.data.props },
        confirmed: body.confirmed,
        revision: s.script.revision + 1,
        saved: true,
      };
      return ok(flow());
    }
    if (p === '/story/board/generate') {
      const mk = (
        sceneId: string,
        duration: number,
        prompt: string,
        caption: string,
        captionLook: string,
      ) => {
        const text = {
          camera: '推近',
          light: '水晶灯暖光',
          visual: prompt,
          action: '',
          product: '',
          lines: [],
          sound: '',
          prompt,
          caption,
          captionLook,
        };
        return { sceneId, duration, ...text, productImages: [], refs: [], origin: text };
      };
      s.board = {
        ...s.board,
        saved: true,
        confirmed: false,
        revision: s.board.revision + 1,
        source: 'AI',
        stale: false,
        scriptRevision: s.script.revision,
        shots: timed([
          mk('s1', 5, '订婚宴大厅，黑色长毛猫林少当众退婚，宾客小猫们震惊', '', ''),
          mk(
            's2',
            5,
            '橘色小猫苏圆圆举起猫粮，包装上的卡通乳鸽变成活鸽子飞起',
            '这一次 重新定义',
            '画面中间，大号白色粗体',
          ),
          mk(
            's2',
            5,
            '乳鸽坠入白色盘子，变成新鲜乳鸽；猫粮包装居中',
            '双十一直降 6 折',
            '画面下方，红底白字',
          ),
        ]).map((x, i) => ({ ...x, id: `k${i + 1}` })),
      };
      return ok(flow());
    }
    if (p === '/story/board') {
      const old = new Map(s.board.shots.map((x: Any) => [x.id, x]));
      s.board = {
        ...s.board,
        confirmed: body.confirmed,
        revision: s.board.revision + 1,
        shots: timed(
          body.shots.map((x: Any) => ({ ...x, origin: (old.get(x.id) as Any)?.origin ?? null })),
        ),
      };
      return ok(flow());
    }
    if (p === '/versions' && req.method() === 'POST') {
      const v = {
        id: `v${s.versions.length + 1}`,
        no: s.versions.length + 1,
        status: 'QUEUED',
        message: '已排队',
        progress: 0,
        submitted: false,
        hasOutput: false,
        createdAt: now(),
        updatedAt: now(),
        ratio: '9:16',
        resolution: '720p',
        duration: 15,
        note: '首版：按已确认的剧本和分镜出片',
        basedOn: null,
        carriedReasons: [],
        segments: body.segments,
        verdict: null,
      };
      s.versions.unshift(v);
      return ok(v);
    }
    if (p === '/ad-ignores') return ok([]);
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ message: `假后端没有 ${req.method()} ${p}` }),
    });
  };
  return { s, handle };
}

test('故事改编（拦截的桩）：选参考视频、讨论两回合（点快捷回复）、写剧本、填活动、拆分镜（文案和参考图）、纯净版、出片确认', async ({
  page,
}) => {
  const { client, product } = await realProduct(page);
  const ref = await ensureReference(page, client);
  // 新建页：故事下面可以选参考视频
  await page.goto('/p/new');
  await page.getByRole('radio', { name: /故事/ }).click();
  const refCard = page.locator('.gy-pjs').filter({ hasText: '照爆款的剧情和节奏改编' });
  await expect(refCard).toBeVisible();
  await refCard.getByRole('button', { name: '加参考' }).click();
  const picker = page.getByRole('dialog', { name: '选参考视频' });
  await expect(picker).toContainText('最多 2 条');
  await picker.getByRole('radio', { name: ref.name }).first().click();
  await picker.getByRole('button', { name: '用这条' }).click();
  await expect(refCard.locator('.gy-sref')).toContainText(ref.name);
  await expect(page.locator('.gy-pjsum')).toContainText(ref.name);
  await shot(page, '10-new-story-reference');

  const item = await api(page, 'POST', `/clients/${client}/project-library/projects`, {
    mode: 'STORY',
    productAnchorId: product.anchorId,
    ratio: '9:16',
    resolution: '720p',
    facts: '外观：蓝色包装',
    factsConfirmed: true,
    name: `故事改编桩 ${Date.now()}`,
    referenceAssetIds: [ref.assetId],
  });
  const PID = item.id as string;
  const fake = fakeAdapt(client, PID, item.product, ref);
  await page.route(`**/api/clients/${client}/projects/${PID}/**`, fake.handle);
  await page.goto(`/p/${PID}`);
  const setupBar = page.getByLabel('这条怎么拍');
  await expect(setupBar.locator('.gy-sref')).toContainText(ref.name);
  // 换参考：去掉再加回来
  await setupBar.getByRole('button', { name: `不参考「${ref.name}」` }).click();
  await expect(setupBar.locator('.gy-sref')).toHaveCount(0);
  await setupBar.getByRole('button', { name: '加参考' }).click();
  const picker2 = page.getByRole('dialog', { name: '选参考视频' });
  await picker2.getByRole('radio', { name: ref.name }).first().click();
  await picker2.getByRole('button', { name: '用这条' }).click();
  await expect(setupBar.locator('.gy-sref')).toContainText(ref.name);
  expect(fake.s.bodies['/story/setup'].map((b: Any) => b.referenceIds)).toEqual([
    [],
    [ref.assetId],
  ]);
  // 第一回合：只讨论，给角度、问问题，剧本不动，下面有快捷回复
  const input = page.getByLabel('对 AI 说');
  await page.getByRole('button', { name: '照参考视频的剧情，人物换成小猫' }).click();
  await expect(input).toHaveValue('照参考视频的剧情，人物换成小猫');
  await input.press('Enter');
  await expect(page.locator('.gy-msg.ai').first()).toContainText('①霸总退婚反转');
  await expect(page.locator('.gy-sview')).toHaveCount(0);
  const sugs = page.getByRole('group', { name: '快捷回复' });
  await expect(sugs.getByRole('button')).toHaveCount(3);
  // 第二回合：点快捷回复（就当发这句话）
  await sugs.getByRole('button', { name: '人物换成小猫' }).click();
  await expect(page.locator('.gy-msg.me').nth(1)).toHaveText('人物换成小猫');
  await expect(page.locator('.gy-msg.ai').nth(1)).toContainText('要按这个写吗');
  await shot(page, '11-discuss-suggestions');
  // 「就第一个，写吧」→ 写剧本：风格、改编说明
  await sugs.getByRole('button', { name: '就第一个，写吧' }).click();
  await expect(page.locator('.gy-sview h3')).toHaveText('退婚？先把猫粮还我');
  await expect(
    page.locator('.gy-sview .gy-pill', { hasText: 'AI 短剧（霸总/反转）' }),
  ).toBeVisible();
  await expect(page.locator('.gy-adapt')).toContainText(`改编自 「${ref.name}」`);
  await expect(page.locator('.gy-adapt')).toContainText('退婚开场');
  expect(fake.s.bodies['/story/turn'].map((b: Any) => b.text)).toEqual([
    '照参考视频的剧情，人物换成小猫',
    '人物换成小猫',
    '就第一个，写吧',
  ]);
  // 没填活动：两句价格都算没依据；填了活动只剩对不上的 5 折
  await expect(bar(page).locator('.gy-adwarn')).toContainText('2 处');
  await setupBar
    .getByLabel('这次的活动')
    .fill('双十一直降 6 折；拍一到手 6 袋；送 6 包试吃；送定制猫窝');
  await setupBar.getByRole('button', { name: '保存' }).click();
  await expect(bar(page).locator('.gy-adwarn')).toContainText('1 处');
  await expect(page.locator('#scene-s2 mark.promo')).toHaveText('5折');
  expect(fake.s.bodies['/story/setup'].at(-1).promo).toContain('直降 6 折');
  await shot(page, '12-script-promo');
  await page.setViewportSize({ width: 800, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '13-script-800');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1440, height: 1000 });
  // 确认剧本 → 拆分镜（AI 写了画面文案）
  await bar(page).getByRole('button', { name: '确认剧本，去分镜' }).click();
  await bar(page).getByRole('button', { name: 'AI 拆分镜' }).click();
  await expect(page.locator('.gy-sshot')).toHaveCount(3);
  await expect(page.locator('#sshot-2')).toContainText('「这一次 重新定义」');
  // 改分镜：第 1 镜加文案和一张参考图（从资产库挑）
  await bar(page).getByRole('button', { name: '改分镜' }).click();
  await page.getByLabel('镜头 1 的画面文案').fill('退婚？');
  await page.getByLabel('镜头 1 的文案位置和样式').fill('画面上方，红色描边');
  await page.locator('#sshot-1').getByRole('button', { name: '加参考图' }).click();
  const ip = page.getByRole('dialog', { name: '选参考图' });
  await ip.getByRole('radio').first().click();
  await shot(page, '14a-image-picker');
  await ip.getByRole('button', { name: '用这张' }).click();
  await page.getByLabel('镜头 1 参考图 1 的用途').fill('品牌头像');
  await bar(page).getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#sshot-1')).toContainText('「退婚？」');
  await expect(page.locator('#sshot-1 .gy-sbthumbs .gy-sthumb')).toHaveCount(1);
  const saved = fake.s.bodies['/story/board'].at(-1);
  expect(saved.shots[0].caption).toBe('退婚？');
  expect(saved.shots[0].refs).toHaveLength(1);
  expect(saved.shots[0].refs[0].note).toBe('品牌头像');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '14-board-captions-refs');
  // 纯净版：文案划掉不出
  await page.getByLabel('纯净版：不要字幕和花字').click();
  await expect(page.getByLabel('纯净版：不要字幕和花字')).toBeChecked();
  await expect(page.locator('#sshot-2 dd.gy-off')).toContainText('纯净版不出');
  expect(fake.s.bodies['/story/setup'].at(-1)).toMatchObject({ clean: true });
  await page.setViewportSize({ width: 800, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '15-board-800');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await bar(page).getByRole('button', { name: '确认分镜，去出片' }).click();
  await bar(page).getByRole('button', { name: '出第一版' }).click();
  await expect(bar(page)).toContainText('确认：');
  const draft = page.locator('.gy-pjs').filter({ hasText: '第 1 版的出片词' });
  await expect(draft).toContainText('画面上不要出现任何字幕、文字、花字');
  await expect(draft).toContainText('是第 1 镜的参考图（品牌头像）');
  await expect(draft).not.toContainText('这一次 重新定义');
  await shot(page, '16-output-confirm');
  await bar(page).getByRole('button', { name: '确认出片' }).click();
  await expect(page.getByText('正在出第 1 版')).toBeVisible();
});

test('故事改编（真后端，AI_MODE=local）：活动、每镜文案和参考图、纯净版进出片词', async ({
  page,
}) => {
  const { client, product } = await realProduct(page);
  const ref = await ensureReference(page, client);
  const item = await api(page, 'POST', `/clients/${client}/project-library/projects`, {
    mode: 'STORY',
    productAnchorId: product.anchorId,
    ratio: '9:16',
    resolution: '720p',
    facts: '外观：灰白拼色网眼鞋面',
    factsConfirmed: true,
    name: `故事改编验收 ${Date.now()}`,
    referenceAssetIds: [ref.assetId],
  });
  const id = item.id as string;
  const base = `/clients/${client}/projects/${id}`;
  const script = {
    title: '买不起变干瘪',
    logline: '小猫嫌贵变干瘪，听到活动又圆回来',
    duration: 15,
    style: '泰式广告',
    characters: [{ name: '圆圆', role: '主角小猫', look: '橘猫，圆脸，红围巾' }],
    places: [{ name: '收银台', look: '便利店暖光' }],
    scenes: [
      {
        place: '收银台',
        time: '白天',
        action: '圆圆看了价签，一下子变干瘪',
        lines: [{ who: '圆圆', text: '这个好贵，我今天不买啦' }],
        mood: '委屈',
        product: '',
      },
      {
        place: '收银台',
        time: '白天',
        action: '收银小猫放上猫粮，圆圆又变圆滚滚',
        lines: [{ who: '旁白', text: '直降6折，拍一到手6袋' }],
        mood: '开心',
        product: '猫粮放上台面',
      },
    ],
  };
  await api(page, 'PUT', `${base}/story/script`, { revision: 0, script, confirmed: true });
  const f = await api(page, 'POST', `${base}/story/board/generate`, { revision: 0, manual: true });
  const shots = f.board.shots.map((x: Any, i: number) => ({
    ...x,
    prompt: i ? '收银小猫放上猫粮，圆圆变回圆滚滚' : '圆圆看价签，身体咻地变干瘪',
  }));
  await api(page, 'PUT', `${base}/story/board`, { revision: 1, shots, confirmed: false });
  await page.goto(`/p/${id}?step=2`);
  const setupBar = page.getByLabel('这条怎么拍');
  await expect(setupBar.locator('.gy-sref')).toContainText(ref.name);
  await expect(setupBar.getByLabel('风格')).toHaveValue('泰式广告');
  await setupBar.getByLabel('这次的活动').fill('直降 6 折；拍一到手 6 袋');
  await setupBar.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('活动已保存')).toBeVisible();
  await page.getByRole('button', { name: /^第 3 步：分镜/ }).click();
  await bar(page).getByRole('button', { name: '改分镜' }).click();
  await page.getByLabel('镜头 2 的画面文案').fill('直降 6 折');
  await page.locator('#sshot-1').getByRole('button', { name: '加参考图' }).click();
  const ip = page.getByRole('dialog', { name: '选参考图' });
  await ip.getByRole('radio').first().click();
  await ip.getByRole('button', { name: '用这张' }).click();
  await page.getByLabel('镜头 1 参考图 1 的用途').fill('场景参考');
  await bar(page).getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#sshot-2')).toContainText('「直降 6 折」');
  await bar(page).getByRole('button', { name: '确认分镜，去出片' }).click();
  const draft = page.locator('.gy-pjs').filter({ hasText: '第 1 版的出片词' });
  await expect(draft).toContainText('参考图按提交顺序编号');
  await expect(draft).toContainText('是第 1 镜的参考图（场景参考）');
  await expect(draft).toContainText(
    '画面文案（画面上要出现的文字，画面中下方，醒目的大号花字）：「直降 6 折」',
  );
  await expect(draft).toContainText('风格：泰式广告风格');
  // 纯净版：文案不进出片词，写明不要任何字幕
  await page.getByRole('button', { name: /^第 3 步：分镜/ }).click();
  await page.getByLabel('纯净版：不要字幕和花字').click();
  await expect(page.getByLabel('纯净版：不要字幕和花字')).toBeChecked();
  await expect(page.getByText('已改成纯净版')).toBeVisible();
  await page.getByRole('button', { name: /^第 4 步：出片/ }).click();
  await expect(draft).toContainText('画面上不要出现任何字幕、文字、花字');
  await expect(draft).not.toContainText('「直降 6 折」');
  await shot(page, '17-real-backend-clean-prompt');
  await bar(page).getByRole('button', { name: '出第一版' }).click();
  await bar(page).getByRole('button', { name: '确认出片' }).click();
  await expect(page.getByText('没有发出').first()).toBeVisible();
  const after = await api(page, 'GET', `${base}/flow`);
  expect(after.versions[0].segments.map((x: Any) => x.text).join('\n')).toContain(
    '画面上不要出现任何字幕',
  );
  // 商品图标规格（第 1 步），窄屏
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(`/p/${id}?step=1`);
  await page.getByLabel('图1 的规格').fill('大型犬包装');
  await page.getByRole('button', { name: '保存规格' }).click();
  await expect(page.getByText('商品图的规格已保存')).toBeVisible();
  const labeled = await api(page, 'GET', `${base}/flow`);
  expect(Object.values(labeled.setup.imageLabels)).toEqual(['大型犬包装']);
  await shot(page, '18-product-labels-800');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
});
