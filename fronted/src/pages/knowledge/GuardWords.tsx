import { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { request, post } from '../../api';
import { useWorkspace } from '../../components/UI';
import GySelect from '../../gy/Select';
import {
  GUARD_KIND,
  useCanEditKnowledge,
  useGuardWords,
  useRefreshLists,
  type GuardKind,
} from './lists';

/**
 * 防串牌黑名单（设计稿 gy-knowledge 顶部那块）：竞品名、竞品标志、非主推款这类不能出现的说法。
 * 存在后端，分镜、出片词的广告用语检查会把这些词标成「防串牌」。
 */
export default function GuardWords() {
  const { client, notify } = useWorkspace();
  const q = useGuardWords();
  const refresh = useRefreshLists();
  const canEdit = useCanEditKnowledge();
  const [word, setWord] = useState('');
  const [kind, setKind] = useState<GuardKind>('BRAND');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const items = q.data ?? [];

  const add = async () => {
    const w = word.trim();
    if (w.length < 2) {
      setErr('至少 2 个字，太短会误伤正常台词');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await post(`/clients/${client.id}/guard-words`, { word: w, kind, note: note.trim() });
      setWord('');
      setNote('');
      await refresh('guard-words');
      notify(`「${w}」已加入防串牌黑名单`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string, w: string) => {
    try {
      await request(`/clients/${client.id}/guard-words/${id}`, { method: 'DELETE' });
      await refresh('guard-words');
      notify(`「${w}」已移出黑名单`);
    } catch (e) {
      notify((e as Error).message);
    }
  };

  return (
    <section className="kb-guard" aria-label="防串牌黑名单">
      <header>
        <ShieldAlert size={15} aria-hidden="true" />
        <h3>防串牌黑名单</h3>
        <span className="kb-count">
          {items.length} 个词 · 分镜和出片词里出现会被标成「防串牌」
        </span>
      </header>
      {q.error ? (
        <p className="kb-muted">黑名单加载失败：{(q.error as Error).message}</p>
      ) : (
        <ul className="kb-guard-list">
          {items.map((g) => (
            <li key={g.id} data-kind={g.kind}>
              <small>
                <i aria-hidden="true" />
                {GUARD_KIND[g.kind] ?? g.kind}
              </small>
              <b>{g.word}</b>
              {g.note && <span title={g.note}>{g.note}</span>}
              {canEdit && (
                <button
                  type="button"
                  className="kb-guard-x"
                  aria-label={`移出黑名单 ${g.word}`}
                  title="移出黑名单"
                  onClick={() => void remove(g.id, g.word)}
                >
                  <X size={13} />
                </button>
              )}
            </li>
          ))}
          {!items.length && !q.isPending && (
            <li className="kb-guard-empty">
              还没有词。把竞品名、竞品标志、不能露出的款式加进来，写分镜时会自动提醒。
            </li>
          )}
        </ul>
      )}
      {canEdit && (
        <form
          className="kb-guard-add"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            aria-label="黑名单的词"
            placeholder="不能出现的词，如 竞品名"
            maxLength={30}
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
          <GySelect
            aria-label="类别"
            value={kind}
            onChange={(e) => setKind(e.target.value as GuardKind)}
          >
            {(Object.keys(GUARD_KIND) as GuardKind[]).map((k) => (
              <option key={k} value={k}>
                {GUARD_KIND[k]}
              </option>
            ))}
          </GySelect>
          <input
            aria-label="原因"
            placeholder="原因（选填），如 竞品 A 的标志条纹"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button type="submit" className="al-btn dark" disabled={busy || !word.trim()}>
            加入黑名单
          </button>
          {err && (
            <span className="kb-guard-err" role="alert">
              {err}
            </span>
          )}
        </form>
      )}
    </section>
  );
}
