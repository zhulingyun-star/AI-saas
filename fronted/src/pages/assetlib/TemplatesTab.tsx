import { useState } from 'react';
import { FileUp, Search, ImageOff } from 'lucide-react';
import { TEMPLATES } from './data';
import { Empty, Pager } from './parts';

const SUBS = ['模板库', '设计素材', '字体', '我的收藏'];

/** 版式模板：标题 + 上传按钮，下面二级页签和搜索，模板卡片网格。 */
export default function TemplatesTab() {
  const [sub, setSub] = useState(SUBS[0]);
  const [q, setQ] = useState('');
  const list = sub === '模板库' ? TEMPLATES.filter((t) => !q || t.name.includes(q)) : [];
  return (
    <div className="al-tpl">
      <header className="al-head">
        <div>
          <h1>版式模板</h1>
          <p>选一个模板，换上商品图，几步完成排版。</p>
        </div>
        <button type="button" className="al-btn dark sq lg">
          <FileUp size={15} aria-hidden="true" />
          上传 PSD 模板
        </button>
      </header>
      <div className="al-tpl-bar">
        <nav className="al-underline" aria-label="模板分类">
          {SUBS.map((s) => (
            <button
              key={s}
              type="button"
              className={s === sub ? 'on' : ''}
              aria-pressed={s === sub}
              onClick={() => setSub(s)}
            >
              {s}
            </button>
          ))}
        </nav>
        <form className="al-tpl-search" onSubmit={(e) => e.preventDefault()}>
          <Search size={14} aria-hidden="true" />
          <input
            placeholder="搜索模板名称"
            aria-label="搜索模板"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit">搜索</button>
        </form>
      </div>
      {list.length ? (
        <div className="al-tpl-grid">
          {list.map((t) => (
            <article key={t.id} className="al-tpl-card">
              <button type="button" className="al-tpl-cover" aria-label={`预览 ${t.name}`}>
                {t.img ? <img src={t.img} alt="" /> : <ImageOff size={20} aria-hidden="true" />}
              </button>
              <div className="al-tpl-b">
                <div className="al-tpl-t">
                  <h2>{t.name}</h2>
                  <span className="al-tpl-ok">可换图</span>
                </div>
                <span className="al-size">{t.size}</span>
                <div className="al-tpl-a">
                  <button type="button" className="al-btn">
                    使用模板
                  </button>
                  <button type="button" className="al-btn">
                    管理模板
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title={`还没有${sub}`} hint="上传后会出现在这里。" />
      )}
      <Pager total={list.length} unit="个模板" />
    </div>
  );
}
