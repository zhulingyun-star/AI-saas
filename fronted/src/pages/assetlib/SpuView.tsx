import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, Search } from 'lucide-react';
import { fileUrl } from '../../api';
import { useWorkspace } from '../../components/UI';
import { folderPath, shortDate, useLibrary, type ProductItem } from '../products/data';

/** 商品最近一次更新：分析时间和图片上传时间里最晚的那个 */
function updatedAt(p: ProductItem) {
  return [p.info?.analysis?.analyzedAt, ...p.group.assets.map((a) => a.createdAt + 'Z')]
    .filter(Boolean)
    .sort()
    .pop();
}

/**
 * 资产库「SPU 商品」页签：左边按系列（商品文件夹）展开的商品导航，右边搜索、新建和商品表。
 * 数据就是商品库里的商品；编辑进商品详情。
 */
export default function SpuView() {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const { folders, products, isPending, error } = useLibrary();
  const [series, setSeries] = useState('all');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const groups = [
    ...folders.map((f) => ({
      id: f.id,
      name: folderPath(folders, f.id),
      items: products.filter((p) => p.folderId === f.id),
    })),
    { id: 'unfiled', name: '未分类', items: products.filter((p) => !p.folderId) },
  ].filter((g) => g.items.length);

  const q = query.trim().toLowerCase();
  const rows = products.filter(
    (p) =>
      (series === 'all' || (series === 'unfiled' ? !p.folderId : p.folderId === series)) &&
      (!q || `${p.group.productName} ${p.group.sku}`.toLowerCase().includes(q)),
  );
  const toggle = (id: string) =>
    setClosed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const thumb = (p: ProductItem, cls: string) => (
    <span className={cls}>
      {p.group.cover.mime.startsWith('image/') && (
        <img src={fileUrl(client.id, p.group.cover.id)} alt="" loading="lazy" />
      )}
    </span>
  );
  const edit = (p: ProductItem) => navigate(`/products/${p.anchorId}`);

  return (
    <div className="al-spu">
      <aside className="al-spu-nav" aria-label="商品导航">
        <div className="al-spu-cap">商品导航</div>
        <button
          type="button"
          className={`al-spu-all${series === 'all' ? ' on' : ''}`}
          onClick={() => setSeries('all')}
        >
          全部商品
        </button>
        {groups.map((g) => {
          const open = !closed.has(g.id);
          return (
            <div key={g.id} className="al-spu-g">
              <div className={`al-spu-gh${series === g.id ? ' on' : ''}`}>
                <button
                  type="button"
                  className="al-spu-tw"
                  aria-label={open ? `收起${g.name}` : `展开${g.name}`}
                  aria-expanded={open}
                  onClick={() => toggle(g.id)}
                >
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                <button type="button" className="al-spu-gn" onClick={() => setSeries(g.id)}>
                  {g.name}
                </button>
              </div>
              {open &&
                g.items.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className="al-spu-item"
                    title={p.group.productName}
                    onClick={() => edit(p)}
                  >
                    {thumb(p, 'al-spu-mini')}
                    <span>{p.group.productName}</span>
                  </button>
                ))}
            </div>
          );
        })}
      </aside>
      <section className="al-spu-main">
        <form
          className="al-spu-bar"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(draft);
          }}
        >
          <label className="al-spu-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="搜索商品"
              placeholder="搜索商品名称或 SKU"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (!e.target.value) setQuery('');
              }}
            />
          </label>
          <button type="submit" className="al-spu-btn">
            搜索
          </button>
          <button type="button" className="al-spu-btn" onClick={() => navigate('/products/new')}>
            <Plus size={14} aria-hidden="true" />
            新建 SPU
          </button>
        </form>
        <div className="al-tablewrap al-spu-table">
          <table className="al-table">
            <thead>
              <tr>
                <th>商品与 SPU</th>
                <th>系列</th>
                <th>更新</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {error ? (
                <tr>
                  <td colSpan={4} className="al-spu-empty">
                    商品加载失败：{(error as Error).message}
                  </td>
                </tr>
              ) : isPending ? (
                <tr>
                  <td colSpan={4} className="al-spu-empty">
                    正在加载商品…
                  </td>
                </tr>
              ) : !rows.length ? (
                <tr>
                  <td colSpan={4} className="al-spu-empty">
                    {products.length ? '没有找到匹配的商品' : '还没有商品，点「新建 SPU」添加'}
                  </td>
                </tr>
              ) : (
                rows.map((p) => (
                  <tr key={p.key}>
                    <td>
                      <button type="button" className="al-rowlink" onClick={() => edit(p)}>
                        {thumb(p, 'al-spu-th')}
                        <span className="al-spu-name">
                          <b>{p.group.productName}</b>
                          <small>{[p.group.sku || 'SKU 未设置', client.name].join(' · ')}</small>
                        </span>
                      </button>
                    </td>
                    <td className="al-spu-series">{folderPath(folders, p.folderId)}</td>
                    <td>{shortDate(updatedAt(p))}</td>
                    <td>
                      <span className="al-spu-ops">
                        <button type="button" onClick={() => edit(p)}>
                          编辑
                        </button>
                        <button type="button" className="danger" disabled title="删除商品暂未开放">
                          删除
                        </button>
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
