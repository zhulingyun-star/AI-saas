import { useState } from 'react';
import { RECORDS } from './data';
import { Select } from '../assetlib/parts';

const TABS = [
  ['all', '全部任务'],
  ['running', '进行中'],
  ['pending', '待处理'],
  ['done', '已完成'],
] as const;
const STATUS = { done: '投放完成', running: '投放中', pending: '待处理' } as const;

/** 投放记录：说明条、筛选卡、状态页签、任务卡（进度 + 查看详情）。 */
export default function Records() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all');
  const list = RECORDS.filter((r) => tab === 'all' || r.status === tab);
  return (
    <div className="lc-rec">
      <p className="lc-note">
        这里看后台投放的进度和结果。离开页面任务也会继续跑，服务重启后会自动恢复并拉取平台上的投放状态。
      </p>
      <button type="button" className="lc-wide dark">
        刷新任务
      </button>
      <div className="lc-recfilters">
        <div className="lc-recgrid">
          <label className="lc-rf">
            投放渠道
            <Select
              label="投放渠道"
              hideLabel
              value="全部渠道"
              options={['全部渠道', '巨量千川', '小红书']}
            />
          </label>
          <label className="lc-rf">
            投放店铺
            <Select
              label="投放店铺"
              hideLabel
              value="全部店铺"
              options={['全部店铺', '轻羽旗舰店', '跑跳官方店']}
            />
          </label>
          <label className="lc-rf">
            创建日期起
            <input type="date" className="al-input full" />
          </label>
          <label className="lc-rf">
            创建日期止
            <input type="date" className="al-input full" />
          </label>
        </div>
        <label className="lc-rf">
          搜索任务
          <input className="al-input full" placeholder="计划名称 / ID、素材名称、任务编号" />
        </label>
        <button type="button" className="lc-wide dark">
          重置筛选
        </button>
      </div>
      <div className="lc-rectabs" role="group" aria-label="任务状态">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={tab === k ? 'on' : ''}
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
          >
            {label}
            <b>{k === 'all' ? RECORDS.length : RECORDS.filter((r) => r.status === k).length}</b>
          </button>
        ))}
      </div>
      {list.map((r) => (
        <article key={r.id} className="lc-reccard">
          <div className="lc-reccard-h">
            <h2>{r.shop}</h2>
            <span className={`lc-recstatus ${r.status}`}>{STATUS[r.status]}</span>
          </div>
          <div className="lc-recmeta">巨量千川 · {r.time}</div>
          <div className="lc-recmeta row">
            <span>任务编号：{r.id}</span>
            <button type="button" className="al-link">
              更新交付表
            </button>
          </div>
          <div className="lc-recprog">
            <span>
              已处理{' '}
              <b>
                {r.done}/{r.total}
              </b>
            </span>
            <span>
              成功{' '}
              <b>
                {r.ok}/{r.total}
              </b>
            </span>
            <div className="lc-recbar" aria-hidden="true">
              <i style={{ width: `${(r.done / r.total) * 100}%` }} />
            </div>
            <button type="button" className="al-link strong">
              查看详情 →
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
