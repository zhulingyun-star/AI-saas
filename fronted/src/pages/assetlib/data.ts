/** 资产库界面用的示例数据（界面先行，还没接后端）。 */

export type LibTab =
  'production' | 'uploads' | 'favorites' | 'spu' | 'templates' | 'models' | 'outfits' | 'scenes';

export const LIB_TABS: { key: LibTab; label: string; count?: number }[] = [
  { key: 'production', label: '成片', count: 30 },
  { key: 'uploads', label: '我的上传', count: 42 },
  { key: 'favorites', label: '我的收藏', count: 6 },
  { key: 'spu', label: 'SPU 商品' },
  { key: 'templates', label: '套版模板' },
  { key: 'models', label: '模特库' },
  { key: 'outfits', label: '穿搭库' },
  { key: 'scenes', label: '场景库' },
];

const IMGS = [
  '/demo/fashion.jpg',
  '/demo/shoe.jpg',
  '/demo/beauty.jpg',
  '/demo/outfit.jpg',
  '/demo/shirt.jpg',
  '/demo/model-lin.jpg',
  '/demo/model-zhou.jpg',
  '/demo/model-lin-neutral.jpg',
];

/** 成片不直接推到投放平台：导出后到剪映二次剪辑再投放，这里只记有没有导出过、什么时候导出的 */
export type Status = '未导出' | '已导出' | '已归档';
export type Kind = 'image' | 'video' | 'album';

export interface Material {
  id: string;
  name: string;
  file: string;
  size: string;
  date: string;
  status: Status;
  entry: '已选用' | '其他';
  kind: Kind;
  img: string;
  product: string;
  series: string;
  maker: string;
  /** 最近一次导出时间，没导出过是空 */
  exportedAt: string;
  fav: boolean;
}

const PRODUCTS = [
  ['轻羽', '轻羽羽绒服'],
  ['轻羽', '轻羽连帽马甲'],
  ['跑跳', '跑跳缓震跑鞋'],
  ['露米', '露米修护面霜'],
  ['棉感', '棉感纯棉衬衫'],
] as const;
const MAKERS = ['林晓', '周一', '陈默', '胡思宇'];

export const MATERIALS: Material[] = Array.from({ length: 30 }, (_, i) => {
  const [series, product] = PRODUCTS[i % PRODUCTS.length];
  const status: Status = i % 7 === 3 ? '已归档' : i % 3 === 0 ? '已导出' : '未导出';
  return {
    id: `m${i + 1}`,
    name: `1202-${product}-${['主图', '卖点', '场景', '细节', '净版'][i % 5]}-${(i % 9) + 1}`,
    file: `clip-${2400 - i}`,
    size: `${(1.6 + ((i * 37) % 30) / 10).toFixed(1)} MB`,
    date: `2026-12-0${(i % 3) + 1}`,
    status,
    entry: i % 4 === 0 ? '已选用' : '其他',
    kind: i % 5 === 2 ? 'video' : 'image',
    img: IMGS[i % IMGS.length],
    product,
    series,
    maker: MAKERS[i % MAKERS.length],
    exportedAt: status === '已导出' ? `12/0${(i % 3) + 1} 1${i % 10}:2${i % 6}` : '',
    fav: i % 9 === 0,
  };
});

export const CATEGORY_TREE = [
  { series: '轻羽', products: ['轻羽羽绒服', '轻羽连帽马甲'] },
  { series: '跑跳', products: ['跑跳缓震跑鞋'] },
  { series: '露米', products: ['露米修护面霜'] },
  { series: '棉感', products: ['棉感纯棉衬衫'] },
];

export interface Task {
  id: string;
  project: string;
  title: string;
  maker: string;
  due: string;
  images: Material[];
}
export const TASKS: Task[] = [
  {
    id: 't1',
    project: '轻羽 · 冬季上新测试',
    title: '轻羽羽绒服',
    maker: '林晓',
    due: '2026-12-03',
    images: MATERIALS.filter((m) => m.product === '轻羽羽绒服').slice(0, 6),
  },
  {
    id: 't2',
    project: '跑跳 · 双十二跑量',
    title: '跑跳缓震跑鞋',
    maker: '周一',
    due: '2026-12-05',
    images: MATERIALS.filter((m) => m.product === '跑跳缓震跑鞋').slice(0, 3),
  },
];

export const GOODS = PRODUCTS.flatMap(([series, name], i) => [
  {
    id: `g${i}`,
    name,
    series,
    sku: `GY${(26120100 + i * 17).toString()}`,
    updated: `2026-12-0${(i % 3) + 1} 1${i}:2${i}`,
    img: IMGS[i % IMGS.length],
  },
]);

export const TEMPLATES = [
  { id: 'tp1', name: '主图 · 卖点三栏', size: '1440×1440', img: '/demo/shoe.jpg' },
  { id: 'tp2', name: '详情 · 场景长图', size: '750×2000', img: '/demo/fashion.jpg' },
  { id: 'tp3', name: '竖版封面', size: '1080×1920', img: '/demo/beauty.jpg' },
];

export const MODELS = [
  {
    id: 'GY-M01A7',
    name: '林夏',
    tags: '女 · 25-35 · 东亚 · 白皙 · 鹅蛋脸',
    img: '/demo/model-lin.jpg',
  },
  {
    id: 'GY-M02C3',
    name: '周屿',
    tags: '男 · 25-35 · 东亚 · 小麦 · 立体',
    img: '/demo/model-zhou.jpg',
  },
  {
    id: 'GY-M03F1',
    name: '林夏 · 素颜',
    tags: '女 · 25-35 · 东亚 · 白皙 · 淡颜',
    img: '/demo/model-lin-neutral.jpg',
  },
  {
    id: 'GY-M04B9',
    name: '阿青',
    tags: '女 · 18-25 · 东亚 · 自然 · 圆脸',
    img: '/demo/outfit.jpg',
  },
  {
    id: 'GY-M05D2',
    name: '小满',
    tags: '女 · 25-35 · 东亚 · 白皙 · 标准',
    img: '/demo/fashion.jpg',
  },
];

/** 模特 / 服装 / 场景库的维度筛选 */
export const DIMENSIONS: Record<'models' | 'outfits' | 'scenes', [string, string[]][]> = {
  models: [
    ['基础信息', ['性别', '年龄', '地域特征', '肤色', '身材', '身高感']],
    ['面部', ['脸型', '五官', '妆容', '发型', '发色']],
    ['风格', ['模特风格']],
    ['适用场景', ['模特适用场景']],
  ],
  outfits: [['服装', ['穿搭风格', '品类', '颜色', '材质', '版型', '功能']]],
  scenes: [['场景', ['空间类型', '地域环境', '季节', '天气', '背景风格']]],
};
