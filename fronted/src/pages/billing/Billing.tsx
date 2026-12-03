import { useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Select } from '../assetlib/parts';
import '../assetlib/assetlib.css';
import '../shared/panels.css';
import './billing.css';

const RANGES = ['近1天', '近3天', '近7天', '近1个月', '本月'];
const DAYS = [
  ['11-26', 12.4],
  ['11-27', 18.9],
  ['11-28', 6.2],
  ['11-29', 0],
  ['11-30', 22.7],
  ['12-01', 15.1],
  ['12-02', 9.8],
] as const;
const MODELS = [
  ['seedance-2.5-m6', 61.3],
  ['gemini-4-hydrogen', 18.6],
  ['GPT Image 2', 5.2],
] as const;
const ROWS = [
  [
    '2026/12/02 17:43',
    '林晓',
    'seedance-2.5-m6',
    '视频',
    '项目 · 出片',
    '0分12秒',
    '1分48秒',
    '成功',
    '15 秒视频',
    '待核对',
    4.5,
  ],
  [
    '2026/12/02 17:20',
    '林晓',
    'gemini-4-hydrogen',
    '文本',
    '项目 · 分镜',
    '0分0秒',
    '0分6秒',
    '成功',
    '3,036 Tokens',
    '已核对',
    0.03,
  ],
  [
    '2026/12/02 16:05',
    '周一',
    'GPT Image 2',
    '图片',
    '商品库 · 分析',
    '0分2秒',
    '0分21秒',
    '失败',
    '—',
    '不计费',
    0,
  ],
] as const;

/** 账单管理（参考 Wellflow 账单页）：标题 + 日期区间、五个统计卡、三个页签、筛选、趋势 + 模型排行、最近消费。 */
export default function Billing() {
  const [range, setRange] = useState('近7天');
  const [tab, setTab] = useState('我的概览');
  const max = Math.max(...DAYS.map(([, v]) => v));
  /** 免确认额度：默认 0，也就是每次都确认。还没接后端，改了只在这一页有效 */
  const [limit, setLimit] = useState(0);
  return (
    <div className="bl gy-new">
      <header className="bl-head">
        <div>
          <h1>费用明细</h1>
          <p>
            光影云团队 · 管理员 <span className="al-tag">示例数据</span>
          </p>
        </div>
        <div className="bl-range">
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
        </div>
      </header>
      <section className="bl-confirm" aria-label="出片前确认费用">
        <div>
          <h2>出片费用确认</h2>
          <p>
            {limit > 0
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
              step={1}
              value={limit}
              onChange={(e) => setLimit(Math.max(0, Number(e.target.value) || 0))}
            />
          </span>
        </label>
      </section>
      <div className="bl-cards">
        {[
          ['本期已核对净消耗', '¥85.10', ''],
          ['本期调用', '128', '次'],
          ['有效调用', '121', '次'],
          ['实际出片', '36', '条视频'],
          ['累计生成时长', '1时12分', ''],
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
      <nav className="al-underline bl-tabs" aria-label="账单视图">
        {['我的概览', '消费明细', '模型用量'].map((t) => (
          <button
            key={t}
            type="button"
            className={tab === t ? 'on' : ''}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      <form className="bl-filters" onSubmit={(e) => e.preventDefault()}>
        <Select label="调用类型" value="全部类型" options={['全部类型', '视频', '图片', '文本']} />
        <Select label="模型" value="全部模型" options={['全部模型', ...MODELS.map(([m]) => m)]} />
        <Select
          label="核对状态"
          value="全部状态"
          options={['全部状态', '待核对', '已核对', '不计费']}
        />
        <label className="al-select bl-q">
          <span className="al-select-l">搜索明细</span>
          <span className="al-search sq">
            <Search size={14} aria-hidden="true" />
            <input placeholder="成员、模型或任务 ID" />
          </span>
        </label>
        <button type="submit" className="al-btn dark sq">
          搜索
        </button>
        <button type="reset" className="al-btn ghost sq">
          重置
        </button>
      </form>
      {tab !== '消费明细' && (
        <div className="bl-two">
          <section className="lc-panel">
            <h2 className="bl-c">费用趋势</h2>
            <p className="lc-foot bl-c">12-02 · 净消耗 ¥9.80</p>
            <div className="bl-bars" role="img" aria-label="每日净消耗柱状图">
              {DAYS.map(([d, v]) => (
                <div key={d} className="bl-bar">
                  <span className="bl-bar-v">¥{v.toFixed(2)}</span>
                  <i style={{ height: `${max ? (v / max) * 100 : 0}%` }} />
                  <small>{d}</small>
                </div>
              ))}
            </div>
          </section>
          <section className="lc-panel">
            <h2 className="bl-c">
              模型消耗 TOP {MODELS.length}
              <button type="button" className="al-link">
                全部 <ArrowRight size={12} aria-hidden="true" />
              </button>
            </h2>
            <ol className="bl-top">
              {MODELS.map(([m, v], i) => (
                <li key={m}>
                  <span>{i + 1}</span>
                  <b>{m}</b>
                  <div className="lc-bar-track">
                    <div className="lc-bar" style={{ width: `${(v / MODELS[0][1]) * 100}%` }} />
                  </div>
                  <em>¥{v.toFixed(2)}</em>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      <section className="lc-panel">
        <h2 className="bl-c">
          最近消费
          <button type="button" className="al-link">
            查看全部 <ArrowRight size={12} aria-hidden="true" />
          </button>
        </h2>
        <div className="al-tablewrap flat">
          <table className="al-table nowrap">
            <thead>
              <tr>
                {[
                  '调用时间',
                  '成员',
                  '模型',
                  '类型',
                  '页面来源',
                  '排队耗时',
                  '任务耗时',
                  '结果',
                  '实际用量',
                  '核对状态',
                  '净消耗',
                  '操作',
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r[0]}>
                  {r.slice(0, 7).map((c, i) => (
                    <td key={i}>{c}</td>
                  ))}
                  <td>
                    <span className={`al-status ${r[7] === '成功' ? 'ok' : 'mute'}`}>
                      <i aria-hidden="true" />
                      {r[7]}
                    </span>
                  </td>
                  <td>{r[8]}</td>
                  <td>
                    <span
                      className={`al-status ${r[9] === '待核对' ? 'wait' : r[9] === '已核对' ? 'ok' : 'mute'}`}
                    >
                      <i aria-hidden="true" />
                      {r[9]}
                    </span>
                  </td>
                  <td className="ink">¥{r[10].toFixed(2)}</td>
                  <td>
                    <button type="button" className="al-mini">
                      详情
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
