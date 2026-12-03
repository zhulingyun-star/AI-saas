/** 投放台的示例数据（界面先行，还没接千川接口）。页面上会标「示例数据」。 */

export const DAYS = ['11/26', '11/27', '11/28', '11/29', '11/30', '12/01', '12/02'];
export const SPEND = [820, 1040, 760, 690, 910, 640, 588];
export const NET = [3120, 3980, 2410, 2550, 3300, 2210, 2335];
export const IMPRESS = [14200, 15800, 12900, 13100, 14600, 13300, 13998];
export const CLICKS = [610, 700, 530, 560, 640, 540, 587];

export const QC_CARDS = [
  { label: '整体消耗', value: '5,448.46', unit: '元', delta: -48.0, icon: 'wallet' },
  { label: '整体成交金额', value: '21,741.00', unit: '元', delta: -51.9, icon: 'coin' },
  { label: '整体成交订单数', value: '194', unit: '', delta: -32.9, icon: 'bag' },
  { label: '净成交金额', value: '19,905.00', unit: '元', delta: -53.2, icon: 'receipt' },
  { label: '净成交 ROI', value: '3.65', unit: '', delta: -10.1, icon: 'trend' },
] as const;
export const SHOP_CARDS = [
  { label: '整体消耗', value: '4,162.76', unit: '元', icon: 'wallet' },
  { label: '整体成交金额', value: '18,337.50', unit: '元', icon: 'coin' },
  { label: '净成交金额', value: '17,423.80', unit: '元', icon: 'receipt' },
  { label: '净成交 ROI', value: '4.19', unit: '', icon: 'trend' },
] as const;

export const FUNNEL = [
  { label: '曝光次数', value: 97898, rate: null },
  { label: '点击次数', value: 4167, rate: { label: '点击率', value: '4.26%', delta: 4.5 } },
  { label: '成交单数', value: 194, rate: { label: '点击成交转化率', value: '4.66%', delta: 8.9 } },
  {
    label: '净成交单数',
    value: 180,
    rate: { label: '净成交订单结算率', value: '92.78%', delta: -1.8 },
  },
];

export const MATERIAL_STATS = [
  ['总素材数', '1,286'],
  ['已投放', '642'],
  ['未投放', '644'],
  ['有成交', '38'],
  ['有曝光无成交', '121'],
  ['无曝光无成交', '19'],
  ['没有回流数据', '464'],
] as const;

export const ACCOUNTS = [
  {
    name: '轻羽旗舰店-服饰',
    id: '1837612380252682',
    shop: '轻羽旗舰店',
    spend: 3120.4,
    gmv: 12890,
    net: 11820,
    roi: 3.79,
  },
  {
    name: '跑跳官方店-鞋类',
    id: '1808686401527124',
    shop: '跑跳官方店',
    spend: 2328.06,
    gmv: 8851,
    net: 8085,
    roi: 3.47,
  },
];

export const KIND_ROWS = [
  { name: '视频', gmv: 16320 },
  { name: '图片', gmv: 4890 },
  { name: '图文', gmv: 531 },
];

export const MATERIAL_ROWS = Array.from({ length: 8 }, (_, i) => ({
  id: `clip-${2400 - i}`,
  name: `1202-${['轻羽羽绒服', '跑跳缓震跑鞋', '露米修护面霜'][i % 3]}-${['主图', '卖点', '场景'][i % 3]}-${i + 1}`,
  img: ['/demo/fashion.jpg', '/demo/shoe.jpg', '/demo/beauty.jpg'][i % 3],
  account: ACCOUNTS[i % 2].name,
  roi: (4.6 - i * 0.37).toFixed(2),
  net: (3820 - i * 410).toFixed(2),
  orders: 32 - i * 3,
  settle: `${(95 - i * 1.3).toFixed(1)}%`,
  payRoi: (4.9 - i * 0.4).toFixed(2),
  gmv: (4100 - i * 420).toFixed(2),
  spend: (830 - i * 60).toFixed(2),
}));

export const PLANS = Array.from({ length: 6 }, (_, i) => ({
  id: `p${i}`,
  name: `${['轻羽羽绒服', '跑跳缓震跑鞋', '露米修护面霜'][i % 3]}-全域-${i + 1}`,
  pid: `17${(52088130 + i * 731).toString()}`,
  status: i % 4 === 3 ? '已暂停' : i === 5 ? '审核中' : '投放中',
  setting: i % 2 ? '控成本 · ROI 3.5' : '放量 · 日预算 800',
  tool: i % 3 === 0 ? '一键起量' : '—',
  spend: (980 - i * 110).toFixed(2),
  orders: 41 - i * 5,
  paid: (3820 - i * 380).toFixed(2),
  roi: (3.9 - i * 0.2).toFixed(2),
  cpo: (23.9 + i * 2.1).toFixed(2),
  coupon: (120 - i * 12).toFixed(2),
  gmv: (4010 - i * 400).toFixed(2),
}));

export const RECORDS = [
  {
    id: 'launch_081b7603',
    shop: '轻羽旗舰店 · 巨量千川',
    time: '2026-12-01 15:12',
    status: 'done',
    done: 49,
    ok: 49,
    total: 49,
  },
  {
    id: 'launch_809738f5',
    shop: '轻羽旗舰店 · 巨量千川',
    time: '2026-12-01 14:51',
    status: 'done',
    done: 32,
    ok: 30,
    total: 32,
  },
  {
    id: 'launch_7a10c4e2',
    shop: '跑跳官方店 · 巨量千川',
    time: '2026-12-02 10:05',
    status: 'running',
    done: 12,
    ok: 12,
    total: 40,
  },
  {
    id: 'launch_55e0d913',
    shop: '跑跳官方店 · 巨量千川',
    time: '2026-12-02 09:40',
    status: 'pending',
    done: 0,
    ok: 0,
    total: 18,
  },
] as const;
