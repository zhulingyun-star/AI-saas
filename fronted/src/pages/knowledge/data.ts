/** 知识库示例数据（界面先行）。 */

export const CATEGORIES = [
  { id: 'brand', name: '品牌知识', count: 6, children: ['品牌手册', '视觉规范'] },
  { id: 'product', name: '商品资料', count: 9, children: ['面料参数', '卖点话术'] },
  { id: 'platform', name: '平台规则', count: 4, children: ['千川广告规范', 'AI 生成标识'] },
  /** 热点：人工维护，以后可以接数据源；做短剧时可以挑 1 到多条融进剧情 */
  { id: 'hot', name: '热点', count: 4, children: ['当前热点'] },
];

export interface Doc {
  id: string;
  name: string;
  type: 'PDF' | 'DOCX' | '网页' | 'XLSX';
  parsed: boolean;
  review: boolean;
  summary: string;
  date: string;
  calls: number;
  cat: string;
}

export const DOCS: Doc[] = [
  {
    id: 'd1',
    name: '轻羽品牌手册_v3.pdf',
    type: 'PDF',
    parsed: true,
    review: true,
    summary:
      '轻羽品牌手册第 3 版，讲品牌定位、目标人群、语气和视觉规范：主色、字体、Logo 安全距离，以及小红书、抖音首图的版式要求。',
    date: '2026-12-01',
    calls: 12,
    cat: 'brand',
  },
  {
    id: 'd2',
    name: '羽绒服面料与充绒量参数表.xlsx',
    type: 'XLSX',
    parsed: true,
    review: false,
    summary: '五款羽绒服的面料成分、充绒量、蓬松度、防泼水等级，可直接用作卖点的出处。',
    date: '2026-11-30',
    calls: 7,
    cat: 'product',
  },
  {
    id: 'd3',
    name: '千川广告用语红线（2026 版）',
    type: '网页',
    parsed: true,
    review: false,
    summary:
      '千川平台禁止和限制使用的说法：绝对化用语、功效承诺、对比贬低，以及服饰、美妆品类的特别要求。',
    date: '2026-11-28',
    calls: 21,
    cat: 'platform',
  },
  {
    id: 'd4',
    name: '跑跳缓震跑鞋卖点话术.docx',
    type: 'DOCX',
    parsed: false,
    review: false,
    summary: '正在解析…',
    date: '2026-12-02',
    calls: 0,
    cat: 'product',
  },
];

export const WIKI = [
  {
    id: 'h1',
    title: '初雪 / 第一场雪',
    cat: '当前热点',
    body: '北方多地下了今年第一场雪，「初雪要和谁一起看」是常见的梗。适合保暖、氛围类剧情。',
    source: '人工维护',
    updated: '2026-12-02',
  },
  {
    id: 'h2',
    title: '打工人通勤穿搭',
    cat: '当前热点',
    body: '早高峰、地铁、工位冷气，围绕通勤场景的吐槽和穿搭分享。适合轻便、易打理的卖点。',
    source: '人工维护',
    updated: '2026-12-02',
  },
  {
    id: 'h3',
    title: '反向消费：只买对的',
    cat: '当前热点',
    body: '不为牌子多花钱，只看参数和实际好不好用。适合用实测、对比来讲的商品。',
    source: '人工维护',
    updated: '2026-12-02',
  },
  {
    id: 'h4',
    title: '年终奖还没发',
    cat: '当前热点',
    body: '年底等年终奖的自嘲话题。适合「先对自己好一点」这类剧情收尾。',
    source: '人工维护',
    updated: '2026-12-02',
  },
  {
    id: 'w1',
    title: '轻羽 · 品牌语气',
    cat: '品牌手册',
    body: '亲切、克制、不夸张；多讲具体场景，少用形容词堆砌。',
    source: '轻羽品牌手册_v3.pdf',
    updated: '2026-12-01',
  },
  {
    id: 'w2',
    title: '主色与辅色',
    cat: '视觉规范',
    body: '主色雾蓝 #5B7DB1，辅色奶白；画面里品牌色占比不超过 30%。',
    source: '轻羽品牌手册_v3.pdf',
    updated: '2026-12-01',
  },
  {
    id: 'w3',
    title: '羽绒服充绒量说法',
    cat: '面料参数',
    body: '只能写「充绒量 180g（M 码）」，不写「超厚」「零下 30 度不冷」。',
    source: '羽绒服面料与充绒量参数表.xlsx',
    updated: '2026-11-30',
  },
  {
    id: 'w4',
    title: '绝对化用语',
    cat: '千川广告规范',
    body: '禁止「最」「第一」「全网最低」等；改写成具体事实。',
    source: '千川广告用语红线（2026 版）',
    updated: '2026-11-28',
  },
  {
    id: 'w5',
    title: 'AI 生成内容标识',
    cat: 'AI 生成标识',
    body: 'AI 生成的人物画面需在角落标注「AI 生成」。',
    source: '千川广告用语红线（2026 版）',
    updated: '2026-11-28',
  },
];

export const LOGS = [
  {
    time: '2026/12/02 14:42',
    user: '林晓',
    q: '羽绒服能不能写「零下 30 度不冷」？',
    a: '不建议。知识库里的参数表只给到充绒量 180g 和蓬松度 650，没有低温测试结论；千川红线也把无依据的功效承诺列为限制用语。可以改成「充绒量 180g，适合北方冬天通勤」。',
    source: '羽绒服面料与充绒量参数表.xlsx',
    ok: true,
  },
  {
    time: '2026/12/02 11:08',
    user: '周一',
    q: '品牌主色是什么？',
    a: '主色是雾蓝 #5B7DB1，辅色奶白，画面中品牌色占比不超过 30%。',
    source: '轻羽品牌手册_v3.pdf',
    ok: true,
  },
];

export const QUICK = ['品牌与拍摄风格', '商品与面料参数', '投放与素材复盘', '平台规则与 AI 标识'];
