import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import './billing.css';

interface Overview {
  settings: { freeConfirmLimit: number };
  totals: { totalCalls: number; totalPoints: number };
  records: { kind: string; label: string; points: number; by: string; at: string }[];
}
const KIND_LABEL: Record<string, string> = {
  ASSISTANT: '数据助手',
  KNOWLEDGE_QA: '知识问答',
  VIDEO: '视频出片',
  ANALYSIS: '商品分析',
};

/** 费用明细（遵守项目约定：不做支付充值，只展示真实调用流水与免确认额度）。 */
export default function Billing() {
  const { client, notify } = useWorkspace();
  const cache = useQueryClient();
  const overview = useQuery({
    queryKey: [client.id, 'billing'],
    queryFn: () => request<Overview>(`/clients/${client.id}/billing/overview`),
  });
  const [limit, setLimit] = useState<number | null>(null);
  useEffect(() => {
    if (limit == null && overview.data) setLimit(overview.data.settings.freeConfirmLimit);
  }, [overview.data, limit]);

  const saveLimit = async () => {
    if (limit == null) return;
    await put(`/clients/${client.id}/billing/settings`, { freeConfirmLimit: limit });
    await cache.invalidateQueries({ queryKey: [client.id, 'billing'] });
    notify('免确认额度已保存');
  };
  const o = overview.data;
  return (
    <div className="bl gy-new">
      <header className="bl-head">
        <div>
          <h1>费用明细</h1>
          <p>当前客户空间的真实调用流水（不做支付充值，费用可人工核对供应商账单）</p>
        </div>
      </header>
      <section className="bl-confirm" aria-label="出片前确认费用">
        <div>
          <h2>出片费用确认</h2>
          <p>
            {(limit ?? 0) > 0
              ? `单次预计费用不超过 ¥${limit} 时自动出片，超出时需确认`
              : '当前每次出片前均需确认；设置额度后，额度内的出片将自动执行'}
          </p>
        </div>
        <label htmlFor="bl-limit">
          免确认额度
          <span>
            ¥
            <input
              id="bl-limit"
              type="number"
              min={0}
              max={100000}
              step={1}
              value={limit ?? 0}
              onChange={(e) => setLimit(Math.max(0, Number(e.target.value) || 0))}
              onBlur={() => void saveLimit()}
            />
          </span>
        </label>
      </section>
      <div className="bl-cards">
        {[
          ['累计调用', String(o?.totals.totalCalls ?? 0), '次'],
          ['累计消耗点数', String(o?.totals.totalPoints ?? 0), '点'],
          ['最近流水', String(o?.records.length ?? 0), '条'],
        ].map(([k, v, u]) => (
          <div key={k} className="bl-card">
            <span>{k}</span>
            <strong>
              {v}
              {u && <small>{u}</small>}
            </strong>
          </div>
        ))}
      </div>
      <section className="table-card" aria-label="调用流水">
        <div className="main-head">
          <h1 className="page-title">最近调用</h1>
        </div>
        <table className="bl-table">
          <thead>
            <tr>
              <th>类型</th>
              <th>说明</th>
              <th className="n">点数</th>
              <th>操作人</th>
              <th>时间</th>
            </tr>
          </thead>
          <tbody>
            {(o?.records ?? []).map((r, i) => (
              <tr key={i}>
                <td>{KIND_LABEL[r.kind] ?? r.kind}</td>
                <td>{r.label}</td>
                <td className="n">{r.points}</td>
                <td>{r.by}</td>
                <td className="n">{String(r.at).slice(0, 16).replace('T', ' ')}</td>
              </tr>
            ))}
            {o && !o.records.length && (
              <tr>
                <td colSpan={5} className="k-none">
                  还没有调用流水。出片、问答等操作会真实记录在这里。
                </td>
              </tr>
            )}
            {overview.isPending && (
              <tr>
                <td colSpan={5} className="k-none">
                  正在加载…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
