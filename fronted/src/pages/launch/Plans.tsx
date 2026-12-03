import { Select } from '../assetlib/parts';
import { PLANS } from './data';

const METRICS = [
  ['整体消耗（元）', '4,620.00'],
  ['整体成交订单数', '171'],
  ['用户实际支付金额（元）', '17,330.00'],
  ['整体支付 ROI', '3.75'],
  ['整体成交订单成本（元）', '27.02'],
  ['智能优惠券金额（元）', '540.00'],
] as const;

/** 投放计划：数据概览（筛选 + 六个指标）和计划明细表。 */
export default function Plans() {
  return (
    <div className="lc-body">
      <section className="lc-panel soft">
        <h2>数据概览</h2>
        <div className="lc-planfilters">
          <Field label="投放范围">
            <Select label="投放范围" hideLabel value="全域" options={['全域', '搜索', '推荐']} />
          </Field>
          <Field label="投放目标">
            <Select
              label="投放目标"
              hideLabel
              value="商品投放"
              options={['商品投放', '直播间投放']}
            />
          </Field>
          <Field label="千川账户">
            <Select
              label="千川账户"
              hideLabel
              value="全部账户"
              options={['全部账户', '轻羽旗舰店-服饰', '跑跳官方店-鞋类']}
            />
          </Field>
          <Field label="投放计划" wide>
            <input className="al-input full" placeholder="计划名称或 ID" aria-label="投放计划" />
          </Field>
          <Field label="计划状态">
            <Select
              label="计划状态"
              hideLabel
              value="全部"
              options={['全部', '投放中', '已暂停', '审核中']}
            />
          </Field>
          <Field label="投放方式">
            <Select
              label="投放方式"
              hideLabel
              value="全部投放方式"
              options={['全部投放方式', '控成本', '放量']}
            />
          </Field>
          <Field label="统计日期" wide>
            <div className="lc-dates fill">
              <input type="date" aria-label="开始日期" defaultValue="2026-11-26" />
              <span>至</span>
              <input type="date" aria-label="结束日期" defaultValue="2026-12-02" />
            </div>
            <button type="button" className="lc-btn">
              查询
            </button>
            <button type="button" className="lc-btn">
              新增
            </button>
          </Field>
        </div>
        <div className="lc-planmetrics">
          {METRICS.map(([k, v]) => (
            <div key={k} className="lc-planmetric">
              <span>{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
      </section>
      <section className="lc-panel soft">
        <h2>
          计划明细<small>（共 {PLANS.length} 条计划）</small>
        </h2>
        <div className="al-tablewrap flat">
          <table className="al-table nowrap">
            <thead>
              <tr>
                <th className="stick-l">计划</th>
                <th>计划状态</th>
                <th>投放设置</th>
                <th>调控工具</th>
                <th>整体消耗（元）</th>
                <th>整体成交订单数</th>
                <th>用户实际支付金额（元）</th>
                <th>整体支付 ROI</th>
                <th>整体成交订单成本（元）</th>
                <th>智能优惠券金额（元）</th>
                <th>整体成交金额（元）</th>
                <th className="stick-r">操作</th>
              </tr>
            </thead>
            <tbody>
              {PLANS.map((p) => (
                <tr key={p.id}>
                  <td className="stick-l">
                    <b className="ink">{p.name}</b>
                    <small className="lc-sub">ID {p.pid}</small>
                  </td>
                  <td>
                    <span
                      className={`al-status ${p.status === '投放中' ? 'ok' : p.status === '审核中' ? 'wait' : 'mute'}`}
                    >
                      <i aria-hidden="true" />
                      {p.status}
                    </span>
                  </td>
                  <td>{p.setting}</td>
                  <td>{p.tool}</td>
                  <td>{p.spend}</td>
                  <td>{p.orders}</td>
                  <td>{p.paid}</td>
                  <td>{p.roi}</td>
                  <td>{p.cpo}</td>
                  <td>{p.coupon}</td>
                  <td>{p.gmv}</td>
                  <td className="stick-r">
                    <div className="al-ops">
                      <button type="button" className="al-mini">
                        详情
                      </button>
                      <button type="button" className="al-mini">
                        {p.status === '已暂停' ? '启用' : '暂停'}
                      </button>
                    </div>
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

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`lc-pf${wide ? ' wide' : ''}`}>
      <span className="lc-pf-l">{label}：</span>
      <div className="lc-pf-c">{children}</div>
    </div>
  );
}
