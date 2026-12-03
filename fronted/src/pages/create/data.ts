import { WIKI } from '../knowledge/data';

/** 「对话 + 确认」创作页的示例数据。简易、短剧、专业三种预设共用同一套界面，只是引导的问题和产出的结构不同。 */

export type Preset = 'simple' | 'drama' | 'pro';
export const PRESET_LABEL: Record<Preset, string> = { simple: '简易', drama: '短剧', pro: '专业' };

/** 商品按「款（SPU）→ 规格（SKU）」两层：卖点和基础信息挂在 SKU 上，没有的沿用款上的。 */
export const SPUS = [
  {
    id: 'spu1',
    name: '轻羽羽绒服',
    skus: [
      {
        id: 'QY-DJ-01-BK',
        name: '黑色 · 短款',
        img: '/demo/fashion.jpg',
        points: ['整件不到 700g', '防泼水面料', '帽子和毛领可拆', '90% 白鸭绒'],
      },
      {
        id: 'QY-DJ-01-WH',
        name: '米白 · 短款',
        img: '/demo/outfit.jpg',
        points: ['整件不到 700g', '防泼水面料', '浅色不显脏涂层'],
      },
    ],
  },
  {
    id: 'spu2',
    name: '跑跳缓震跑鞋',
    skus: [
      {
        id: 'PT-RS-03-GY',
        name: '灰色 · 男款',
        img: '/demo/shoe.jpg',
        points: ['中底回弹 70%', '单只 230g', '宽楦不挤脚'],
      },
    ],
  },
];
export type Sku = (typeof SPUS)[number]['skus'][number];

/** 知识库「热点」分类里的条目，短剧可以挑 1 到多条融进剧情 */
export const HOTS = WIKI.filter((w) => w.cat === '当前热点').map((w) => w.title);

export interface Question {
  key: string;
  ask: string;
  /** 'points' = 用当前 SKU 的卖点当选项；'hots' = 用知识库热点 */
  options: string[] | 'points' | 'hots';
  multi?: boolean;
  optional?: boolean;
  label: string;
}

export const QUESTIONS: Record<Preset, Question[]> = {
  simple: [
    { key: 'point', label: '主打卖点', ask: '本条视频主打哪项卖点？最多选择两项。', options: 'points', multi: true },
    {
      key: 'who',
      label: '拍给谁看',
      ask: '目标人群是谁？',
      options: ['通勤的上班族', '怕冷的学生', '给爸妈买的人', '爱拍照的女生'],
    },
    {
      key: 'hook',
      label: '开头',
      ask: '开头采用哪种切入方式？',
      options: ['直接上手称重', '下雨天不打伞', '和旧羽绒服对比', '一句扎心的话'],
    },
  ],
  drama: [
    {
      key: 'cast',
      label: '人物',
      ask: '主要人物及其关系？',
      options: ['闺蜜两人', '情侣', '同事', '母女'],
    },
    {
      key: 'when',
      label: '时间和场景',
      ask: '故事发生的时间与场景？',
      options: ['下班的地铁口', '周末逛街', '下雪的小区楼下', '公司年会前'],
    },
    {
      key: 'plot',
      label: '剧情',
      ask: '剧情走向？',
      options: ['反转打脸', '甜一点', '好笑的误会', '暖心'],
    },
    {
      key: 'hot',
      label: '融入热点',
      ask: '是否融入当前热点？选项来自知识库「热点」分类，可跳过。',
      options: 'hots',
      multi: true,
      optional: true,
    },
  ],
  pro: [
    { key: 'point', label: '主打卖点', ask: '本条视频主打哪项卖点？', options: 'points', multi: true },
    {
      key: 'struct',
      label: '结构',
      ask: '采用哪种内容结构？',
      options: ['痛点 → 证明 → 行动', '对比测评', '场景代入', '口播 + 细节'],
    },
    {
      key: 'hook',
      label: '前 3 秒',
      ask: '前 3 秒呈现什么内容？',
      options: ['商品特写 + 一句结论', '反常识画面', '提问开场', '结果先行'],
    },
  ],
};

export const LAYERS = ['方向', '剧本', '分镜', '出片'] as const;

export const SCRIPT: Record<Preset, [string, string][]> = {
  simple: [
    ['开头', '（手拎起羽绒服放上厨房秤）不到 700 克。'],
    ['卖点', '这么轻，是因为充的是 90% 白鸭绒，不靠厚度靠蓬松。'],
    ['证明', '（水杯倒在袖子上，水珠滚落）小雨小雪，抖一下就干。'],
    ['场景', '早高峰挤地铁，不闷不压肩。'],
    ['收尾', '轻羽羽绒服，轻到忘记穿着。'],
  ],
  drama: [
    ['小满', '（裹成粽子）今天零下五度，你就穿这个？'],
    ['阿宁', '（单手拎起外套）你掂掂。'],
    ['小满', '……这么轻？那肯定不暖和。'],
    ['旁白', '十分钟后，下起了第一场雪。'],
    ['小满', '（发抖）借我穿一下。'],
    ['阿宁', '（把帽子拆下来递过去）帽子先给你，剩下的自己买。'],
  ],
  pro: [
    ['0–3s', '商品特写放上秤，字幕：不到 700g。'],
    ['3–7s', '口播：轻不等于不暖，90% 白鸭绒靠蓬松锁温。'],
    ['7–11s', '泼水测试，水珠滚落，慢动作。'],
    ['11–15s', '上身通勤场景 + 行动引导。'],
  ],
};

export const SHOTS = [
  { view: '近景 · 俯拍', pic: '手把羽绒服放上厨房秤，读数停在 690g', line: '不到 700 克。' },
  { view: '特写', pic: '手指按压衣身，松开后迅速回弹', line: '90% 白鸭绒，靠蓬松不靠厚。' },
  { view: '特写 · 慢动作', pic: '水倒在袖口，水珠成串滚落', line: '小雨小雪，抖一下就干。' },
  { view: '中景 · 跟拍', pic: '早高峰地铁口，模特穿着走出人群', line: '挤地铁也不闷、不压肩。' },
  { view: '中景', pic: '模特拆下帽子和毛领，换一种穿法', line: '拆掉帽子，又是一件。' },
  { view: '全景', pic: '初雪街头，模特回头，商品名字幕出现', line: '轻羽羽绒服，轻到忘记穿着。' },
];
