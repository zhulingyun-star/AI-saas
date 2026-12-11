import GySelect from '../../gy/Select';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { post, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { Asset } from '../../types';
import { Btn, Card, Notice } from '../../gy/ui';
import { I } from '../../dz/Icon';
import { folderPath, useLibrary, useRefreshLibrary, type Analysis, type ProductSpec } from './data';
import ProductsNav from './ProductsNav';

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];
const CATEGORIES = ['上衣', '裤子', '鞋子', '配饰', '其他'];
const GENDERS = ['男款', '女款', '男女同款'];
const TONES = ['街头经典', '运动机能', '极简通勤', '限量联名'];
const STOCKS = ['现货', '预售', '缺货'] as const;
type Sku = NonNullable<ProductSpec['skus']>[number];
const emptySku = (): Sku => ({
  spec: '',
  sku: '',
  price: '',
  promoPrice: '',
  promoEnd: '',
  stock: '现货',
});
type Stage = 'fill' | 'run';
type StepState = 'wait' | 'now' | 'done' | 'fail';
const POINT_HINTS = [
  '例：经典复古廓形，百搭不过时',
  '例：翻毛皮拼接网布，透气耐穿',
  '例：EVA 中底，回弹缓震',
];

/** 把一段商品介绍按标点拆成短句，给人挑哪几句当卖点（本地拆分，不调模型） */
function splitIntro(text: string) {
  return [
    ...new Set(
      text
        .split(/[，。；;！!？?\n、]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 4 && s.length <= 40),
    ),
  ].slice(0, 12);
}

/**
 * 新建商品 SPU（设计稿 v-product-new）：上传素材 → 识别 / 填写 → 确认快照 → 提交建档。
 * AI 识别建档：提交后上传图片、保存档案并开始商品分析，分析好了去核对页确认（事实快照）；
 * 人工填写建档：只上传图片、保存档案，分析以后在商品详情里再做。
 */
export default function ProductNew() {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { folders } = useLibrary();
  const refresh = useRefreshLibrary();
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [cover, setCover] = useState(0);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [spec, setSpec] = useState<ProductSpec>({
    skus: [emptySku()],
    points: ['', '', ''],
    tones: [],
  });
  const [folderId, setFolderId] = useState(params.get('folder') ?? '');
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<Stage>('fill');
  const [steps, setSteps] = useState<StepState[]>(['wait', 'wait', 'wait', 'wait']);
  const [uploaded, setUploaded] = useState(0);
  const [error, setError] = useState('');
  const [anchor, setAnchor] = useState('');
  const [rejected, setRejected] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [how, setHow] = useState<'ai' | 'manual'>('ai');
  const manual = how === 'manual';
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  useEffect(() => {
    if (!folders.length || !folderId) return;
    if (!folders.some((f) => f.id === folderId)) setFolderId('');
  }, [folders, folderId]);

  const patch = (p: Partial<ProductSpec>) => setSpec((s) => ({ ...s, ...p }));
  const skus = spec.skus ?? [];
  const points = spec.points ?? ['', '', ''];
  const setSkuRow = (i: number, p: Partial<Sku>) =>
    patch({ skus: skus.map((r, n) => (n === i ? { ...r, ...p } : r)) });
  const add = (list: File[]) => {
    const ok = list.filter((f) => ACCEPT.includes(f.type));
    setRejected(ok.length < list.length ? '只能添加 JPG、PNG、WebP 图片，其他文件已跳过。' : '');
    if (ok.length) setFiles((cur) => [...cur, ...ok].slice(0, 30));
  };
  const filled = !!name.trim() && files.length > 0;
  const step = (i: number, s: StepState) => setSteps((cur) => cur.map((x, n) => (n === i ? s : x)));
  /** 存进后端的档案：空行、空卖点去掉 */
  const cleanSpec = (): ProductSpec => ({
    ...spec,
    spuCode: sku.trim(),
    skus: skus.filter((r) => r.spec.trim() || r.sku.trim() || r.price.trim()),
    points: points.map((p) => p.trim()).filter(Boolean),
  });

  const start = async (analyze: boolean) => {
    setStage('run');
    setError('');
    setSteps(['now', 'wait', 'wait', 'wait']);
    setUploaded(0);
    const groupId = crypto.randomUUID();
    const created: Asset[] = [];
    try {
      for (const file of files) {
        const body = new FormData();
        body.set('file', file);
        body.set('kind', 'PRODUCT');
        body.set('sku', sku.trim());
        body.set('tags', '');
        body.set('productName', name.trim());
        body.set('productGroupId', groupId);
        created.push(
          await request<Asset>(`/clients/${client.id}/assets`, { method: 'POST', body }),
        );
        setUploaded(created.length);
      }
      step(0, 'done');
      step(1, 'now');
      const first = created[0].id;
      setAnchor(first);
      if (cover > 0 && created[cover])
        await put(`/clients/${client.id}/product-groups/${first}/cover`, {
          assetId: created[cover].id,
        });
      if (folderId) await put(`/clients/${client.id}/product-groups/${first}/folder`, { folderId });
      await put(`/clients/${client.id}/product-groups/${first}/spec`, {
        spec: cleanSpec(),
        revision: 0,
      });
      await refresh();
      step(1, 'done');
      if (!analyze) {
        if (alive.current) navigate(`/products/${first}`);
        return;
      }
      step(2, 'now');
      await post<Analysis>(`/clients/${client.id}/product-groups/${first}/analysis`, { brief: '' });
      await poll(first);
    } catch (e) {
      if (!alive.current) return;
      setSteps((cur) => cur.map((x) => (x === 'now' ? 'fail' : x)));
      setError((e as Error).message);
      if (created.length) setAnchor(created[0].id);
      void refresh();
    }
  };
  const poll = async (first: string) => {
    for (;;) {
      if (!alive.current) return;
      const a = await request<Analysis>(`/clients/${client.id}/product-groups/${first}/analysis`);
      if (a.status === 'RUNNING') {
        step(2, 'done');
        step(3, 'now');
      }
      if (a.status === 'COMPLETED') {
        setSteps(['done', 'done', 'done', 'done']);
        await refresh();
        if (alive.current) navigate(`/products/${first}/review`, { state: { fromNew: true } });
        return;
      }
      if (a.status === 'FAILED')
        throw new Error(a.error || '分析没有成功，可以稍后在商品详情里重新分析');
      await new Promise((r) => setTimeout(r, 2000));
    }
  };

  const labels = manual
    ? ['上传商品图', '保存商品档案']
    : [
        '上传商品图',
        '保存商品档案',
        '排队等待分析',
        '读取图片，整理外观、材质、卖点和要确认的信息',
      ];
  const small = [`${uploaded} / ${files.length}`, '', '', ''];
  const at = stage === 'run' ? (manual ? 2 : 1) : files.length ? 1 : 0;
  const stepNames = manual
    ? ['上传素材', '填写信息', '提交建档']
    : ['上传素材', '识别 / 填写', '确认快照', '提交建档'];
  const pick = () => input.current?.click();
  const chips = (
    list: readonly string[],
    value: string | undefined,
    onPick: (v: string) => void,
    label: string,
  ) => (
    <div className="chips" role="group" aria-label={label}>
      {list.map((c) => (
        <button
          key={c}
          type="button"
          className={`fchip${value === c ? ' is-on' : ''}`}
          aria-pressed={value === c}
          onClick={() => onPick(value === c ? '' : c)}
        >
          {c}
        </button>
      ))}
    </div>
  );

  return (
    <section className="dz-view view-product-new">
      <div className="body-frame">
        <ProductsNav
          current="none"
          onSelect={(f) =>
            navigate(f === 'all' ? '/products' : `/products?folder=${encodeURIComponent(f)}`)
          }
        />
        <main className="main">
          <div className="crumb-row">
            <Link className="crumb-back" to="/products" aria-label="返回商品列表">
              <I n="chev-l" />
              <span>商品库</span>
            </Link>
            <span className="crumb-sep">/</span>
            <span className="crumb-now">新建商品</span>
          </div>
          <div className="page-head">
            <h1>新建商品 SPU</h1>
            <span className="head-note">先上传素材让 AI 识别，或直接进入人工建档</span>
          </div>
          <ol className="stepper" aria-label="新建商品进度">
            {stepNames.map((t, i) => (
              <li
                key={t}
                className={`step${i === at ? ' is-now' : i < at ? ' is-done' : ''}`}
                aria-current={i === at ? 'step' : undefined}
              >
                <i>{i < at ? '✓' : i + 1}</i>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <div className="mode-switch" role="radiogroup" aria-label="建档方式">
            <button
              type="button"
              role="radio"
              aria-checked={!manual}
              disabled={stage === 'run'}
              className={`mode-opt${!manual ? ' is-active' : ''}`}
              onClick={() => setHow('ai')}
            >
              <span className="mode-ic">
                <I n="spark" />
              </span>
              <span className="mode-txt">
                <b>AI 识别建档</b>
                <span>上传商品素材，AI 自动整理品类、外观、材质、卖点和不能夸大的说法</span>
              </span>
              <span className="mode-tag">推荐</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={manual}
              disabled={stage === 'run'}
              className={`mode-opt${manual ? ' is-active' : ''}`}
              onClick={() => setHow('manual')}
            >
              <span className="mode-ic">
                <I n="edit" />
              </span>
              <span className="mode-txt">
                <b>人工填写建档</b>
                <span>逐项填写基础信息、规格价格、素材与卖点，分析以后在商品详情里再做</span>
              </span>
            </button>
          </div>

          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={ACCEPT.join(',')}
            aria-label="选择商品图"
            onChange={(e) => {
              add(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = '';
            }}
          />
          <section className="ai-flow">
            <div className="flow-grid">
              <div
                className="upload-card"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  add(Array.from(e.dataTransfer.files));
                }}
              >
                <span className="upload-title">上传商品素材</span>
                <button
                  type="button"
                  className={`upload-zone${dragging ? ' is-over' : ''}`}
                  onClick={pick}
                >
                  <I n="upload" />
                  <b>{dragging ? '松开即可添加' : '拖拽或点击上传'}</b>
                  <span>
                    白底主图 / 多角度实拍 / 详情页截图，jpg · png · webp ≤ 30 张；建议 3–10
                    张，角度越全分析越准
                  </span>
                </button>
                <div className="upload-slots">
                  <span className={`slot${files.length ? ' is-filled' : ''}`}>
                    {files.length > 0 && <I n="check" size="xs" />}主图 ×{files.length ? 1 : 0}
                  </span>
                  <span className={`slot${files.length > 1 ? ' is-filled' : ''}`}>
                    {files.length > 1 && <I n="check" size="xs" />}多角度图 ×
                    {Math.max(0, files.length - 1)}
                  </span>
                </div>
                {!!files.length && (
                  <div className="preview-strip">
                    {files.map((f, i) => (
                      <span
                        key={`${f.name}-${f.size}-${i}`}
                        className={`pv-wrap${i === cover ? ' is-cover' : ''}`}
                      >
                        <button
                          type="button"
                          className="pv-pick"
                          aria-label={`把图片${i + 1}设为封面`}
                          aria-pressed={i === cover}
                          title={i === cover ? '封面' : '设为封面'}
                          onClick={() => setCover(i)}
                        >
                          {previews[i] && (
                            <img className="pv" src={previews[i]} alt={`图片${i + 1}`} />
                          )}
                        </button>
                        {i === cover && <span className="pv-tag">封面</span>}
                        <button
                          type="button"
                          className="pv-rm"
                          aria-label={`移除图片${i + 1}`}
                          onClick={() => {
                            setFiles((cur) => cur.filter((_, n) => n !== i));
                            setCover((c) => (i === c ? 0 : i < c ? c - 1 : c));
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {rejected && <p className="pn-warn">{rejected}</p>}
              </div>
              <div className="ai-result-card">
                <div className="ai-result-head">
                  <span className="ai-badge">
                    <I n="spark" size="xs" />
                    AI 识别结果
                  </span>
                  <span className="ai-meta num">
                    {manual ? '人工建档不做识别' : '提交后开始识别'}
                  </span>
                </div>
                <div className="ai-rows">
                  {(
                    [
                      ['识别品类', '品类和适合人群'],
                      ['外观材质', '颜色、版型、材质、看得到的细节'],
                      ['卖点建议', '看得出的卖点和卖点文案'],
                      ['待确认', '图片里看不出、需要人补充的信息'],
                      ['合规预警', '不能夸大的说法'],
                    ] as const
                  ).map(([k, v]) => (
                    <div className="ai-row" key={k}>
                      <span className="ai-k">{k}</span>
                      <span className="ai-v is-wait">{manual ? '—' : `待识别：${v}`}</span>
                    </div>
                  ))}
                </div>
                <div className="ai-actions">
                  <button
                    type="button"
                    className="btn-dark"
                    disabled={manual || !filled || stage === 'run'}
                    onClick={() => void start(true)}
                  >
                    <I n="spark" size="sm" />
                    <span>分析商品信息</span>
                  </button>
                  <span className="ai-note">分析好后进核对页逐条确认，确认的内容就是事实快照</span>
                </div>
              </div>
            </div>
          </section>

          <section className="form-flow">
            <div className="form-card">
              <div className="form-card-head">
                <b>基本信息</b>
                <span className="form-req">带 * 为必填</span>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="np-name">
                    商品名称 <i>*</i>
                  </label>
                  <input
                    id="np-name"
                    className="input"
                    value={name}
                    maxLength={100}
                    placeholder="例：新百伦 574 复古跑鞋"
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="np-brand">
                    品牌 <em>选填</em>
                  </label>
                  <input
                    id="np-brand"
                    className="input"
                    value={spec.brand ?? ''}
                    maxLength={200}
                    placeholder="例：新百伦"
                    onChange={(e) => patch({ brand: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="np-sku">
                    系列 / SPU 编号 <em>选填</em>
                  </label>
                  <input
                    id="np-sku"
                    className="input mono"
                    value={sku}
                    maxLength={100}
                    placeholder="可后补"
                    onChange={(e) => setSku(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>
                    品类 <em>选填</em>
                  </label>
                  {chips(CATEGORIES, spec.category, (v) => patch({ category: v }), '品类')}
                </div>
                <div className="field">
                  <label>
                    性别 <em>选填</em>
                  </label>
                  {chips(GENDERS, spec.gender, (v) => patch({ gender: v }), '性别')}
                </div>
                <div className="field">
                  <label htmlFor="np-barcode">
                    商品条码 <em>选填</em>
                  </label>
                  <input
                    id="np-barcode"
                    className="input mono"
                    value={spec.barcode ?? ''}
                    maxLength={200}
                    placeholder="EAN / UPC"
                    onChange={(e) => patch({ barcode: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="np-folder">
                    放进文件夹 <em>选填</em>
                  </label>
                  <GySelect
                    id="np-folder"
                    className="input"
                    value={folderId}
                    onChange={(e) => setFolderId(e.target.value)}
                  >
                    <option value="">未分类</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {folderPath(folders, f.id)}
                      </option>
                    ))}
                  </GySelect>
                </div>
              </div>
            </div>

            <div className="form-card">
              <div className="form-card-head">
                <b>规格与价格</b>
                <button
                  type="button"
                  className="head-link"
                  disabled={skus.length >= 50}
                  onClick={() => patch({ skus: [...skus, emptySku()] })}
                >
                  <I n="plus" size="xs" />
                  添加规格
                </button>
              </div>
              <div className="sku-table">
                <div className="sku-thead" aria-hidden="true">
                  <span>规格名（配色 + 尺码）</span>
                  <span>SKU 货号</span>
                  <span className="num">日常价</span>
                  <span className="num">大促价</span>
                  <span>活动截止</span>
                  <span>库存状态</span>
                  <span />
                </div>
                {skus.map((r, i) => (
                  <div className="sku-row" key={i}>
                    <input
                      className="input"
                      aria-label={`规格 ${i + 1} 规格名`}
                      placeholder="例：白/白 · 42 码"
                      maxLength={60}
                      value={r.spec}
                      onChange={(e) => setSkuRow(i, { spec: e.target.value })}
                    />
                    <input
                      className="input mono"
                      aria-label={`规格 ${i + 1} SKU 货号`}
                      placeholder="选填"
                      maxLength={60}
                      value={r.sku}
                      onChange={(e) => setSkuRow(i, { sku: e.target.value })}
                    />
                    <input
                      className="input num"
                      aria-label={`规格 ${i + 1} 日常价`}
                      placeholder="¥"
                      inputMode="decimal"
                      maxLength={60}
                      value={r.price}
                      onChange={(e) => setSkuRow(i, { price: e.target.value })}
                    />
                    <input
                      className="input num"
                      aria-label={`规格 ${i + 1} 大促价`}
                      placeholder="选填"
                      inputMode="decimal"
                      maxLength={60}
                      value={r.promoPrice}
                      onChange={(e) => setSkuRow(i, { promoPrice: e.target.value })}
                    />
                    <input
                      className="input"
                      aria-label={`规格 ${i + 1} 活动截止`}
                      placeholder="选填"
                      maxLength={60}
                      value={r.promoEnd}
                      onChange={(e) => setSkuRow(i, { promoEnd: e.target.value })}
                    />
                    {chips(
                      STOCKS,
                      r.stock,
                      (v) => setSkuRow(i, { stock: (v || '现货') as Sku['stock'] }),
                      `规格 ${i + 1} 库存状态`,
                    )}
                    <button
                      type="button"
                      className="row-del"
                      aria-label={`删除规格 ${i + 1}`}
                      onClick={() => patch({ skus: skus.filter((_, n) => n !== i) })}
                    >
                      <I n="trash" size="sm" />
                    </button>
                  </div>
                ))}
                {!skus.length && <p className="pn-empty">还没有规格，点右上「添加规格」</p>}
              </div>
            </div>

            <div className="form-card">
              <div className="form-card-head">
                <b>商品素材</b>
                <span className="form-req">白底主图是出片时认商品的依据，必传</span>
              </div>
              <div className="media-grid3">
                <button
                  type="button"
                  className={`media-slot${files.length ? ' is-filled' : ''}`}
                  onClick={pick}
                >
                  <I n={files.length ? 'check' : 'image'} />
                  <b>
                    白底主图 <i>*</i>
                  </b>
                  <span>
                    {files.length
                      ? `已选 · 封面是图片${cover + 1}`
                      : '1 张 · 建议 1200×1200 纯白底'}
                  </span>
                </button>
                <button
                  type="button"
                  className={`media-slot${files.length > 1 ? ' is-filled' : ''}`}
                  onClick={pick}
                >
                  <I n={files.length > 1 ? 'check' : 'image'} />
                  <b>多角度实拍</b>
                  <span>
                    {files.length > 1
                      ? `已选 ${files.length - 1} 张`
                      : '最多 30 张 · 正面 / 侧面 / 细节 / 吊牌'}
                  </span>
                </button>
                <div className="media-slot is-off" aria-disabled="true">
                  <I n="video" />
                  <b>演示视频</b>
                  <span>商品档案暂不支持视频，演示片可以放进参考视频库</span>
                </div>
              </div>
            </div>

            <div className="form-card">
              <div className="form-card-head">
                <b>卖点与合规</b>
                <span className="form-req">写脚本和分镜时会做广告用语检查</span>
              </div>
              <div className="smart-paste">
                <label className="sp-label" htmlFor="np-intro">
                  粘贴商品介绍全文，拆成短句后挑出关键卖点
                </label>
                <textarea
                  id="np-intro"
                  className="sp-box"
                  rows={3}
                  maxLength={3000}
                  value={spec.intro ?? ''}
                  placeholder="例：采用经典复古廓形，翻毛皮拼接网布鞋面透气耐穿，EVA 中底回弹缓震，日常通勤和街头穿搭都适用……"
                  onChange={(e) => patch({ intro: e.target.value })}
                />
                <div className="sp-foot">
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    disabled={!spec.intro?.trim()}
                    onClick={() => setHits(splitIntro(spec.intro ?? ''))}
                  >
                    <I n="scissors" size="sm" />
                    <span>拆成短句</span>
                  </button>
                  <span className="sp-note">
                    按标点拆分，不调用模型；点一句填进下面空着的卖点，原文保留可回改
                  </span>
                </div>
                {!!hits.length && (
                  <div className="sp-hits">
                    {hits.map((h) => (
                      <button
                        key={h}
                        type="button"
                        className={`hit-chip${points.includes(h) ? ' is-meta' : ''}`}
                        aria-pressed={points.includes(h)}
                        onClick={() => {
                          if (points.includes(h)) return;
                          const empty = points.findIndex((p) => !p.trim());
                          if (empty >= 0)
                            patch({ points: points.map((p, n) => (n === empty ? h : p)) });
                        }}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-grid">
                <div className="field span2">
                  <label>
                    核心卖点 <em>最多 3 条，按优先级排序</em>
                  </label>
                  {points.map((p, i) => (
                    <input
                      key={i}
                      className="input"
                      aria-label={`核心卖点 ${i + 1}`}
                      maxLength={200}
                      value={p}
                      placeholder={`${i + 1}. ${POINT_HINTS[i]}`}
                      onChange={(e) =>
                        patch({ points: points.map((x, n) => (n === i ? e.target.value : x)) })
                      }
                    />
                  ))}
                </div>
                <div className="field span2">
                  <label htmlFor="np-pain">
                    痛点场景 <em>选填</em>
                  </label>
                  <input
                    id="np-pain"
                    className="input"
                    maxLength={200}
                    value={spec.painScene ?? ''}
                    placeholder="例：通勤久站脚酸、小白鞋容易脏"
                    onChange={(e) => patch({ painScene: e.target.value })}
                  />
                </div>
                <div className="field span2">
                  <div className="compliance-tip">
                    <I n="alert" size="sm" />
                    <span>
                      不得使用「第一、最、100%」等极限词，不写治疗功效和效果承诺；不出现竞品品牌词。知识库里的禁用词会在写脚本时一起检查。
                    </span>
                  </div>
                </div>
                <div className="field">
                  <label>
                    品牌调性标签 <em>选填</em>
                  </label>
                  <div className="chips" role="group" aria-label="品牌调性标签">
                    {TONES.map((t) => {
                      const on = spec.tones?.includes(t) ?? false;
                      return (
                        <button
                          key={t}
                          type="button"
                          className={`fchip${on ? ' is-on' : ''}`}
                          aria-pressed={on}
                          onClick={() =>
                            patch({
                              tones: on
                                ? spec.tones?.filter((x) => x !== t)
                                : [...(spec.tones ?? []), t],
                            })
                          }
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="np-rule">
                    关联知识库规则 <em>选填</em>
                  </label>
                  <input
                    id="np-rule"
                    className="input"
                    maxLength={200}
                    value={spec.rule ?? ''}
                    placeholder="例：鞋类拍摄防竞品穿搭约束"
                    onChange={(e) => patch({ rule: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="form-card">
              <div className="form-card-head">
                <b>发布设置</b>
              </div>
              <div className="publish-row">
                <div className="pub-txt">
                  <b>AI 商品分析</b>
                  <span>
                    提交后读取图片，整理外观、材质、卖点和要确认的信息；会调用模型，每次调用都有记录
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!manual}
                  aria-label="提交后做 AI 商品分析"
                  className={`switch${!manual ? ' is-on' : ''}`}
                  disabled={stage === 'run'}
                  onClick={() => setHow(manual ? 'ai' : 'manual')}
                />
              </div>
              <div className="publish-row is-off">
                <div className="pub-txt">
                  <b>建档完成后通知项目组成员</b>
                  <span>站内通知还没接入，暂时不能开</span>
                </div>
                <span className="switch" aria-hidden="true" />
              </div>
              <div className="pn-need">
                <span className={name.trim() ? 'ok' : ''}>
                  {name.trim() ? '✓' : '·'} 填写商品名称
                </span>
                <span className={files.length ? 'ok' : ''}>
                  {files.length ? '✓' : '·'} 上传至少 1 张商品图
                  {files.length ? `（已选 ${files.length} 张）` : ''}
                </span>
                {folderId && <span>会放进「{folderPath(folders, folderId)}」</span>}
              </div>
              <div className="publish-actions">
                <button
                  type="button"
                  className="btn-outline"
                  disabled={!filled || stage === 'run'}
                  onClick={() => void start(false)}
                >
                  保存草稿
                </button>
                <button
                  type="button"
                  className="btn-dark"
                  disabled={!filled || stage === 'run'}
                  onClick={() => void start(!manual)}
                >
                  <I n="check" size="sm" />
                  <span>提交建档</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
      {stage === 'run' && (
        <div className="gy-overlay">
          <Card className="gy-dialog" role="dialog" aria-modal="true" aria-label="正在分析">
            <h3>{error ? '没能完成' : `正在处理 ${files.length} 张图片`}</h3>
            <div className="gy-steps">
              {labels.map((t, i) => (
                <div key={t} className={`gy-step ${steps[i]}`}>
                  <span className="gy-step-dot">
                    {steps[i] === 'done' ? '✓' : steps[i] === 'fail' ? '!' : ''}
                  </span>
                  {t}
                  {small[i] && <small>{small[i]}</small>}
                </div>
              ))}
            </div>
            {error ? (
              <>
                <Notice tone="error">{error}</Notice>
                <div className="gy-dialog-foot">
                  {anchor ? (
                    <Btn variant="primary" onClick={() => navigate(`/products/${anchor}`)}>
                      先保存，去商品详情
                    </Btn>
                  ) : (
                    <Btn variant="primary" onClick={() => setStage('fill')}>
                      返回修改
                    </Btn>
                  )}
                </div>
              </>
            ) : (
              <div className="gy-row" style={{ justifyContent: 'space-between' }}>
                <span className="gy-fine">可以先离开，分析在后台继续。</span>
                {anchor && (
                  <Btn size="xs" variant="ghost" onClick={() => navigate(`/products/${anchor}`)}>
                    先去看商品
                  </Btn>
                )}
              </div>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
