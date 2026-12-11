import DateInput from '../../gy/DateInput';
import GySelect from '../../gy/Select';
import type { ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChartNoAxesCombined, Download } from 'lucide-react';
import { fileUrl, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, EmptyState, Notice } from '../../gy/ui';
import { I } from '../../dz/Icon';
import { A } from '../../dz/Pager';
import {
  base,
  FILTER_KEYS,
  qs,
  rate,
  roi,
  yuan,
  type MaterialBoard,
  type MaterialRow,
  type ProductRow,
} from './campaign';
import { WinView } from './Insights';
import AccountsTab from './Accounts';
import { RoiTrend, SkuOverview } from './BoardCharts';

const TABS = ['素材维度', '商品维度', '账户维度', '效果对比'] as const;
type Tab = (typeof TABS)[number];
const PATH: Record<Tab, string> = {
  素材维度: '/library/data/materials',
  商品维度: '/library/data/products',
  账户维度: '/library/data/accounts',
  效果对比: '/library/data/win',
};
export type BoardKey = 'materials' | 'products' | 'accounts' | 'win';
const TAB_OF: Record<BoardKey, Tab> = {
  materials: '素材维度',
  products: '商品维度',
  accounts: '账户维度',
  win: '效果对比',
};

/** 投流看板：素材 / 商品 / 账户三个维度 + 效果对比。数据只来自导入或手填的真实记录。 */
export default function DataBoard({ tab }: { tab: BoardKey }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const keep = (t: Tab) => {
    // 切维度时带上日期和账户筛选
    const p: Record<string, string> = {};
    for (const k of ['start', 'end', 'accountId']) if (params.get(k)) p[k] = params.get(k)!;
    return PATH[t] + (t === '效果对比' ? '' : qs(p));
  };
  return (
    <div className="gy-page gy-new lb-board">
      {/* 设计稿 view-launch .page-head：标题 + 口径说明，右侧维度切换胶囊 */}
      <div className="page-head">
        <div className="head-title">
          <h1>投流看板</h1>
          <p className="head-sub">近 7 日 · 净成交口径</p>
        </div>
        <nav className="dim-tabs" aria-label="看板维度">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              className={`dim-tab${TAB_OF[tab] === t ? ' is-active' : ''}`}
              aria-current={TAB_OF[tab] === t ? 'page' : undefined}
              onClick={() => navigate(keep(t))}
            >
              <span>{t}</span>
            </button>
          ))}
        </nav>
      </div>
      {tab === 'materials' && <Materials />}
      {tab === 'products' && <Products />}
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'win' && <WinView embedded />}
    </div>
  );
}

/** KPI 大卡里的金额取整（和设计稿一致），明细表仍保留两位小数 */
const yuanInt = (x?: number | null) => (x == null ? '—' : `¥${Math.round(x).toLocaleString('en-US')}`);

/** URL 里的筛选参数 */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? '';
  const set = (patch: Record<string, string>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  const filter = Object.fromEntries(FILTER_KEYS.map((k) => [k, get(k)])) as Record<
    (typeof FILTER_KEYS)[number],
    string
  >;
  return { get, set, filter, params };
}

/** 筛选栏：日期范围、千川账户、商品、客户空间、创作者。客户空间就是右上角切换的客户，数据按客户隔离。 */
export function FilterBar({
  options,
  show = ['date', 'account', 'product', 'client', 'creator'],
  right,
}: {
  options?: MaterialBoard['options'];
  show?: ('date' | 'account' | 'product' | 'client' | 'creator')[];
  right?: ReactNode;
}) {
  const { client, clients, switchClient } = useWorkspace();
  const { get, set } = useFilters();
  const sel = (key: string, label: string, list: { id: string; name: string }[]) => (
    <label className={`gy-fsel${get(key) ? ' on' : ''}`}>
      {label}
      <GySelect
        aria-label={`按${label}筛选`}
        value={get(key)}
        onChange={(e) => set({ [key]: e.target.value })}
      >
        <option value="">全部</option>
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </GySelect>
    </label>
  );
  const any = FILTER_KEYS.some((k) => get(k));
  return (
    <div className="gy-libbar gy-cpbar" role="group" aria-label="筛选">
      {show.includes('date') && (
        <span className={`gy-fsel gy-fdate${get('start') || get('end') ? ' on' : ''}`}>
          日期
          <DateInput
            aria-label="开始日期"
            value={get('start')}
            max={get('end') || undefined}
            onChange={(e) => set({ start: e.target.value })}
          />
          <span aria-hidden="true">至</span>
          <DateInput
            aria-label="结束日期"
            value={get('end')}
            min={get('start') || undefined}
            onChange={(e) => set({ end: e.target.value })}
          />
        </span>
      )}
      {show.includes('account') && sel('accountId', '千川账户', options?.accounts ?? [])}
      {show.includes('product') && sel('product', '商品', options?.products ?? [])}
      {show.includes('client') && (
        <label className="gy-fsel">
          客户空间
          <GySelect
            aria-label="按客户空间筛选"
            value={client.id}
            onChange={(e) => switchClient?.(e.target.value)}
          >
            {(clients ?? [client]).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </GySelect>
        </label>
      )}
      {show.includes('creator') && sel('creator', '创作者', options?.creators ?? [])}
      {any && (
        <Btn
          size="xs"
          variant="ghost"
          onClick={() => set(Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])))}
        >
          清除筛选
        </Btn>
      )}
      {right && <span className="gy-cpbar-right">{right}</span>}
    </div>
  );
}

export function Thumb({ coverId, ratio }: { coverId?: string | null; ratio?: string }) {
  const { client } = useWorkspace();
  return (
    <span className={`gy-cpthumb${ratio === '16:9' ? ' land' : ''}`} aria-hidden="true">
      {coverId ? <img src={fileUrl(client.id, coverId)} alt="" /> : null}
    </span>
  );
}
export function NameCell({ name }: { name?: string | null }) {
  return name ? (
    <code className="gy-stdname">{name}</code>
  ) : (
    <span className="gy-unnamed">未规范化</span>
  );
}

/** 默认看最近 7 天（到昨天为止），和设计稿「近 7 日」一致 */
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const defaultWindow = () => ({
  start: ymd(new Date(Date.now() - 7 * 864e5)),
  end: ymd(new Date(Date.now() - 864e5)),
});
const n0 = (x?: number | null) => (x == null ? '—' : Math.round(x).toLocaleString('en-US'));
const yuanD = (x: number | null | undefined, d: number) =>
  x == null || !Number.isFinite(x) ? '—' : `¥${x.toFixed(d)}`;
const pct = (x: number | null | undefined, d = 1) =>
  x == null || !Number.isFinite(x) ? '—' : `${x.toFixed(d)}%`;
const div = (a?: number | null, b?: number | null) => (a == null || !b ? null : a / b);
const mmdd = (iso?: string | null) => (iso ? iso.slice(5, 10) : '');

/** 素材维度（设计稿 qch-table）：4 张核心卡（带环比）+ 7 日净 ROI 折线 + SKU 卡 + 千川 25 维明细 */
function Materials() {
  const { client } = useWorkspace();
  const { get, set, filter } = useFilters();
  const sort = get('sort') || 'netRoi';
  const order = get('order') || 'desc';
  const page = Number(get('page') || 1);
  const size = [10, 20, 50].includes(Number(get('size'))) ? Number(get('size')) : 10;
  const win = defaultWindow();
  const eff = { ...filter, start: filter.start || win.start, end: filter.end || win.end };
  const query = qs({ ...eff, sort, order, page, size });
  const q = useQuery({
    queryKey: [client.id, 'analytics', 'materials', query],
    queryFn: () => request<MaterialBoard>(`${base(client.id)}/materials${query}`),
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  const S = d?.summary;
  const P = d?.previous;
  const pctDelta = (cur?: number | null, prev?: number | null) =>
    cur == null || !prev ? null : ((cur - prev) / Math.abs(prev)) * 100;
  const absDelta = (cur?: number | null, prev?: number | null) =>
    cur == null || prev == null ? null : cur - prev;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  const onlyJob = get('job');
  const refund = S?.weightedRefundRate1h ?? S?.avgRefundRate1h;
  // [标题, 数值, 主色, 环比, 环比单位]：金额按百分比，ROI 按差值，退款率按百分点（降了是好事）
  const cards: [string, string, boolean, number | null, '%' | '' | 'pp'][] = [
    ['整体消耗', yuanInt(S?.totalCost), false, pctDelta(S?.totalCost, P?.totalCost), '%'],
    ['净成交金额', yuanInt(S?.netGmv), false, pctDelta(S?.netGmv, P?.netGmv), '%'],
    ['净成交 ROI', roi(S?.avgNetRoi), true, absDelta(S?.avgNetRoi, P?.avgNetRoi), ''],
    [
      '1 小时退款率',
      rate(refund),
      false,
      absDelta(refund, P?.weightedRefundRate1h ?? P?.avgRefundRate1h),
      'pp',
    ],
  ];
  const PHASE_TONE: Record<string, string> = { 起量中: 'is-ok', 稳定: 'is-ok', 衰退预警: 'is-warn' };
  const row = (r: MaterialRow) => {
    const cost = r.totalCost;
    const gmv = r.totalGmv;
    const name = r.materialName || r.standardName || r.title;
    return (
      <tr key={r.jobId}>
        <td className="sticky-col">
          <Link className="mat-cell has-thumb" to={`/library/${r.jobId}`} aria-label={`看成片：${name}`}>
            {r.coverId ? (
              <img className="mat-thumb" src={fileUrl(client.id, r.coverId)} alt={r.productName ?? ''} />
            ) : (
              <span className="mat-thumb" />
            )}
            <div className="mat-txt">
              <b>{name}</b>
              <small className="num">
                {[
                  r.launchedAt ? `${mmdd(r.launchedAt)} 上线` : null,
                  r.duration ? `视频 ${Math.round(r.duration)}s` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
          </Link>
        </td>
        <td>
          <div className="prod-cell">
            <b>{r.productName ?? '—'}</b>
            <small className="num">{r.spu ? `SPU-${r.spu}` : ''}</small>
          </div>
        </td>
        <td className="num">{yuanInt(cost)}</td>
        <td className="num">{n0(r.impressions)}</td>
        <td className="num">{n0(r.clicks)}</td>
        <td className="num">{pct(div(r.clicks, r.impressions) != null ? div(r.clicks, r.impressions)! * 100 : null)}</td>
        <td className="num">{yuanD(div(cost, r.clicks), 2)}</td>
        <td className="num">{yuanD(div(cost, r.impressions) != null ? div(cost, r.impressions)! * 1000 : null, 1)}</td>
        <td className="num">{n0(r.plays)}</td>
        <td className="num">{pct(r.finishRate, 0)}</td>
        <td className="num">{n0(r.likes)}</td>
        <td className="num">{n0(r.comments)}</td>
        <td className="num">{n0(r.shares)}</td>
        <td className="num">{n0(r.follows)}</td>
        <td className="num">{n0(r.carts)}</td>
        <td className="num">{yuanD(div(cost, r.carts), 2)}</td>
        <td className="num">{n0(r.conversions)}</td>
        <td className="num">{pct(div(r.conversions, r.clicks) != null ? div(r.conversions, r.clicks)! * 100 : null)}</td>
        <td className="num">{yuanD(div(cost, r.conversions), 2)}</td>
        <td className="num">{n0(r.totalOrders)}</td>
        <td className="num">{yuanInt(gmv)}</td>
        <td className="num">{yuanD(div(gmv, r.totalOrders), 1)}</td>
        <td className="num">{roi(div(gmv, cost))}</td>
        <td className="num">{yuanInt(r.netGmv)}</td>
        <td className="num roi">
          <b>{roi(r.netRoi)}</b>
        </td>
        <td className="num">{rate(r.refundRate1h)}</td>
        <td className="num">{yuanInt(r.refundGmv)}</td>
        <td>
          {r.phase ? (
            <span className={`st ${PHASE_TONE[r.phase] ?? ''}`}>
              <i />
              {r.phase}
            </span>
          ) : (
            <span className="muted">—</span>
          )}
        </td>
        <td>
          <Link className="act-link" to={`/p/new?mode=remake&from=${r.jobId}`}>
            去复刻 ›
          </Link>
        </td>
      </tr>
    );
  };
  const pageNums = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n <= 3 || n === pages || Math.abs(n - page) <= 1,
  );
  return (
    <>
      {onlyJob && (
        <Notice
          tone="info"
          title="只看一条成片"
          actions={
            <Btn size="xs" variant="ghost" onClick={() => set({ job: '' })}>
              看全部
            </Btn>
          }
        />
      )}
      {q.error && <Notice tone="error">{(q.error as Error).message}</Notice>}
      {q.isPending || !d ? (
        <span className="gy-muted">正在加载…</span>
      ) : !d.total && !Object.values(filter).some(Boolean) && !P?.totalCost ? (
        <EmptyBoard />
      ) : (
        <>
          <section className="kpi-grid" aria-label="核心指标">
            {cards.map(([label, value, primary, d2, unit]) => {
              // 退款率降了是好事：箭头向下但用正向颜色
              const good = unit === 'pp' ? (d2 ?? 0) <= 0 : (d2 ?? 0) >= 0;
              return (
                <div key={label} className="kpi-card">
                  <p className="kpi-label">{label}</p>
                  <p className={`kpi-value num${primary ? ' is-primary' : ''}`}>{value}</p>
                  <div className="kpi-foot">
                    {d2 != null ? (
                      <span className={`delta num${good ? '' : ' is-down'}`}>
                        <I n={d2 >= 0 ? 'arr-up' : 'arr-down'} />
                        {d2 >= 0 ? '+' : '−'}
                        {Math.abs(d2).toFixed(unit === '' ? 2 : 1)}
                        {unit === '' ? '' : '%'}
                      </span>
                    ) : (
                      <span className="delta num is-flat">—</span>
                    )}
                    <span className="delta-note">环比</span>
                  </div>
                </div>
              );
            })}
          </section>
          {!onlyJob && d.trend && d.trend.some((t) => t.netRoi != null) && (
            <RoiTrend points={d.trend} />
          )}
          {!onlyJob && d.skus && <SkuOverview items={d.skus} />}
          <section className="table-card">
            <div className="qch-scroll">
              <table className="data-table qch-table" aria-label="素材明细">
                <thead>
                  <tr className="grp-row">
                    <th className="sticky-col" rowSpan={2}>
                      素材信息
                    </th>
                    <th rowSpan={2}>商品 / SKU</th>
                    <th colSpan={6}>流量与成本</th>
                    <th colSpan={2}>播放</th>
                    <th colSpan={4}>互动</th>
                    <th colSpan={5}>转化</th>
                    <th colSpan={4}>成交</th>
                    <th colSpan={4}>净成交与退款</th>
                    <th rowSpan={2}>状态</th>
                    <th rowSpan={2}>操作</th>
                  </tr>
                  <tr>
                    {[
                      '消耗', '展示数', '点击数', '点击率', '点击成本', '千展成本',
                      '播放数', '完播率',
                      '点赞', '评论', '分享', '关注',
                      '加购数', '加购成本', '转化数', '转化率', '转化成本',
                      '订单数', '成交金额', '客单价', '支付ROI',
                      '净成交额', '净ROI', '1h退款率', '退款金额',
                    ].map((l) => (
                      <th key={l} className="num">
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.items.map(row)}
                  {!d.items.length && (
                    <tr>
                      <td colSpan={29} className="muted">
                        没有符合筛选的素材
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <footer className="pager">
              <span className="pg-meta num">
                共 {d.total} 条 · 第 {d.total ? (d.page - 1) * d.pageSize + 1 : 0}–
                {Math.min(d.page * d.pageSize, d.total)} 条
              </span>
              <nav className="pg-nav" aria-label="翻页导航">
                <A
                  className={`pg-btn${d.page <= 1 ? ' is-disabled' : ''}`}
                  disabled={d.page <= 1}
                  onClick={() => set({ page: String(d.page - 1) })}
                >
                  <I n="chev-l" size="xs" />
                  <span>上一页</span>
                </A>
                {pageNums.map((n, i) => (
                  <span key={n} style={{ display: 'contents' }}>
                    {i > 0 && n - pageNums[i - 1] > 1 && <span className="pg-dots">…</span>}
                    <A
                      className={`pg-num num${n === d.page ? ' is-active' : ''}`}
                      pressed={n === d.page}
                      onClick={() => set({ page: String(n) })}
                    >
                      {n}
                    </A>
                  </span>
                ))}
                <A
                  className={`pg-btn${d.page >= pages ? ' is-disabled' : ''}`}
                  disabled={d.page >= pages}
                  onClick={() => set({ page: String(d.page + 1) })}
                >
                  <span>下一页</span>
                  <I n="chev-r" size="xs" />
                </A>
              </nav>
              <div className="pg-right">
                <span className="pg-size">
                  {[10, 20, 50].map((n) => (
                    <A
                      key={n}
                      className={`num${n === size ? ' is-active' : ''}`}
                      pressed={n === size}
                      onClick={() => set({ size: n === 10 ? '' : String(n) })}
                    >
                      {n}
                    </A>
                  ))}
                  <span className="unit">条/页</span>
                </span>
              </div>
            </footer>
          </section>
        </>
      )}
    </>
  );
}

export function EmptyBoard() {
  const navigate = useNavigate();
  return (
    <EmptyState title="还没有投流数据" icon={<ChartNoAxesCombined size={22} />}>
      <span>从千川导出素材报表并导入后即可查看。</span>
      <span className="gy-row">
        <Btn variant="primary" onClick={() => navigate('/library/data/import')}>
          导入数据
        </Btn>
        <Btn onClick={() => navigate('/library/data/accounts?view=manage')}>添加千川账户</Btn>
      </span>
    </EmptyState>
  );
}

/** 商品维度：只给 3 列（商品、关联素材数、素材合计净成交），不展示商品级消耗和 ROI */
function Products() {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const { filter } = useFilters();
  const query = qs({
    start: filter.start,
    end: filter.end,
    accountId: filter.accountId,
    creator: filter.creator,
  });
  const q = useQuery({
    queryKey: [client.id, 'analytics', 'products', query],
    queryFn: () => request<{ items: ProductRow[] }>(`${base(client.id)}/products${query}`),
  });
  const items = q.data?.items ?? [];
  return (
    <>
      <Notice tone="info">
        商品整体效果包含非本系统生产素材的贡献，相关指标暂不展示。请查看素材维度了解平台生产素材的真实表现。
      </Notice>
      <FilterBar
        show={['date', 'client']}
        right={
          <a
            className="gy-btn secondary xs"
            href={`/api${base(client.id)}/products/export${query}`}
            download
          >
            <Download size={13} aria-hidden="true" />
            导出 CSV
          </a>
        }
      />
      {q.error && <Notice tone="error">{(q.error as Error).message}</Notice>}
      {q.isPending ? (
        <span className="gy-muted">正在加载…</span>
      ) : !items.length ? (
        <EmptyBoard />
      ) : (
        <Card className="gy-pjs">
          <div className="gy-cptbl-wrap">
            <table className="gy-cptbl" aria-label="商品明细">
              <thead>
                <tr>
                  <th>商品</th>
                  <th className="n">关联素材数</th>
                  <th className="n">素材合计净成交金额</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr
                    key={r.productId ?? 'none'}
                    className={r.productId ? 'go' : ''}
                    onClick={() =>
                      r.productId &&
                      navigate(`/library/data/materials${qs({ ...filter, product: r.productId })}`)
                    }
                  >
                    <td className="who">
                      {r.productId ? (
                        <Link
                          className="gy-cpwho"
                          to={`/library/data/materials${qs({ ...filter, product: r.productId })}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Thumb coverId={r.coverId} />
                          <b>{r.productName}</b>
                        </Link>
                      ) : (
                        <span className="gy-cpwho">
                          <Thumb />
                          <b>{r.productName}</b>
                        </span>
                      )}
                    </td>
                    <td className="n">{r.materialCount}</td>
                    <td className="n k">{yuan(r.netGmv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
