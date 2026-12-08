import { Fragment, useState, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCw,
  Search,
  Upload,
} from 'lucide-react';
import { fileUrl } from '../../api';
import { useWorkspace } from '../../components/UI';
import { useListNavigation, useListPage } from '../../gy/listNavigation';
import ProductSidebar from './Sidebar';
import {
  analysisLabel,
  folderPath,
  folderScope,
  needsReview,
  useLibrary,
  useRefreshLibrary,
  type ProductItem,
} from './data';
import './list.css';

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
  const [jump, setJump] = useState('');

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
  const rows = inView.filter(
    (p) => !q || `${p.group.productName} ${p.group.sku}`.toLowerCase().includes(q),
  );
  const page = useListPage(rows, size);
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
  const stop = (e: MouseEvent, fn: () => void) => {
    e.stopPropagation();
    fn();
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
      <button type="button" className="pl-op-sub" onClick={(e) => stop(e, () => openDetail(p))}>
        编辑
      </button>
    );
    if (tone === 'ok')
      return (
        <>
          <button
            type="button"
            className="pl-op-main"
            onClick={(e) => stop(e, () => navigate(`/p/new?product=${p.anchorId}`))}
          >
            去出片
          </button>
          {edit}
        </>
      );
    if (tone === 'none')
      return (
        <>
          <button
            type="button"
            className="pl-op-main"
            onClick={(e) => stop(e, () => openDetail(p))}
          >
            去分析
          </button>
          {edit}
        </>
      );
    return (
      <>
        <button
          type="button"
          className="pl-op-warn"
          onClick={(e) => stop(e, () => navigate(`/products/${p.anchorId}/review`))}
        >
          去核对
        </button>
        {edit}
      </>
    );
  };
  const status = (p: ProductItem) => {
    const [label, tone] = analysisLabel(p);
    const cls = tone === 'ok' ? ' is-ok' : tone === 'none' ? '' : ' is-warn';
    return (
      <span className={`pl-st${cls}`}>
        <i />
        {label}
      </span>
    );
  };
  const images = (p: ProductItem) =>
    p.images.length ? (
      <span className="pl-minis">
        {p.images.slice(0, 3).map((a) => (
          <img key={a.id} src={fileUrl(client.id, a.id)} alt="" loading="lazy" />
        ))}
        {p.images.length > 3 && <span className="pl-more">+{p.images.length - 3}</span>}
      </span>
    ) : (
      <span className="pl-muted">没有图片</span>
    );

  const pageNums = [
    ...new Set([1, 2, 3, 4, 5, page.page - 1, page.page, page.page + 1, page.pages]),
  ]
    .filter((n) => n > 0 && n <= page.pages)
    .sort((a, b) => a - b);

  return (
    <div className="pl gy-new gy-product-list">
      <h1 className="sr-only">{title}</h1>
      <div className="pl-tabrow">
        <nav className="pl-tabs" aria-label="商品聚合视图">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              className={t.on ? 'on' : ''}
              aria-pressed={t.on}
              onClick={t.go}
            >
              {t.label} <em>{num(t.count)}</em>
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="pl-refresh"
          aria-label="刷新"
          title="刷新"
          onClick={() => refresh()}
        >
          <RotateCw size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="pl-body">
        <aside className="pl-gnav" aria-label="商品导航">
          <ProductSidebar embedded />
        </aside>
        <div className="pl-main">
          <form
            className="pl-toolbar"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <label className="pl-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                aria-label="搜索商品"
                placeholder="搜索商品名称、货号或 SKU 编号"
                value={query}
                onChange={(e) => setParam({ q: e.target.value })}
              />
            </label>
            <button type="submit" className="pl-btn-dark">
              搜索
            </button>
            <button type="button" className="pl-btn-outline" disabled title="批量导入暂未开放">
              <Upload size={14} aria-hidden="true" />
              <span>批量导入</span>
            </button>
            <button type="button" className="pl-btn-dark" onClick={() => navigate(newLink)}>
              <Plus size={14} aria-hidden="true" />
              <span>新建 SPU</span>
            </button>
          </form>

          <section className="pl-card">
            <table className="pl-table">
              <thead>
                <tr>
                  <th>{view === 'sku' ? '商品与 SKU' : '商品与 SPU'}</th>
                  <th>规格</th>
                  <th>图片</th>
                  <th>品类</th>
                  <th className="num">价格</th>
                  <th>商品分析</th>
                  <th className="num">关联项目</th>
                  <th>更新</th>
                  <th className="pl-col-op">操作</th>
                </tr>
              </thead>
              <tbody>
                {error ? (
                  <tr>
                    <td colSpan={9} className="pl-empty">
                      商品库加载失败：{(error as Error).message}
                    </td>
                  </tr>
                ) : isPending ? (
                  <tr>
                    <td colSpan={9} className="pl-empty">
                      正在加载商品…
                    </td>
                  </tr>
                ) : !page.rows.length ? (
                  <tr>
                    <td colSpan={9} className="pl-empty">
                      {!products.length
                        ? '还没有商品，点「新建 SPU」添加'
                        : inView.length
                          ? '没有找到匹配的商品'
                          : folder === 'pending'
                            ? '没有要核对的商品'
                            : '这个文件夹还没有商品'}
                    </td>
                  </tr>
                ) : (
                  page.rows.map((p) => {
                    const expanded = view !== 'sku' && open.has(p.key);
                    const when = stamp(updatedAt(p));
                    return (
                      <Fragment key={p.key}>
                        <tr
                          tabIndex={0}
                          aria-label={`查看商品 ${p.group.productName}`}
                          onClick={() => openDetail(p)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.currentTarget === e.target) openDetail(p);
                          }}
                        >
                          <td>
                            <div className="pl-prod">
                              {view !== 'sku' && (
                                <button
                                  type="button"
                                  className={`pl-chev${expanded ? ' open' : ''}`}
                                  aria-label={expanded ? '收起规格' : '展开规格'}
                                  aria-expanded={expanded}
                                  onClick={(e) => stop(e, () => toggle(p.key))}
                                >
                                  {expanded ? (
                                    <ChevronDown size={12} />
                                  ) : (
                                    <ChevronRight size={12} />
                                  )}
                                </button>
                              )}
                              {p.group.cover.mime.startsWith('image/') ? (
                                <img
                                  className="pl-thumb"
                                  src={fileUrl(client.id, p.group.cover.id)}
                                  alt=""
                                  loading="lazy"
                                />
                              ) : (
                                <span className="pl-thumb" />
                              )}
                              <span className="pl-info">
                                <b>{p.group.productName}</b>
                                <small>
                                  {[
                                    p.group.sku || 'SKU 未设置',
                                    folderObj ? null : folderPath(folders, p.folderId),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </small>
                              </span>
                            </div>
                          </td>
                          <td className="pl-muted">{view === 'sku' ? '默认规格' : '1 个规格'}</td>
                          <td>{images(p)}</td>
                          <td>
                            {p.info?.analysis?.category ? (
                              <span className="pl-cat" title={p.info.analysis.category}>
                                {p.info.analysis.category}
                              </span>
                            ) : (
                              <span className="pl-muted">—</span>
                            )}
                          </td>
                          <td className="num pl-muted">—</td>
                          <td>{status(p)}</td>
                          <td className="num">{p.info?.projectCount ?? 0}</td>
                          <td className="pl-muted">{when}</td>
                          <td className="pl-col-op">{ops(p, true)}</td>
                        </tr>
                        {expanded && (
                          <tr className="is-sku">
                            <td>
                              <div className="pl-sku">
                                <b>默认规格</b>
                                <small>{p.group.sku || 'SKU 未设置'}</small>
                              </div>
                            </td>
                            <td className="pl-muted">默认规格</td>
                            <td className="pl-muted">{p.images.length} 图</td>
                            <td className="pl-muted">—</td>
                            <td className="num pl-muted">—</td>
                            <td>{status(p)}</td>
                            <td className="num">{p.info?.projectCount ?? 0}</td>
                            <td className="pl-muted">{when}</td>
                            <td className="pl-col-op">{ops(p, false)}</td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
            {!isPending && !!rows.length && (
              <footer className="pl-pager">
                <span className="pl-pg-meta">
                  共 {num(page.count)} 条 · 第 {page.start + 1}–{page.end} 条
                </span>
                <nav className="pl-pg-nav" aria-label="分页">
                  <button
                    type="button"
                    className="pl-pg-btn"
                    disabled={page.page === 1}
                    onClick={() => page.go(page.page - 1)}
                  >
                    <ChevronLeft size={12} aria-hidden="true" />
                    <span>上一页</span>
                  </button>
                  {pageNums.map((n, i) => (
                    <Fragment key={n}>
                      {i > 0 && n - pageNums[i - 1] > 1 && <span className="pl-pg-dots">…</span>}
                      <button
                        type="button"
                        className={`pl-pg-num${n === page.page ? ' on' : ''}`}
                        aria-label={`第 ${n} 页`}
                        aria-current={n === page.page ? 'page' : undefined}
                        onClick={() => page.go(n)}
                      >
                        {n}
                      </button>
                    </Fragment>
                  ))}
                  <button
                    type="button"
                    className="pl-pg-btn"
                    disabled={page.page === page.pages}
                    onClick={() => page.go(page.page + 1)}
                  >
                    <span>下一页</span>
                    <ChevronRight size={12} aria-hidden="true" />
                  </button>
                </nav>
                <div className="pl-pg-right">
                  <span className="pl-pg-size" role="group" aria-label="每页条数">
                    {SIZES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={s === size ? 'on' : ''}
                        aria-pressed={s === size}
                        onClick={() => setParam({ size: s === SIZES[0] ? null : String(s) })}
                      >
                        {s}
                      </button>
                    ))}
                    <span className="unit">条/页</span>
                  </span>
                  <label className="pl-pg-jump">
                    跳至
                    <input
                      inputMode="numeric"
                      aria-label="跳到第几页"
                      placeholder={String(page.page)}
                      value={jump}
                      onChange={(e) => setJump(e.target.value.replace(/\D/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        const n = Number(jump);
                        if (n) page.go(Math.min(Math.max(1, n), page.pages));
                        setJump('');
                      }}
                    />
                    页
                  </label>
                </div>
              </footer>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
