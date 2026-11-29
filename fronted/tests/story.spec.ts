import { test, expect, type Page, type Route } from '@playwright/test';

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
