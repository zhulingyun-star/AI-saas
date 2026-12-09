import { useState } from 'react';
import { Flame, Pencil, Plus, Trash2 } from 'lucide-react';
import { post, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Dialog } from '../../gy/ui';
import { useCanEditKnowledge, useMemes, useRefreshLists, type Meme } from '../knowledge/lists';

/**
 * 热梗 TOP 10（设计稿参考视频页右侧那块）。
 * 没有接任何外部热榜：团队自己维护当下的热梗、梗是什么意思、适合什么商品，排在前面的靠前。
 */
export default function HotMemes() {
  const q = useMemes();
  const canEdit = useCanEditKnowledge();
  const [editing, setEditing] = useState<Meme | 'new' | null>(null);
  const items = (q.data ?? []).slice(0, 10);
  return (
    <section className="gy-memes" aria-label="热梗">
      <header>
        <Flame size={15} aria-hidden="true" />
        <h2>热梗 TOP 10</h2>
        <span className="gy-muted">团队手动维护 · 没有接抖音热榜</span>
        {canEdit && (
          <Btn onClick={() => setEditing('new')}>
            <Plus size={14} aria-hidden="true" />
            加一条热梗
          </Btn>
        )}
      </header>
      {q.error ? (
        <p className="gy-muted">热梗加载失败：{(q.error as Error).message}</p>
      ) : items.length ? (
        <ol className="gy-memes-list">
          {items.map((m, i) => (
            <li key={m.id}>
              <span className="gy-memes-no num" data-top={i < 3 || undefined}>
                {i + 1}
              </span>
              <div>
                <b>{m.name}</b>
                {m.meaning && <p>{m.meaning}</p>}
                {m.fit && (
                  <p className="fit">
                    <em>适合</em>
                    {m.fit}
                  </p>
                )}
                {!!m.tags.length && (
                  <span className="gy-memes-tags">
                    {m.tags.map((t) => (
                      <i key={t}>{t}</i>
                    ))}
                  </span>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  className="gy-icon-btn"
                  aria-label={`修改热梗 ${m.name}`}
                  onClick={() => setEditing(m)}
                >
                  <Pencil size={14} />
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        !q.isPending && (
          <p className="gy-muted">
            还没有热梗。{canEdit ? '把最近刷到的热梗记下来，写脚本时一起参考。' : ''}
          </p>
        )
      )}
      {editing && (
        <MemeDialog meme={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function MemeDialog({ meme, onClose }: { meme: Meme | null; onClose: () => void }) {
  const { client, notify } = useWorkspace();
  const refresh = useRefreshLists();
  const [name, setName] = useState(meme?.name ?? '');
  const [meaning, setMeaning] = useState(meme?.meaning ?? '');
  const [fit, setFit] = useState(meme?.fit ?? '');
  const [tags, setTags] = useState((meme?.tags ?? []).join(' '));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    if (!name.trim()) return setErr('先写热梗的名字');
    setBusy(true);
    setErr('');
    const body = {
      name: name.trim(),
      meaning,
      fit,
      tags: tags.split(/[\s,，、]+/).filter(Boolean).slice(0, 8),
      revision: meme?.revision ?? 0,
    };
    try {
      if (meme) await put(`/clients/${client.id}/memes/${meme.id}`, body);
      else await post(`/clients/${client.id}/memes`, body);
      await refresh('memes');
      notify(meme ? '热梗已保存' : '已加入热梗');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!meme || !window.confirm(`删掉热梗「${meme.name}」？`)) return;
    setBusy(true);
    try {
      await request(`/clients/${client.id}/memes/${meme.id}`, { method: 'DELETE' });
      await refresh('memes');
      notify('热梗已删除');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={meme ? '修改热梗' : '加一条热梗'}
      onClose={onClose}
      footer={
        <>
          {meme && (
            <Btn variant="ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={14} aria-hidden="true" />
              删除
            </Btn>
          )}
          <span style={{ flex: 1 }} />
          <Btn onClick={onClose}>取消</Btn>
          <Btn variant="primary" onClick={() => void save()} disabled={busy}>
            保存
          </Btn>
        </>
      }
    >
      <div className="gy-memes-form">
        <label>
          <span>热梗</span>
          <input maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span>是什么意思</span>
          <textarea
            maxLength={300}
            rows={3}
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
          />
        </label>
        <label>
          <span>爆点和适合的商品</span>
          <textarea maxLength={300} rows={3} value={fit} onChange={(e) => setFit(e.target.value)} />
        </label>
        <label>
          <span>标签（空格隔开）</span>
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="反差 剧情 口播" />
        </label>
        {err && (
          <p className="gy-memes-err" role="alert">
            {err}
          </p>
        )}
      </div>
    </Dialog>
  );
}
