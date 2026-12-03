import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Coins, Receipt, ShoppingBag, TrendingUp, Wallet } from 'lucide-react';
import {
  ACCOUNTS,
  CLICKS,
  DAYS,
  FUNNEL,
  IMPRESS,
  KIND_ROWS,
  MATERIAL_ROWS,
  MATERIAL_STATS,
  NET,
  QC_CARDS,
  SHOP_CARDS,
  SPEND,
} from './data';
import { Select } from '../assetlib/parts';

const ICONS = {
  wallet: Wallet,
  coin: Coins,
  bag: ShoppingBag,
  receipt: Receipt,
  trend: TrendingUp,
};
const VIEWS = [
  ['overview', '投放概览'],
  ['accounts', '千川账户'],
  ['products', '商品'],
  ['materials', '素材'],
] as const;
const RANGES = ['近7天', '近15天', '近30天', '本月'];

/** 数据看板：分段子视图 + 日期筛选条，下面是指标卡、漏斗、素材统计、趋势图、对比条和明细。 */
export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'overview';
  const [range, setRange] = useState(RANGES[0]);
  return (
    <div className="lc-body">
      <div className="lc-seg" role="group" aria-label="看板视图">
        {VIEWS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={view === k ? 'on' : ''}
            aria-pressed={view === k}
            onClick={() => setParams(k === 'overview' ? {} : { view: k }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="lc-panel lc-filters">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            className={`lc-range${range === r ? ' on' : ''}`}
            aria-pressed={range === r}
            onClick={() => setRange(r)}
          >
            {r}
          </button>
        ))}
        <div className="lc-dates">
          <input type="date" aria-label="开始日期" defaultValue="2026-11-26" />
          <span>至</span>
          <input type="date" aria-label="结束日期" defaultValue="2026-12-02" />
        </div>
        {view !== 'overview' && view !== 'accounts' && (
          <Select
            label="千川账户"
            hideLabel
            value="全部千川账户"
            options={['全部千川账户', ...ACCOUNTS.map((a) => a.name)]}
          />
        )}
        <button type="button" className="lc-btn">
          查询
        </button>
      </div>
      {view === 'overview' && <Overview />}
      {view === 'accounts' && <Accounts />}
      {view === 'products' && <Products />}
      {view === 'materials' && <Materials />}
    </div>
  );
}

function Delta({ v }: { v: number }) {
  return (
    <span className={`lc-delta ${v >= 0 ? 'up' : 'down'}`}>
      环比 {v >= 0 ? '+' : ''}
      {v.toFixed(1)}%
    </span>
  );
}

function Cards({
  title,
  cards,
}: {
  title: string;
  cards: readonly { label: string; value: string; unit: string; icon: string; delta?: number }[];
}) {
  return (
    <section className="lc-group" aria-label={title}>
      <h2>{title}</h2>
      <div className={`lc-cards n${cards.length}`}>
        {cards.map((c) => {
          const Icon = ICONS[c.icon as keyof typeof ICONS];
          return (
            <article key={c.label} className="lc-card">
              <div className="lc-card-l">
                {c.label}
                <span className="lc-card-ic" aria-hidden="true">
                  <Icon size={13} />
                </span>
              </div>
              <strong>
                {c.value}
                {c.unit && <small>{c.unit}</small>}
              </strong>
              {c.delta != null && <Delta v={c.delta} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Overview() {
  const [metric, setMetric] = useState<'money' | 'flow'>('money');
  return (
    <>
      <Cards title="千川" cards={QC_CARDS} />
      <Cards title="店铺后台" cards={SHOP_CARDS} />
      <section className="lc-panel">
        <h2>投流转化漏斗</h2>
        <p className="lc-foot">每一步的转化表现，右侧是对应的转化率</p>
        <ol className="lc-funnel">
          {FUNNEL.map((f, i) => (
            <li key={f.label}>
              <div className="lc-funnel-bar" style={{ width: `${100 - i * 14}%` }}>
                <span>{f.label}</span>
                <strong>{f.value.toLocaleString()}</strong>
              </div>
              {f.rate ? (
                <div className="lc-funnel-rate">
                  <div>
                    <span>{f.rate.label}</span>
                    <Delta v={f.rate.delta} />
                  </div>
                  <strong>{f.rate.value}</strong>
                </div>
              ) : (
                <div />
              )}
            </li>
          ))}
        </ol>
        <p className="lc-foot">下单次数暂无数据。</p>
      </section>
      <section className="lc-panel">
        <h2>素材统计</h2>
        <dl className="lc-stats">
          {MATERIAL_STATS.map(([k, v]) => (
            <div key={k} className="lc-stat">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="lc-panel">
        <h2>每日整体消耗与净成交金额</h2>
        <p className="lc-foot">所选日期 · 每天的数加起来等于上面对应的指标</p>
        <div className="lc-switch" role="group" aria-label="指标">
          <button
            type="button"
            className={metric === 'money' ? 'on' : ''}
            onClick={() => setMetric('money')}
          >
            金额
          </button>
          <button
            type="button"
            className={metric === 'flow' ? 'on' : ''}
            onClick={() => setMetric('flow')}
          >
            流量
          </button>
        </div>
        {metric === 'money' ? (
          <LineChart a={SPEND} b={NET} la="整体消耗" lb="净成交金额" />
        ) : (
          <LineChart a={CLICKS} b={IMPRESS} la="点击" lb="曝光" />
        )}
      </section>
      <Compare
        title="千川账户对比"
        foot="按千川广告账户汇总"
        rows={ACCOUNTS.map((a) => ({ name: a.name, gmv: a.gmv }))}
      />
      <Compare title="视频、图片、图文" foot="按素材类型看流量和成交表现。" rows={KIND_ROWS} />
      <section className="lc-panel lc-audit">
        <h2>核对明细</h2>
        <div>
          <Link to="?view=materials" className="lc-btn">
            查看明细（1286）
          </Link>
          <button type="button" className="lc-btn">
            导出 CSV
          </button>
        </div>
      </section>
    </>
  );
}

const METRICS = [
  '整体成交金额',
  '整体消耗',
  '曝光',
  '点击',
  '成交单数',
  '点击率',
  '转化率',
  '整体支付 ROI',
  '净成交金额',
  '净成交 ROI',
];

function Compare({
  title,
  foot,
  rows,
}: {
  title: string;
  foot: string;
  rows: { name: string; gmv: number }[];
}) {
  const [m, setM] = useState(METRICS[0]);
  const max = Math.max(...rows.map((r) => r.gmv));
  return (
    <section className="lc-panel">
      <h2>{title}</h2>
      <p className="lc-foot">{foot}</p>
      <div className="lc-metrics" role="group" aria-label="对比指标">
        {METRICS.map((x) => (
          <button
            key={x}
            type="button"
            className={m === x ? 'on' : ''}
            aria-pressed={m === x}
            onClick={() => setM(x)}
          >
            {x}
          </button>
        ))}
      </div>
      <div className="lc-bars">
        {rows.map((r) => (
          <div key={r.name} className="lc-barrow">
            <span title={r.name}>{r.name}</span>
            <div className="lc-bar-track">
              <div className="lc-bar" style={{ width: `${(r.gmv / max) * 100}%` }} />
            </div>
            <strong>{r.gmv.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function LineChart({ a, b, la, lb }: { a: number[]; b: number[]; la: string; lb: string }) {
  const W = 1000;
  const H = 260;
  const max = Math.max(...a, ...b) * 1.1;
  const pts = (s: number[]) =>
    s
      .map((v, i) => `${40 + (i * (W - 60)) / (s.length - 1)},${H - 30 - (v / max) * (H - 50)}`)
      .join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t));
  return (
    <figure className="lc-chart">
      <div className="lc-legend">
        <span className="a">{la}</span>
        <span className="b">{lb}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${la}与${lb}每日趋势`}>
        {ticks.map((t) => {
          const y = H - 30 - (t / max) * (H - 50);
          return (
            <g key={t}>
              <line x1="40" x2={W - 20} y1={y} y2={y} className="grid" />
              <text x="32" y={y + 4} textAnchor="end">
                {t.toLocaleString()}
              </text>
            </g>
          );
        })}
        {DAYS.map((d, i) => (
          <text key={d} x={40 + (i * (W - 60)) / (DAYS.length - 1)} y={H - 8} textAnchor="middle">
            {d}
          </text>
        ))}
        <polyline points={pts(a)} className="la" />
        <polyline points={pts(b)} className="lb" />
      </svg>
    </figure>
  );
}

function Accounts() {
  return (
    <>
      <div className="lc-row-between">
        <h2 className="lc-h2">店铺授权</h2>
        <button type="button" className="lc-btn">
          去授权
        </button>
      </div>
      <section className="lc-panel">
        <h2>素材统计</h2>
        <dl className="lc-stats">
          {MATERIAL_STATS.map(([k, v]) => (
            <div key={k} className="lc-stat">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="lc-panel">
        <h2>店铺后台</h2>
        <div className="al-tablewrap flat">
          <table className="al-table">
            <thead>
              <tr>
                <th>账户名称</th>
                <th>账户 ID</th>
                <th>店铺</th>
                <th>整体消耗（元）</th>
                <th>整体成交金额（元）</th>
                <th>净成交金额（元）</th>
                <th>净成交 ROI</th>
              </tr>
            </thead>
            <tbody>
              {ACCOUNTS.map((a) => (
                <tr key={a.id}>
                  <td className="ink">{a.name}</td>
                  <td>{a.id}</td>
                  <td>{a.shop}</td>
                  <td>{a.spend.toFixed(2)}</td>
                  <td>{a.gmv.toFixed(2)}</td>
                  <td>{a.net.toFixed(2)}</td>
                  <td>{a.roi}</td>
                </tr>
              ))}
              <tr className="lc-total">
                <td>合计</td>
                <td />
                <td />
                <td>{ACCOUNTS.reduce((n, a) => n + a.spend, 0).toFixed(2)}</td>
                <td>{ACCOUNTS.reduce((n, a) => n + a.gmv, 0).toFixed(2)}</td>
                <td>{ACCOUNTS.reduce((n, a) => n + a.net, 0).toFixed(2)}</td>
                <td>—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Products() {
  return (
    <>
      <section className="lc-panel">
        <div className="lc-row-between">
          <h2>出片素材关联的商品</h2>
          <form className="lc-inline" onSubmit={(e) => e.preventDefault()}>
            <input className="al-input" placeholder="商品名称或 ID" aria-label="搜索商品" />
            <button type="submit" className="lc-btn">
              查询
            </button>
          </form>
        </div>
        <p className="lc-foot">
          按统计截止日，列出我们出的素材已经有真实投放回执的商品。商品整体效果不等于我们素材的贡献，相关指标先不显示。
        </p>
        <div className="al-tablewrap flat">
          <table className="al-table">
            <thead>
              <tr>
                <th>投放商品</th>
                <th>千川账户</th>
                <th>出片素材数</th>
              </tr>
            </thead>
            <tbody>
              {['轻羽羽绒服', '跑跳缓震跑鞋', '露米修护面霜'].map((p, i) => (
                <tr key={p}>
                  <td>
                    <span className="al-rowlink">
                      <img
                        src={['/demo/fashion.jpg', '/demo/shoe.jpg', '/demo/beauty.jpg'][i]}
                        alt=""
                      />
                      <span>
                        <b>{p}</b>
                        <small>商品 ID 3{(712900 + i * 37).toString()}</small>
                      </span>
                    </span>
                  </td>
                  <td>{ACCOUNTS[i % 2].name}</td>
                  <td>{[86, 41, 17][i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <Compare
        title="视频、图片、图文"
        foot="当前日期与账户下的素材对比，不随商品搜索和分页变化。"
        rows={KIND_ROWS}
      />
    </>
  );
}

function Materials() {
  return (
    <section className="lc-panel">
      <div className="lc-row-between">
        <h2>
          素材明细<small>（共 {MATERIAL_ROWS.length} 条）</small>
        </h2>
        <div className="lc-inline">
          <Select label="类型" value="全部类型" options={['全部类型', '视频', '图片', '图文']} />
          <Select label="素材分类" value="全部素材" options={['全部素材', '未分类']} />
          <input className="al-input sm" placeholder="素材名称 / ID" aria-label="素材名称或 ID" />
          <button type="button" className="lc-btn">
            查询
          </button>
        </div>
      </div>
      <div className="al-tablewrap flat">
        <table className="al-table nowrap">
          <thead>
            <tr>
              <th>素材</th>
              <th>关联信息</th>
              <th>净成交 ROI</th>
              <th>净成交金额(元)</th>
              <th>净成交订单数</th>
              <th>净成交金额结算率</th>
              <th>整体支付 ROI</th>
              <th>整体成交金额(元)</th>
              <th>整体消耗(元)</th>
            </tr>
          </thead>
          <tbody>
            {MATERIAL_ROWS.map((r) => (
              <tr key={r.id}>
                <td>
                  <span className="al-rowlink">
                    <img src={r.img} alt="" />
                    <span>
                      <b>{r.name}</b>
                      <small>{r.id}</small>
                    </span>
                  </span>
                </td>
                <td>{r.account}</td>
                <td className="ink">{r.roi}</td>
                <td>{r.net}</td>
                <td>{r.orders}</td>
                <td>{r.settle}</td>
                <td>{r.payRoi}</td>
                <td>{r.gmv}</td>
                <td>{r.spend}</td>
              </tr>
            ))}
            <tr className="lc-total">
              <td>合计（{MATERIAL_ROWS.length} 条）</td>
              <td>—</td>
              <td colSpan={7} />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
