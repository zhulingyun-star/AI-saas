import { Fragment, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fileUrl } from '../../api';
import { useWorkspace } from '../../components/UI';
import { useListNavigation, useListPage } from '../../gy/listNavigation';
import ProductsNav from './ProductsNav';
import { I } from '../../dz/Icon';
import { A, Pager } from '../../dz/Pager';
import {
  analysisLabel,
  folderPath,
  folderScope,
  needsReview,
  useLibrary,
  useRefreshLibrary,
  type ProductItem,
} from './data';

const SIZES = [10, 20, 50];
type View = 'all' | 'spu' | 'sku';

/** 12-08 10:24 */
function stamp(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function updatedAt(p: ProductItem) {
  return [p.info?.analysis?.analyzedAt, ...p.group.assets.map((a) => a.createdAt + 'Z')]
    .filter(Boolean)
    .sort()
    .pop();
}
const num = (n: number) => n.toLocaleString('en-US');
/** 性别：建档时填的优先，没填再从商品分析的目标人群里读（写了男、女还是都有） */
function genderOf(p: ProductItem) {
  if (p.info?.spec?.gender) return p.info.spec.gender;
  const t = p.info?.analysis?.audience ?? '';
  const m = /男/.test(t);
  const f = /女/.test(t);
  return m && f ? '男女同款' : m ? '男款' : f ? '女款' : '';
}
/** 品类：分析写的品类取第一段（「服装-上装/T恤」→「服装」） */
function categoryOf(p: ProductItem) {
  if (p.info?.spec?.category) return p.info.spec.category;
  const c = p.info?.analysis?.category?.trim() ?? '';
  return c.split(/[-（(/·]/)[0].trim() || c;
}
/** 状态（设计稿商品库）：已锁形（分析结果已核对）/ 待核对（有结果没核对、分析中、资料改过）/ 分析失败 / 基础建档（只建了档，还没分析） */
function stateOf(p: ProductItem) {
  const [, tone] = analysisLabel(p);
  return tone === 'ok'
    ? '已锁形'
    : tone === 'none'
      ? '基础建档'
      : tone === 'bad'
        ? '分析失败'
        : '待核对';
}
const STATES = ['已锁形', '待核对', '分析失败', '基础建档'];
/** 建档里的规格行（老商品没有建档时当作一个默认规格） */
const skusOf = (p: ProductItem) => (p.info?.spec?.skus ?? []).filter((r) => r.spec || r.sku);
const yuan = (v: string) => (v ? `¥${v}` : '');
/** 价格：所有规格的到手价（有活动价用活动价）取区间，划线价是最高原价 */
function priceOf(p: ProductItem): { now: string; was: string } | null {
  const rows = skusOf(p);
  const nums = (xs: string[]) => xs.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  const now = nums(rows.map((r) => r.promoPrice || r.price));
  if (!now.length) return null;
  const lo = Math.min(...now);
  const hi = Math.max(...now);
  const orig = nums(rows.filter((r) => r.promoPrice).map((r) => r.price));
  return {
    now: lo === hi ? `¥${lo}` : `¥${lo}–${hi}`,
    was: orig.length ? `¥${Math.max(...orig)}` : '',
  };
}

/**
 * 商品库：上面一排聚合视图页签，左边商品导航（文件夹两层 + 待核对），右边搜索、商品表和翻页。
 * 现在每个商品只有一个规格；价格还没有数据，先显示「—」。
 */
export default function ProductList() {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const refresh = useRefreshLibrary();
  const [params, setParams] = useSearchParams();
  const { folders, products, isPending, error } = useLibrary();
  const query = params.get('q') ?? '';
  const view: View =
    params.get('view') === 'spu' || params.get('view') === 'sku'
      ? (params.get('view') as View)
      : 'all';
  const size = SIZES.includes(Number(params.get('size'))) ? Number(params.get('size')) : SIZES[0];
  const folder = params.get('folder') ?? 'all';
  const [open, setOpen] = useState<Set<string>>(new Set());
  // 设计稿默认展开第一行商品的规格；用户点过以后就按用户的
  const autoOpened = useRef(false);

  const setParam = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const folderObj = folders.find((f) => f.id === folder);
  const scope = folderObj ? folderScope(folders, folderObj.id) : null;
  const inView = products.filter((p) =>
    folder === 'all'
      ? true
      : folder === 'unfiled'
        ? !p.folderId
        : folder === 'pending'
          ? needsReview(p)
          : !!p.folderId && !!scope?.has(p.folderId),
  );
  const q = query.trim().toLowerCase();
  const searched = inView.filter(
    (p) => !q || `${p.group.productName} ${p.group.sku}`.toLowerCase().includes(q),
  );
  const genders = ['男款', '女款', '男女同款'].filter((g) =>
    searched.some((p) => genderOf(p) === g),
  );
  const cats = [...new Set(searched.map(categoryOf).filter(Boolean))];
  const states = STATES.filter((x) => searched.some((p) => stateOf(p) === x));
  const g = genders.includes(params.get('g') ?? '') ? params.get('g') : null;
  const cat = cats.includes(params.get('cat') ?? '') ? params.get('cat') : null;
  const st = states.includes(params.get('st') ?? '') ? params.get('st') : null;
  const rows = searched.filter(
    (p) =>
      (!g || genderOf(p) === g) && (!cat || categoryOf(p) === cat) && (!st || stateOf(p) === st),
  );
  const page = useListPage(rows, size);
  const firstKey = page.rows[0]?.key;
  useEffect(() => {
    if (autoOpened.current || !firstKey || view === 'sku') return;
    autoOpened.current = true;
    setOpen(new Set([firstKey]));
  }, [firstKey, view]);
  const list = useListNavigation(!isPending);
  const title = folderObj
    ? folderPath(folders, folderObj.id)
    : folder === 'unfiled'
      ? '未分类'
      : folder === 'pending'
        ? '分析待核对'
        : '全部商品';
  const pending = products.filter(needsReview).length;
  const skuCount = products.filter((p) => p.group.sku).length;
  const newLink = folderObj ? `/products/new?folder=${folderObj.id}` : '/products/new';

  const openDetail = (p: ProductItem) => {
    list.remember();
    navigate(`/products/${p.anchorId}`, { state: list.state });
  };
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const tabs: { key: string; label: string; count: number; on: boolean; go: () => void }[] = [
    {
      key: 'all',
      label: '全部商品',
      count: products.length,
      on: folder !== 'pending' && view === 'all',
      go: () =>
        setParam({
          view: null,
          folder: folder === 'pending' ? null : folder === 'all' ? null : folder,
        }),
    },
    {
      key: 'spu',
      label: 'SPU 聚合',
      count: products.length,
      on: folder !== 'pending' && view === 'spu',
      go: () =>
        setParam({
          view: 'spu',
          folder: folder === 'pending' ? null : folder === 'all' ? null : folder,
        }),
    },
    {
      key: 'sku',
      label: 'SKU 明细',
      count: skuCount,
      on: folder !== 'pending' && view === 'sku',
      go: () =>
        setParam({
          view: 'sku',
          folder: folder === 'pending' ? null : folder === 'all' ? null : folder,
        }),
    },
    {
      key: 'review',
      label: '分析待核对',
      count: pending,
      on: folder === 'pending',
      go: () => setParam({ folder: 'pending' }),
    },
  ];

  /** 操作列：已核对去出片；待核对、失败去核对；还没分析去分析 */
  const ops = (p: ProductItem, withEdit: boolean) => {
    const [, tone] = analysisLabel(p);
    const edit = withEdit && (
      <A className="op-sub" onClick={() => openDetail(p)}>
        编辑
      </A>
    );
    if (tone === 'ok')
      return (
        <>
          <A className="op-main" onClick={() => navigate(`/p/new?product=${p.anchorId}`)}>
            去出片
          </A>
          {edit}
        </>
      );
    if (tone === 'none')
      return (
        <>
          <A className="op-main" onClick={() => openDetail(p)}>
            AI 锁形
          </A>
          {edit}
        </>
      );
    return (
      <>
        <A className="op-warn" onClick={() => navigate(`/products/${p.anchorId}/review`)}>
          去核对
        </A>
        {edit}
      </>
    );
  };
  const status = (p: ProductItem) => {
    const [label, tone] = analysisLabel(p);
    const cls = tone === 'ok' ? ' is-ok' : tone === 'none' ? '' : ' is-warn';
    return (
      <span className={`st${cls}`} title={label}>
        <i />
        {stateOf(p)}
      </span>
    );
  };
  const images = (p: ProductItem) =>
    p.images.length ? (
      <div className="mini-imgs">
        {p.images.slice(0, 2).map((a) => (
          <img
            key={a.id}
            className="mini-slot"
            src={fileUrl(client.id, a.id)}
            alt=""
            loading="lazy"
          />
        ))}
        {p.images.length > 2 && <span className="more num">+{p.images.length - 2}</span>}
      </div>
    ) : (
      <span className="muted">未上传</span>
    );
  const chipRow = (
    label: string,
    key: string,
    on: string | null,
    items: string[],
    of: (p: ProductItem) => string,
  ) => (
    <div className="chip-row" role="group" aria-label={`按${label}筛选`}>
      <span className="chip-label">{label}</span>
      <A
        className={`chip${!on ? ' is-active' : ''}`}
        pressed={!on}
        onClick={() => setParam({ [key]: null })}
      >
        全部
        {key === 'g' && (
          <>
            {' '}
            <em className="num">{searched.length}</em>
          </>
        )}
      </A>
      {items.map((x) => (
        <A
          key={x}
          className={`chip${on === x ? ' is-active' : ''}`}
          pressed={on === x}
          onClick={() => setParam({ [key]: x })}
        >
          {x} <em className="num">{searched.filter((p) => of(p) === x).length}</em>
        </A>
      ))}
      {!items.length && <span className="chip-none">商品分析里还没有这项</span>}
    </div>
  );
  const empty = error
    ? `商品库加载失败：${(error as Error).message}`
    : isPending
      ? '正在加载商品…'
      : !products.length
        ? '还没有商品，点「新建 SPU」添加'
        : inView.length
          ? '没有找到匹配的商品'
          : folder === 'pending'
            ? '没有要核对的商品'
            : '这个文件夹还没有商品';

  return (
    <section className="dz-view view-products">
      <h1 className="sr-only">{title}</h1>
      <div className="lib-tabs-wrap">
        <nav className="lib-tabs" aria-label="商品聚合视图">
          {tabs.map((t) => (
            <A
              key={t.key}
              className={`lib-tab${t.on ? ' is-active' : ''}`}
              pressed={t.on}
              onClick={t.go}
            >
              {t.label} <em className="num">{num(t.count)}</em>
            </A>
          ))}
        </nav>
        <A className="lib-refresh" label="刷新" onClick={() => void refresh()}>
          <I n="refresh" size="sm" />
        </A>
      </div>
      <div className="body-frame">
        <ProductsNav
          current={folder}
          onSelect={(f) =>
            setParam(
              f === 'pending'
                ? { folder: 'pending' }
                : { folder: f === 'all' ? null : f, view: null },
            )
          }
        />
        <main className="main">
          <form
            className="toolbar"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <label className="search-box">
              <I n="search" size="sm" />
              <input
                type="search"
                aria-label="搜索商品"
                placeholder="搜索商品名称、货号或 SKU 编号"
                value={query}
                onChange={(e) => setParam({ q: e.target.value })}
              />
            </label>
            <button type="submit" className="btn-dark">
              搜索
            </button>
            <button type="button" className="btn-outline" disabled title="批量导入暂未开放">
              <I n="upload" size="sm" />
              <span>批量导入</span>
            </button>
            <button type="button" className="btn-dark" onClick={() => navigate(newLink)}>
              <I n="plus" size="sm" />
              <span>新建 SPU</span>
            </button>
          </form>

          <div className="filter-chips">
            {chipRow('性别', 'g', g, genders, genderOf)}
            {chipRow('品类', 'cat', cat, cats, categoryOf)}
            {chipRow('状态', 'st', st, states, stateOf)}
          </div>

          <section className="table-card">
            <table className="goods-table">
              <thead>
                <tr>
                  <th>{view === 'sku' ? '商品与 SKU' : '商品与 SPU'}</th>
                  <th>规格</th>
                  <th>图片</th>
                  <th>品类</th>
                  <th>性别</th>
                  <th className="num">价格</th>
                  <th>商品分析</th>
                  <th>更新</th>
                  <th className="col-op">操作</th>
                </tr>
              </thead>
              <tbody>
                {!page.rows.length ? (
                  <tr className="is-empty">
                    <td colSpan={9}>{empty}</td>
                  </tr>
                ) : (
                  page.rows.map((p) => {
                    const expanded = view !== 'sku' && open.has(p.key);
                    const when = stamp(updatedAt(p));
                    const gender = genderOf(p);
                    return (
                      <Fragment key={p.key}>
                        <tr
                          className={expanded ? 'is-spu' : undefined}
                          tabIndex={0}
                          aria-label={`查看商品 ${p.group.productName}`}
                          onClick={() => openDetail(p)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.currentTarget === e.target) openDetail(p);
                          }}
                        >
                          <td>
                            <div className="prod-cell">
                              {view !== 'sku' && (
                                <button
                                  type="button"
                                  className="chev-btn"
                                  aria-label={expanded ? '收起规格' : '展开规格'}
                                  aria-expanded={expanded}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggle(p.key);
                                  }}
                                >
                                  <I
                                    n={expanded ? 'chev-d' : 'chev-r'}
                                    size="xs"
                                    className={expanded ? 'chev-open' : 'chev'}
                                  />
                                </button>
                              )}
                              {p.group.cover.mime.startsWith('image/') ? (
                                <img
                                  className="thumb"
                                  src={fileUrl(client.id, p.group.cover.id)}
                                  alt=""
                                  loading="lazy"
                                />
                              ) : (
                                <span className="thumb is-empty">待补图</span>
                              )}
                              <div className="prod-info">
                                <b title={p.group.productName}>{p.group.productName}</b>
                                <small className="num">
                                  {p.info?.spec?.brand
                                    ? `SPU-${p.info.spec.spuCode || p.group.sku} · ${p.info.spec.brand}`
                                    : [
                                        p.group.sku || 'SKU 未设置',
                                        folderObj ? null : folderPath(folders, p.folderId),
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </small>
                              </div>
                            </div>
                          </td>
                          <td className="muted">
                            {view === 'sku' ? '默认规格' : `${Math.max(1, skusOf(p).length)} 个规格`}
                          </td>
                          <td>{images(p)}</td>
                          <td title={p.info?.analysis?.category}>
                            {categoryOf(p) || <span className="muted">—</span>}
                          </td>
                          <td>{gender || <span className="muted">—</span>}</td>
                          <td className="num price">
                            {(() => {
                              const pr = priceOf(p);
                              return pr ? (
                                <>
                                  {pr.now}
                                  {pr.was && <s className="was">{pr.was}</s>}
                                </>
                              ) : (
                                <span className="muted">—</span>
                              );
                            })()}
                          </td>
                          <td>{status(p)}</td>
                          <td className="muted num">{when}</td>
                          <td className="col-op" onClick={(e) => e.stopPropagation()}>
                            {ops(p, true)}
                          </td>
                        </tr>
                        {expanded &&
                          (skusOf(p).length ? skusOf(p) : [null]).map((r, i) => (
                            <tr key={r?.sku || i} className="is-sku">
                              <td>
                                <div className="sku-indent">
                                  <b>{r?.spec || '默认规格'}</b>
                                  <small className="num">{r?.sku || p.group.sku || 'SKU 未设置'}</small>
                                </div>
                              </td>
                              <td className="muted">{r?.note || (i === 0 ? '主推规格' : '常规')}</td>
                              <td className="muted num">
                                {r?.images
                                  ? `${r.images} 图${Number(r.videos) > 0 ? ` · ${r.videos} 视频` : ''}`
                                  : `${p.images.length} 图`}
                              </td>
                              <td className="muted">—</td>
                              <td className="muted">{gender || '—'}</td>
                              <td className="num price">
                                {r ? (
                                  <>
                                    {yuan(r.promoPrice || r.price) || '—'}
                                    {r.promoPrice && r.price && <s className="was">{yuan(r.price)}</s>}
                                  </>
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td>{status(p)}</td>
                              <td className="muted num">{when}</td>
                              <td className="col-op" onClick={(e) => e.stopPropagation()}>
                                {ops(p, false)}
                              </td>
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
            {!isPending && !!rows.length && (
              <Pager
                total={page.count}
                page={page.page}
                size={size}
                onPage={page.go}
                onSize={(n) => setParam({ size: n === SIZES[0] ? null : String(n) })}
                sizes={SIZES}
                label="分页"
                jump
              />
            )}
          </section>
        </main>
      </div>
    </section>
  );
}
