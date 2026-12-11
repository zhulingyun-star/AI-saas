import { useState } from 'react';
import { fileUrl } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { SkuRow, TrendPoint } from './campaign';

const W = 720;
const H = 168;
const PAD = { l: 16, r: 16, t: 16, b: 26 };

/**
 * 净成交 ROI 趋势（设计稿 gy-launch）：一条线，没数据的天断开不连，也不补数。
 * 悬停一天出竖线和数值；读屏用下面的隐藏表格。
 */
export function RoiTrend({ points }: { points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = points.map((p) => p.netRoi).filter((v): v is number => v != null);
  if (!vals.length) return null;
  const max = Math.max(...vals) * 1.15 || 1;
  const step = (W - PAD.l - PAD.r) / Math.max(1, points.length - 1);
  const x = (i: number) => PAD.l + i * step;
  const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / max);
  const base = H - PAD.b;
  // 连续有数据的天连成一段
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
    <section className="gy-card lb-trend" aria-label="净成交 ROI 趋势">
      <header>
        <h3>净成交 ROI 趋势</h3>
        <span className="lb-sub">最近 7 天 · 只算按天的数据</span>
        {peak >= 0 && (
          <span className="lb-peak">
            峰值 {points[peak].netRoi!.toFixed(2)} · {points[peak].date.slice(5)}
          </span>
        )}
      </header>
      <div className="lb-plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <line x1={PAD.l} x2={W - PAD.r} y1={base} y2={base} className="lb-axis" />
          {runs.map((r) => (
            <g key={r[0]}>
              {r.length > 1 && (
                <path
                  className="lb-area"
                  d={`M${x(r[0])},${base} ${r.map((i) => `L${x(i)},${y(points[i].netRoi!)}`).join(' ')} L${x(r[r.length - 1])},${base}Z`}
                />
              )}
              {r.length > 1 && (
                <path
                  className="lb-line"
                  d={r.map((i, k) => `${k ? 'L' : 'M'}${x(i)},${y(points[i].netRoi!)}`).join(' ')}
                />
              )}
            </g>
          ))}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={base} className="lb-cross" />}
          {points.map((p, i) =>
            p.netRoi == null ? null : (
              <circle
                key={p.date}
                cx={x(i)}
                cy={y(p.netRoi)}
                r={hover === i ? 5 : 4}
                className="lb-dot"
                vectorEffect="non-scaling-stroke"
              />
            ),
          )}
        </svg>
        <div className="lb-hits">
          {points.map((p, i) => (
            <span key={p.date} onMouseEnter={() => setHover(i)}>
              <small>{p.date.slice(5)}</small>
            </span>
          ))}
        </div>
        {h && (
          <div
            className="lb-tip"
            style={{ left: `${(x(hover!) / W) * 100}%` }}
            role="status"
          >
            <b>{h.date}</b>
            <span>净成交 ROI {h.netRoi == null ? '这天没有按天的数据' : h.netRoi.toFixed(2)}</span>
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

const money = (v?: number | null) => (v == null ? '—' : `¥${v.toLocaleString()}`);

/** SKU 投流概览：按商品合计本系统成片的消耗、净成交 ROI、净成交金额 */
export function SkuOverview({ items }: { items: SkuRow[] }) {
  const { client } = useWorkspace();
  if (!items.length) return null;
  return (
    <section className="lb-skus" aria-label="SKU 投流概览">
      <header>
        <h3>SKU 投流概览</h3>
        <span className="lb-sub">商品维度 · 只算本系统做的成片</span>
      </header>
      <div className="lb-skugrid">
        {items.map((s) => (
          <article key={s.productId ?? s.productName} className="gy-card lb-sku">
            <span className="im">
              {s.coverId ? <img src={fileUrl(client.id, s.coverId)} alt="" /> : null}
            </span>
            <div>
              <b title={s.productName}>{s.productName}</b>
              <small>{s.materialCount} 条成片</small>
              <dl>
                <div>
                  <dt>消耗</dt>
                  <dd>{money(s.totalCost)}</dd>
                </div>
                <div>
                  <dt>净成交 ROI</dt>
                  <dd>{s.netRoi == null ? '—' : s.netRoi.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>净成交额</dt>
                  <dd>{money(s.netGmv)}</dd>
                </div>
              </dl>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
