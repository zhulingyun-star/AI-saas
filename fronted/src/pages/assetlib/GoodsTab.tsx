import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CATEGORY_TREE, GOODS } from './data';
import { Pager } from './parts';

/** 商品页签：左侧按系列的商品导航，右侧搜索 + 表格。 */
export default function GoodsTab() {
  const [cur, setCur] = useState('all');
  const [q, setQ] = useState('');
  const rows = GOODS.filter(
    (g) =>
      (cur === 'all' || g.series === cur || g.name === cur) && (!q || (g.name + g.sku).includes(q)),
  );
  return (
    <div className="al-goods">
      <aside className="al-gnav" aria-label="商品导航">
        <h2>商品导航</h2>
        <button
          type="button"
          className={`al-gnav-all${cur === 'all' ? ' on' : ''}`}
          onClick={() => setCur('all')}
        >
          全部商品
          <small>{GOODS.length}</small>
        </button>
        {CATEGORY_TREE.map((s) => (
          <div key={s.series} className="al-gnav-g">
            <button
              type="button"
              className={`al-gnav-s${cur === s.series ? ' on' : ''}`}
              onClick={() => setCur(s.series)}
            >
              {s.series}
            </button>
            {s.products.map((p) => {
              const g = GOODS.find((x) => x.name === p);
              return (
                <button
                  key={p}
                  type="button"
                  className={`al-gnav-p${cur === p ? ' on' : ''}`}
                  onClick={() => setCur(p)}
                >
                  <img src={g?.img} alt="" />
                  {p}
                </button>
              );
            })}
          </div>
        ))}
      </aside>
      <section className="al-goods-main">
        <form
          className="al-goods-search"
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <input
            className="al-input"
            placeholder="搜索商品名称、货号或 SKU"
            aria-label="搜索商品"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit" className="al-btn dark">
            搜索
          </button>
          <button type="button" className="al-btn dark">
            <Plus size={14} aria-hidden="true" />
            新建商品
          </button>
        </form>
        <div className="al-tablewrap">
          <table className="al-table">
            <thead>
              <tr>
                <th>商品与货号</th>
                <th>系列</th>
                <th>更新时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.id}>
                  <td>
                    <a href="#goods" className="al-rowlink">
                      <img src={g.img} alt="" />
                      <span>
                        <b>{g.name}</b>
                        <small>{g.sku} · 轻羽·服饰内容组</small>
                      </span>
                    </a>
                  </td>
                  <td>{g.series}</td>
                  <td>{g.updated}</td>
                  <td>
                    <div className="al-ops">
                      <button type="button" className="al-mini">
                        编辑
                      </button>
                      <button type="button" className="al-mini danger">
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager total={rows.length} unit="个商品" />
        </div>
      </section>
    </div>
  );
}
