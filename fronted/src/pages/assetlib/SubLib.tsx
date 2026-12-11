import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Search, Trash2, Upload, X } from 'lucide-react';
import { Empty } from './parts';

type Kind = 'templates' | 'models' | 'outfits' | 'scenes' | 'voices' | 'ip';
const META: Record<Kind, { name: string; desc: string; tags: string[]; accept: string }> = {
  templates: {
    accept: 'image/*',
    name: '套版模板',
    desc: '用于套版的模板素材，支持上传与标签管理',
    tags: ['主图', '详情', '封面'],
  },
  models: {
    accept: 'image/*',
    name: '模特',
    desc: '用于人物参考的模特素材',
    tags: ['女', '男', '25-35', '通勤', '运动'],
  },
  outfits: {
    accept: 'image/*',
    name: '穿搭',
    desc: '与商品搭配使用的穿搭素材',
    tags: ['通勤', '休闲', '冬季', '户外'],
  },
  scenes: {
    accept: 'image/*',
    name: '场景',
    desc: '用于场景与环境参考的素材',
    tags: ['室内', '街拍', '棚拍', '雪景'],
  },
  voices: {
    accept: 'audio/*',
    name: '声音',
    desc: '口播配音与 BGM 素材',
    tags: ['男声', '女声', '旁白', 'BGM'],
  },
  ip: {
    accept: 'image/*',
    name: 'IP',
    desc: '品牌 IP 角色设定与外观参考',
    tags: ['角色', '设定', '外观'],
  },
};
interface Item {
  id: string;
  name: string;
  url: string;
  tags: string[];
  date: string;
}

/**
 * 资产库的分库（套版模板 / 模特库 / 穿搭库 / 场景库）：上传自己的图、列表、加删标签、删除。
 * 本期只占位：图片留在这次打开的页面里，刷新就没了，接上后端后才会保存。
 */
export default function SubLib({ kind }: { kind: Kind }) {
  const meta = META[kind];
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (files: FileList | null) => {
    const want = meta.accept.startsWith('audio') ? 'audio/' : 'image/';
    const imgs = [...(files ?? [])].filter((f) => f.type.startsWith(want));
    if (!imgs.length) return;
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setItems((x) => [
      ...imgs.map((f, i) => {
        const url = URL.createObjectURL(f);
        urls.current.push(url);
        return {
          id: `${Date.now()}-${i}`,
          name: f.name.replace(/\.[^.]+$/, ''),
          url,
          tags: [],
          date,
        };
      }),
      ...x,
    ]);
  };
  const patch = (id: string, f: (it: Item) => Item) =>
    setItems((x) => x.map((it) => (it.id === id ? f(it) : it)));
  const addTag = (id: string, t: string) => {
    const v = t.trim();
    if (v) patch(id, (it) => (it.tags.includes(v) ? it : { ...it, tags: [...it.tags, v] }));
    setAdding(null);
    setDraft('');
  };
  const allTags = [...new Set(items.flatMap((i) => i.tags))];
  const list = items.filter(
    (i) => (!q || (i.name + i.tags.join('')).includes(q)) && (!tag || i.tags.includes(tag)),
  );
  return (
    <div className="sl">
      <header className="sl-head">
        <div>
          <h1>{meta.name}库</h1>
          <p>
            {meta.desc}
            <span className="al-tag">本期暂不保存，刷新后清空</span>
          </p>
        </div>
        <label className="sl-search">
          <Search size={14} aria-hidden="true" />
          <input
            placeholder="搜索名称或标签"
            aria-label={`搜索${meta.name}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button type="button" className="al-btn dark" onClick={() => file.current?.click()}>
          <Upload size={14} aria-hidden="true" />
          上传{meta.name}
        </button>
        <input
          ref={file}
          type="file"
          accept={meta.accept}
          multiple
          hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </header>
      {allTags.length > 0 && (
        <div className="sl-filter" role="group" aria-label="按标签筛选">
          <button type="button" className={tag ? '' : 'on'} onClick={() => setTag('')}>
            全部 {items.length}
          </button>
          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              className={t === tag ? 'on' : ''}
              aria-pressed={t === tag}
              onClick={() => setTag(t === tag ? '' : t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {items.length === 0 ? (
        <button
          type="button"
          className={`sl-drop${over ? ' over' : ''}`}
          onClick={() => file.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add(e.dataTransfer.files);
          }}
        >
          <ImagePlus size={22} aria-hidden="true" />
          <strong>还没有{meta.name}</strong>
          <span>拖入图片或点击选择文件，支持批量上传</span>
        </button>
      ) : list.length === 0 ? (
        <Empty title="没有符合的结果" hint="请调整关键词或标签筛选" />
      ) : (
        <div className="sl-grid">
          {list.map((it) => (
            <article key={it.id} className="sl-card">
              <div className="sl-img">
                {kind === 'voices' ? (
                  <audio src={it.url} controls preload="metadata" />
                ) : (
                  <img src={it.url} alt="" loading="lazy" />
                )}
                <button
                  type="button"
                  className="sl-del"
                  aria-label={`删除 ${it.name}`}
                  title="删除"
                  onClick={() => setItems((x) => x.filter((y) => y.id !== it.id))}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="sl-body">
                <input
                  className="sl-name"
                  aria-label="名称"
                  value={it.name}
                  onChange={(e) => patch(it.id, (x) => ({ ...x, name: e.target.value }))}
                />
                <small>{it.date} 上传</small>
                <div className="sl-tags">
                  {it.tags.map((t) => (
                    <span key={t}>
                      {t}
                      <button
                        type="button"
                        aria-label={`去掉标签 ${t}`}
                        onClick={() =>
                          patch(it.id, (x) => ({ ...x, tags: x.tags.filter((y) => y !== t) }))
                        }
                      >
                        <X size={10} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  {adding === it.id ? (
                    <input
                      autoFocus
                      className="sl-taginput"
                      aria-label="新标签"
                      placeholder="标签，回车"
                      list={`sl-tags-${kind}`}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={() => addTag(it.id, draft)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addTag(it.id, draft);
                        if (e.key === 'Escape') {
                          setAdding(null);
                          setDraft('');
                        }
                      }}
                    />
                  ) : (
                    <button type="button" className="sl-addtag" onClick={() => setAdding(it.id)}>
                      + 标签
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <datalist id={`sl-tags-${kind}`}>
        {[...new Set([...meta.tags, ...allTags])].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}
