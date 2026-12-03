import { useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { DIMENSIONS, MODELS } from './data';
import { Empty, Pager } from './parts';

const NAMES = { models: '模特', outfits: '服装', scenes: '场景' } as const;

/** 模特 / 服装 / 场景库：搜索 + 新建，可收起的维度筛选面板，竖版卡片网格。 */
export default function RefLibTab({ kind }: { kind: 'models' | 'outfits' | 'scenes' }) {
  const name = NAMES[kind];
  const [open, setOpen] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const items = kind === 'models' ? MODELS : [];
  return (
    <div className="al-ref">
      <form className="al-goods-search" onSubmit={(e) => e.preventDefault()}>
        <input
          className="al-input"
          placeholder={`搜索 ID、${name}名称、标签或描述`}
          aria-label={`搜索${name}`}
        />
        <button type="submit" className="al-btn dark">
          搜索
        </button>
        <button type="button" className="al-btn dark">
          <Plus size={14} aria-hidden="true" />
          新建{name}
        </button>
      </form>
      <div className="al-dims">
        <button
          type="button"
          className="al-dims-toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          按维度筛选
          <ChevronDown size={14} className={open ? 'up' : ''} aria-hidden="true" />
        </button>
        {open &&
          DIMENSIONS[kind].map(([group, dims]) => (
            <div key={group} className="al-dims-row">
              <span className="al-dims-l">{group}</span>
              <div className="al-dims-opts">
                {dims.map((d) => {
                  const on = chosen.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`al-dim${on ? ' on' : ''}`}
                      aria-pressed={on}
                      onClick={() => setChosen((c) => (on ? c.filter((x) => x !== d) : [...c, d]))}
                    >
                      {d}
                      <ChevronDown size={12} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        <div className="al-dims-foot">
          <span>{chosen.length ? `已选 ${chosen.length} 个维度` : '未选择维度'}</span>
          <button type="button" className="al-dim" onClick={() => setChosen([])}>
            清空筛选
          </button>
        </div>
      </div>
      <p className="al-count">当前结果 {items.length} · 待入库 0</p>
      {items.length ? (
        <div className="al-refgrid">
          {items.map((m) => (
            <article key={m.id} className="al-refcard">
              <div className="al-refimg">
                <img src={m.img} alt="" loading="lazy" />
              </div>
              <div className="al-refb">
                <p className="al-refid">ID · {m.id}</p>
                <h3>{m.name}</h3>
                <div className="al-refrow">
                  <p>{m.tags}</p>
                  <button type="button" className="al-icon" aria-label={`编辑 ${m.name}`}>
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button type="button" className="al-icon danger" aria-label={`删除 ${m.name}`}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title={`还没有${name}`} hint={`点「新建${name}」上传第一张。`} />
      )}
      <Pager total={items.length} unit={`个${name}`} />
    </div>
  );
}
