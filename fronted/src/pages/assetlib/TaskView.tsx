import { useState } from 'react';
import { ArrowUp, Folder, Heart, Search, SlidersHorizontal } from 'lucide-react';
import { TASKS } from './data';
import { Select } from './parts';

/** 任务视图：左侧任务目录，右侧按任务分组看出片结果，底部浮起已选操作条。 */
export default function TaskView() {
  const [current, setCurrent] = useState('all');
  const [group, setGroup] = useState<'all' | 'byRun'>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [onlyGood, setOnlyGood] = useState(false);
  const shown = current === 'all' ? TASKS : TASKS.filter((t) => t.id === current);
  const total = shown.reduce((n, t) => n + t.images.length, 0);
  const allIds = shown.flatMap((t) => t.images.map((m) => t.id + m.id));
  const all = allIds.length > 0 && allIds.every((id) => picked.includes(id));
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <div className="al-task">
      <aside className="al-dir" aria-label="任务目录">
        <div className="al-dir-h">
          <strong>任务目录</strong>
          <small>{TASKS.length} 个</small>
        </div>
        <button
          type="button"
          className={`al-dir-all${current === 'all' ? ' on' : ''}`}
          onClick={() => setCurrent('all')}
        >
          <Folder size={15} aria-hidden="true" />
          <strong>全部任务</strong>
          <small>{TASKS.reduce((n, t) => n + t.images.length, 0)} 张</small>
        </button>
        {TASKS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`al-dir-item${current === t.id ? ' on' : ''}`}
            onClick={() => setCurrent(t.id)}
          >
            <img src={t.images[0]?.img} alt="" />
            <span>
              <b>{t.project}</b>
              <span>{t.title}</span>
              <small>
                {t.images.length} 张 · {t.maker}
              </small>
            </span>
          </button>
        ))}
      </aside>
      <section className="al-task-main">
        <div className="al-task-head">
          <div>
            <h1>{current === 'all' ? '全部任务' : shown[0]?.project}</h1>
            <p>
              共 {shown.length} 个任务 · {total} 张出片
            </p>
          </div>
          <button type="button" className="al-btn">
            <Folder size={14} aria-hidden="true" />
            交付记录 0
          </button>
        </div>
        <div className="al-taskfilters">
          <label className="al-search sq">
            <Search size={14} aria-hidden="true" />
            <input placeholder="搜索任务、需求、图片…" aria-label="搜索任务" />
          </label>
          <Select
            label="制作人"
            hideLabel
            value="所有制作人"
            options={['所有制作人', '林晓', '周一']}
          />
          <button
            type="button"
            className={`al-btn sq${onlyGood ? ' fav' : ''}`}
            aria-pressed={onlyGood}
            onClick={() => setOnlyGood(!onlyGood)}
          >
            <Heart size={14} aria-hidden="true" />
            满意
          </button>
          <Select
            label="状态"
            hideLabel
            value={`全部状态 · ${total} 张`}
            options={[`全部状态 · ${total} 张`, '待审', '已通过', '已打回']}
          />
          <button type="button" className="al-btn ghost sq">
            <SlidersHorizontal size={14} aria-hidden="true" />
            更多筛选
          </button>
          <button type="button" className="al-btn ghost sq">
            重置
          </button>
        </div>
        <div className="al-crumb">全部任务{current !== 'all' && ` / ${shown[0]?.project}`}</div>
        <div className="al-results bordered">
          <div className="al-results-l">
            <label className="al-check">
              <input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : allIds)} />
              全选当前结果
            </label>
            <span>筛选结果 {total} 张</span>
          </div>
          <div className="al-segbox" role="group" aria-label="分组方式">
            <button
              type="button"
              className={group === 'all' ? 'on' : ''}
              aria-pressed={group === 'all'}
              onClick={() => setGroup('all')}
            >
              全部结果
            </button>
            <button
              type="button"
              className={group === 'byRun' ? 'on' : ''}
              aria-pressed={group === 'byRun'}
              onClick={() => setGroup('byRun')}
            >
              按出片记录
            </button>
          </div>
        </div>
        {shown.map((t) => (
          <section key={t.id} className="al-taskblock" aria-label={t.project}>
            <div className="al-taskblock-h">
              <div>
                <h2>{t.project}</h2>
                <h3>{t.title}</h3>
                <small>
                  制作人：{t.maker} · 需求日期：{t.due}
                </small>
              </div>
              <div className="al-taskblock-a">
                <button type="button" className="al-btn">
                  查看需求
                </button>
                <button type="button" className="al-link" onClick={() => setCurrent(t.id)}>
                  只看本条
                </button>
                <button
                  type="button"
                  className="al-link"
                  onClick={() =>
                    setPicked((p) => [...new Set([...p, ...t.images.map((m) => t.id + m.id)])])
                  }
                >
                  选择本条
                </button>
              </div>
            </div>
            {group === 'byRun' && <div className="al-runlabel">第 1 次出片 · {t.due} 14:20</div>}
            <div className="al-taskgrid">
              {t.images.map((m) => {
                const id = t.id + m.id;
                const on = picked.includes(id);
                return (
                  <article key={id} className={`al-card${on ? ' picked' : ''}`}>
                    <div className="al-cover tall">
                      <img src={m.img} alt="" loading="lazy" />
                      <label className="al-card-check">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(id)}
                          aria-label={`选择 ${m.name}`}
                        />
                      </label>
                    </div>
                    <div className="al-card-b">
                      <span className="al-card-name">{m.name}</span>
                      <small className="al-card-file">
                        <span>{m.file}</span>
                        <span>{m.size}</span>
                      </small>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        <button
          type="button"
          className="al-top"
          aria-label="回到顶部"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp size={16} aria-hidden="true" />
        </button>
        <div className="al-selbar wide" role="region" aria-label="已选操作">
          <div className="al-selbar-l">
            <b>已选 {picked.length} 张</b>
            <small>勾选可多选</small>
          </div>
          <button type="button" className="al-btn ghost" disabled={!picked.length}>
            批量套版
          </button>
          <button
            type="button"
            className="al-btn ghost"
            disabled={!picked.length}
            onClick={() => setPicked([])}
          >
            取消选择
          </button>
          <button type="button" className="al-btn ghost" disabled={!picked.length}>
            查看已选
          </button>
          <button type="button" className="al-btn ghost" disabled={!picked.length}>
            批量改名
          </button>
          <button type="button" className="al-btn ghost" disabled={!picked.length}>
            下载
          </button>
          <button type="button" className="al-btn dark" disabled={!picked.length}>
            发给客户 · {picked.length} 张
          </button>
        </div>
      </section>
    </div>
  );
}
