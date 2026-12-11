import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, Upload, X } from 'lucide-react';
import { del, fileUrl, post, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { Asset } from '../../types';
import { Empty } from './parts';

type Kind = 'templates' | 'models' | 'outfits' | 'scenes' | 'voices' | 'ip';
const KIND_API: Record<Kind, string> = {
  templates: 'TEMPLATE',
  models: 'MODEL',
  outfits: 'GARMENT',
  scenes: 'SCENE',
  voices: 'VOICE',
  ip: 'IP',
};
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
const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}月${d.getDate()}日`;
};

/**
 * 资产库的分库（套版模板 / 模特库 / 穿搭库 / 场景库 / 声音库 / IP 库）：
 * 全部走真实素材接口落库（assets 表，kind 区分），刷新不丢；删除有引用保护（后端 409）。
 */
export default function SubLib({ kind }: { kind: Kind }) {
  const meta = META[kind];
  const apiKind = KIND_API[kind];
  const { client, notify } = useWorkspace();
  const cache = useQueryClient();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const assets = useQuery({
    queryKey: [client.id, 'assets'],
    queryFn: () => request<Asset[]>(`/clients/${client.id}/assets`),
  });
  const items = useMemo(
    () => (assets.data ?? []).filter((a) => a.kind === apiKind),
    [assets.data, apiKind],
  );
  const refresh = () => cache.invalidateQueries({ queryKey: [client.id, 'assets'] });

  const upload = useMutation({
    mutationFn: async (files: FileList) => {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append('kind', apiKind);
        fd.append('file', f);
        await post(`/clients/${client.id}/assets`, fd);
      }
    },
    onSuccess: async () => {
      await refresh();
      notify('已上传');
    },
    onError: (e) => notify((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/clients/${client.id}/assets/${id}`),
    onSuccess: async () => {
      await refresh();
      notify('已删除');
    },
    onError: (e) => notify((e as Error).message),
  });
  const addTag = async (it: Asset, t: string) => {
    const v = t.trim();
    if (!v) return;
    const tags = it.tags ? it.tags.split(/[,,]/).filter(Boolean) : [];
    if (tags.includes(v)) return setAdding(null);
    await put(`/clients/${client.id}/assets/${it.id}`, {
      name: it.name,
      kind: it.kind,
      sku: it.sku,
      tags: [...tags, v].join(','),
      metadata: it.metadata,
    });
    await refresh();
    setAdding(null);
    setDraft('');
  };

  const allTags = [...new Set(items.flatMap((i) => (i.tags ? i.tags.split(/[,,]/) : [])))].filter(
    Boolean,
  );
  const list = items.filter(
    (i) => (!q || (i.name + i.tags).includes(q)) && (!tag || i.tags.includes(tag)),
  );

  return (
    <div className="sl">
      <header className="sl-head">
        <div>
          <h1>{meta.name}库</h1>
          <p>{meta.desc}</p>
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
            if (e.target.files?.length) upload.mutate(e.target.files);
            e.target.value = '';
          }}
        />
      </header>
      {allTags.length > 0 && (
        <nav className="sl-tags" aria-label="标签筛选">
          <button
            type="button"
            className={`sl-tag${tag === '' ? ' is-active' : ''}`}
            onClick={() => setTag('')}
          >
            全部
          </button>
          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              className={`sl-tag${tag === t ? ' is-active' : ''}`}
              onClick={() => setTag(tag === t ? '' : t)}
            >
              {t}
            </button>
          ))}
        </nav>
      )}
      <section
        className={`sl-drop${over ? ' is-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) upload.mutate(e.dataTransfer.files);
        }}
      >
        {list.length === 0 && !assets.isPending ? (
          <Empty
            title={`还没有${meta.name}素材`}
            hint={`把${meta.accept.startsWith('audio') ? '音频' : '图片'}拖到这里，或点右上「上传${meta.name}」`}
          />
        ) : (
          <div className="sl-grid">
            {list.map((it) => (
              <article key={it.id} className="sl-card">
                <div className="sl-img">
                  {kind === 'voices' ? (
                    <audio src={fileUrl(client.id, it.id)} controls preload="metadata" />
                  ) : it.mime.startsWith('image/') ? (
                    <img src={fileUrl(client.id, it.id)} alt="" loading="lazy" />
                  ) : it.mime.startsWith('video/') ? (
                    <video src={fileUrl(client.id, it.id)} preload="metadata" muted playsInline />
                  ) : (
                    <span className="cover-none" />
                  )}
                  <button
                    type="button"
                    className="sl-del"
                    aria-label={`删除 ${it.name}`}
                    onClick={() => remove.mutate(it.id)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
                <div className="sl-body">
                  <b className="sl-name" title={it.name}>
                    {it.name}
                  </b>
                  <span className="sl-date num">{day(it.createdAt)}</span>
                  <div className="sl-tagrow">
                    {(it.tags ? it.tags.split(/[,,]/) : []).filter(Boolean).map((t) => (
                      <span key={t} className="sl-chip">
                        {t}
                      </span>
                    ))}
                    {adding === it.id ? (
                      <span className="sl-taginput">
                        <input
                          autoFocus
                          value={draft}
                          list={`sl-tags-${kind}`}
                          placeholder="加标签"
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => void addTag(it, draft)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void addTag(it, draft);
                            if (e.key === 'Escape') {
                              setAdding(null);
                              setDraft('');
                            }
                          }}
                        />
                        <button type="button" aria-label="取消" onClick={() => setAdding(null)}>
                          <X size={12} />
                        </button>
                      </span>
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
      </section>
      <datalist id={`sl-tags-${kind}`}>
        {[...new Set([...meta.tags, ...allTags])].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}
