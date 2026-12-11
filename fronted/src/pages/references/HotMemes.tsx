import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { I } from '../../dz/Icon';
import { post, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Dialog } from '../../gy/ui';
import { useCanEditKnowledge, useMemes, useRefreshLists, type Meme } from '../knowledge/lists';

/**
 * 抖音热梗 TOP 10（设计稿 .meme-section）：两列可展开的卡片，展开看梗解释、爆点与适配、标签。
 * 没有接任何外部热榜，热度和涨幅没有数据来源所以不显示；团队自己维护，排在前面的靠前。
 */
export default function HotMemes() {
  const q = useMemes();
  const canEdit = useCanEditKnowledge();
  const [editing, setEditing] = useState<Meme | 'new' | null>(null);
  const items = (q.data ?? []).slice(0, 10);
  const latest = items
    .map((m) => m.updatedAt)
    .sort()
    .pop();
  return (
    <section className="meme-section" aria-label="热梗">
      <div className="meme-head">
        <h2 className="card-title">
          <I n="flame" size="sm" className="meme-flame" />
          抖音热梗 TOP 10
        </h2>
        <small>团队手动维护 · 点击条目展开梗解释与适配建议</small>
        <span className="meme-updated num">
          {latest ? `${shortDate(latest)} 更新` : '没有接抖音热榜'}
        </span>
        {canEdit && (
          <button type="button" className="meme-add" onClick={() => setEditing('new')}>
            <I n="plus" size="xs" />
            加一条热梗
          </button>
        )}
      </div>
      {q.error ? (
        <p className="meme-empty">热梗加载失败：{(q.error as Error).message}</p>
      ) : items.length ? (
        <div className="meme-grid">
          {items.map((m, i) => (
            <details
              key={m.id}
              className={`meme-card${i < 3 ? ' is-top3' : ''}`}
              open={i === 0 || undefined}
            >
              <summary>
                <span className="meme-rank num">{i + 1}</span>
                <span className="meme-name">{m.name}</span>
                {m.heat != null && (
                  <span className="meme-hot num">
                    <I n="flame" size="xs" />
                    {Math.round(m.heat / 10000).toLocaleString('en-US')}万
                  </span>
                )}
                {m.trendPct != null && (
                  <span className={`meme-trend num ${m.trendPct >= 0 ? 'is-up' : 'is-down'}`}>
                    {m.trendPct >= 0 ? '▲' : '▼'}
                    {Math.abs(m.trendPct)}%
                  </span>
                )}
                <I n="chev-d" size="sm" className="meme-chev" />
              </summary>
              <div className="meme-body">
                {m.meaning && (
                  <p className="meme-desc">
                    <b>梗解释：</b>
                    {m.meaning}
                  </p>
                )}
                {m.fit && (
                  <p className="meme-desc">
                    <b>爆点与适配：</b>
                    {m.fit}
                  </p>
                )}
                {!!m.tags.length && (
                  <div className="meme-tags">
                    {m.tags.map((t) => (
                      <span key={t} className="meme-tag">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <div className="meme-foot">
                  {canEdit ? (
                    <button
                      type="button"
                      className="meme-rel"
                      aria-label={`修改热梗 ${m.name}`}
                      onClick={() => setEditing(m)}
                    >
                      修改
                    </button>
                  ) : (
                    <span className="meme-rel">{m.createdBy}</span>
                  )}
                  <Link className="meme-link" to="/p/new?mode=remake">
                    去复刻 ›
                  </Link>
                </div>
              </div>
            </details>
          ))}
        </div>
      ) : (
        !q.isPending && (
          <p className="meme-empty">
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

const shortDate = (v: string) => {
  const d = new Date(/[zZ]|[+-]dd:?dd$/.test(v) ? v : v + 'Z');
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}月${d.getDate()}日`;
};

export function MemeDialog({ meme, onClose }: { meme: Meme | null; onClose: () => void }) {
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
      tags: tags
        .split(/[\s,，、]+/)
        .filter(Boolean)
        .slice(0, 8),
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
  // 删除前在弹窗底部原地确认（不用浏览器的 confirm 框）
  const [confirming, setConfirming] = useState(false);
  const remove = async () => {
    if (!meme) return;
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
          {meme && confirming ? (
            <>
              <span className="gy-confirm-ask">删掉热梗「{meme.name}」？删了不能恢复</span>
              <span style={{ flex: 1 }} />
              <Btn onClick={() => setConfirming(false)} disabled={busy}>
                先不删
              </Btn>
              <Btn variant="primary" danger onClick={() => void remove()} disabled={busy}>
                确认删除
              </Btn>
            </>
          ) : (
            <>
              {meme && (
                <Btn variant="ghost" onClick={() => setConfirming(true)} disabled={busy}>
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
          )}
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
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="反差 剧情 口播"
          />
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
