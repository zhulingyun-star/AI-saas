import { useState } from 'react';
import { fileUrl } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { SkuRow, TrendPoint } from './campaign';

/* 设计稿 view-launch .trend-chart：viewBox 960×140，折线 x 从 24 到 936，底线 y=124 */
const W = 960;
const H = 140;
const X0 = 24;
const X1 = 936;
const TOP = 22;
const BASE = 124;

/**
 * 净成交 ROI 趋势（设计稿 trend-card）：一条线 + 面积 + 点 + 日期轴，右上角峰值胶囊。
 * 没数据的天断开不连，也不补数；悬停一天出数值；读屏用下面的隐藏表格。
 */
export function RoiTrend({ points }: { points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = points.map((p) => p.netRoi).filter((v): v is number => v != null);
  if (!vals.length) return null;
  // 纵轴留出上下余量，让 7 天的起伏看得出来（和设计稿一样不从 0 起）
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || Math.max(hi, 1) * 0.2;
  const min = lo - span * 0.45;
  const max = hi + span * 0.25;
  const step = (X1 - X0) / Math.max(1, points.length - 1);
  const x = (i: number) => X0 + i * step;
  const y = (v: number) => TOP + (BASE - TOP) * (1 - (v - min) / (max - min));
  const runs: number[][] = [];
  points.forEach((p, i) => {
    if (p.netRoi == null) return;
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === i - 1) last.push(i);
    else runs.push([i]);
  });
  const peak = points.reduce(
    (best, p, i) => (p.netRoi != null && (best < 0 || p.netRoi > points[best].netRoi!) ? i : best),
    -1,
  );
  const h = hover != null ? points[hover] : null;
  return (
    <section className="trend-card" aria-label="净成交 ROI 趋势">
      <div className="trend-head">
        <h2 className="card-title">净成交 ROI 趋势</h2>
        {peak >= 0 && (
          <span className="peak-pill num">
            峰值 {points[peak].netRoi!.toFixed(2)} · {points[peak].date.slice(5)}
          </span>
        )}
      </div>
      <div className="lb-plot" onMouseLeave={() => setHover(null)}>
        <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <line className="grid" x1={X0} y1={BASE} x2={X1} y2={BASE} />
          {runs.map((r) =>
            r.length > 1 ? (
              <g key={r[0]}>
                <path
                  className="area"
                  d={`M${x(r[0])},${y(points[r[0]].netRoi!)} ${r
                    .slice(1)
                    .map((i) => `L${x(i)},${y(points[i].netRoi!)}`)
                    .join(' ')} L${x(r[r.length - 1])},${BASE} L${x(r[0])},${BASE} Z`}
                />
                <polyline
                  className="line"
                  points={r.map((i) => `${x(i)},${y(points[i].netRoi!)}`).join(' ')}
                />
              </g>
            ) : null,
          )}
          {hover != null && (
            <line className="grid" x1={x(hover)} x2={x(hover)} y1={TOP - 8} y2={BASE} />
          )}
          {points.map((p, i) =>
            p.netRoi == null ? null : (
              <circle
                key={p.date}
                className="pt"
                cx={x(i)}
                cy={y(p.netRoi)}
                r={i === peak || hover === i ? 4 : 3}
              />
            ),
          )}
          {points.map((p, i) => (
            <text key={p.date} className="axis" x={x(i)} y={137}>
              {p.date.slice(5)}
            </text>
          ))}
        </svg>
        <div className="lb-hits">
          {points.map((p, i) => (
            <span key={p.date} onMouseEnter={() => setHover(i)} />
          ))}
        </div>
        {h && (
          <div className="lb-tip" style={{ left: `${(x(hover!) / W) * 100}%` }} role="status">
            <b>{h.date}</b>
            <span>
              净成交 ROI {h.netRoi == null ? '这天没有按天的数据' : h.netRoi.toFixed(2)}
            </span>
            {h.cost != null && <span>消耗 ¥{h.cost.toLocaleString()}</span>}
            {h.netGmv != null && <span>净成交 ¥{h.netGmv.toLocaleString()}</span>}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>每天的净成交 ROI</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th>{p.date}</th>
              <td>{p.netRoi == null ? '无数据' : p.netRoi.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const money = (v?: number | null) =>
  v == null ? '—' : `¥${Math.round(v).toLocaleString('en-US')}`;

/** SKU 投流概览（设计稿 sku-strip）：按商品合计本系统成片的消耗、净成交 ROI、净成交额 */
export function SkuOverview({ items }: { items: (SkuRow & { sku?: string })[] }) {
  const { client } = useWorkspace();
  if (!items.length) return null;
  return (
    <section className="sku-strip" aria-label="SKU 投流概览">
      <div className="sku-strip-head">
        <h2 className="card-title">SKU 投流概览</h2>
        <small>商品维度 · 只算本系统做的成片</small>
      </div>
      <div className="sku-grid">
        {items.map((s) => (
          <article key={s.productId ?? s.productName} className="sku-card">
            {s.coverId ? (
              <img className="sku-thumb" src={fileUrl(client.id, s.coverId)} alt={s.productName} />
            ) : (
              <span className="sku-thumb" aria-hidden="true" />
            )}
            <div className="sku-info">
              <b title={s.productName}>{s.productName}</b>
              <small className="num">
                {s.sku ? `SPU-${s.sku} · ` : ''}
                {s.specCount ? `${s.specCount} 个规格` : `${s.materialCount} 条成片`}
              </small>
              <div className="sku-metrics">
                <span>
                  消耗<b className="num">{money(s.totalCost)}</b>
                </span>
                <span>
                  净成交ROI<b className="num">{s.netRoi == null ? '—' : s.netRoi.toFixed(2)}</b>
                </span>
                <span>
                  净成交额<b className="num">{money(s.netGmv)}</b>
                </span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
