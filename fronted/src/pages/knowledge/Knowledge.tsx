import GySelect from '../../gy/Select';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { del, post, put, request } from '../../api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useData, useWorkspace } from '../../components/UI';
import type { Preset } from '../../types';
import { Btn, Dialog } from '../../gy/ui';
import { I, type IconName } from '../../dz/Icon';
import { Pager } from '../../dz/Pager';
import { MemeDialog } from '../references/HotMemes';
import {
  GUARD_KIND,
  useCanEditKnowledge,
  useGuardWords,
  useMemes,
  useRefreshLists,
  type GuardKind,
  type Meme,
} from './lists';

type Cat = 'all' | 'algo' | 'brand' | 'ops';
type Service = 'documents' | 'graph' | 'api' | 'logs';
const CATS: { key: Cat; label: string; icon: IconName }[] = [
  { key: 'all', label: '全部知识', icon: 'doc' },
  { key: 'algo', label: '平台算法规则', icon: 'tag' },
  { key: 'brand', label: '品牌调性与防串牌', icon: 'shield' },
  { key: 'ops', label: '运营自设话术', icon: 'msg' },
];
/** 规则的三类（设计稿 knote.is-algo / is-hard / is-ops 三种底色）；没分类的规则归运营自设 */
type RuleCat = 'ALGO' | 'BRAND' | 'OPS';
const ruleCat = (r: Preset): RuleCat =>
  r.category === 'ALGO' || r.category === 'BRAND' ? r.category : 'OPS';
const CAT_OF: Record<RuleCat, Exclude<Cat, 'all'>> = { ALGO: 'algo', BRAND: 'brand', OPS: 'ops' };
const RULE_LABEL: Record<RuleCat, string> = { ALGO: '平台算法', BRAND: '品牌硬规则', OPS: '运营话术' };
const RULE_CLASS: Record<RuleCat, string> = { ALGO: 'is-algo', BRAND: 'is-hard', OPS: 'is-ops' };
const SERVICES: { key: Service; label: string; icon: IconName; empty: string }[] = [
  {
    key: 'documents',
    label: '原文档',
    icon: 'doc',
    empty: '上传的话术文档会直接变成一条创作规则（在「创作规则」里），原文件不单独保存。',
  },
  { key: 'graph', label: '知识图谱', icon: 'graph', empty: '知识图谱还没接入。' },
  { key: 'api', label: '接口服务', icon: 'plug', empty: '知识库的对外接口还没开放。' },
  { key: 'logs', label: '问答记录', icon: 'msg', empty: 'AI 问答还没接入，所以还没有问答记录。' },
];
const NOTE_CLASS: Record<GuardKind, string> = {
  PLATFORM: '',
  BRAND: ' is-brand',
  USER: ' is-user',
};
const md = (iso?: string) => (iso ? iso.slice(5, 10) : '');

type Entry =
  | { type: 'rule'; id: string; title: string; on: boolean; date: string; rule: Preset }
  | { type: 'meme'; id: string; title: string; on: boolean; date: string; meme: Meme };

/**
 * 知识库（设计稿 v-knowledge）：左栏知识分类 + 知识服务，右边防串牌黑名单便签和知识便签卡。
 * 都是真数据：创作规则（写脚本和出片时会带上）、防串牌黑名单、团队维护的热梗。
 */
export default function Knowledge() {
  const { client, notify } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const canEdit = useCanEditKnowledge();
  const presets = useData<Preset[]>('presets');
  const guards = useGuardWords();
  const memes = useMemes();
  const refreshLists = useRefreshLists();
  // 左栏「原文档」角标：上传的原文档数量
  const docList = useQuery({
    queryKey: [client.id, 'kdocs'],
    queryFn: () =>
      request<{ id: string; name: string; sizeBytes: number; at: string }[]>(
        `/clients/${client.id}/knowledge/documents`,
      ),
  });
  const docCount = docList.data?.length ?? 0;
  const [editRule, setEditRule] = useState<Preset | 'new' | null>(null);
  const [editMeme, setEditMeme] = useState<Meme | 'new' | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const file = useRef<HTMLInputElement>(null);
  const service = params.get('view') as Service | null;
  const svc = SERVICES.find((s) => s.key === service);
  const cat: Cat = (CATS.find((c) => c.key === params.get('cat'))?.key ?? 'all') as Cat;
  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    setParams(p, { replace: true });
    setPage(1);
  };

  const rules = (presets.data ?? []).filter((p) => p.kind === 'RULE');
  const memeList = memes.data ?? [];
  const words = guards.data ?? [];
  const entries: Entry[] = [
    ...rules
      .filter((r) => cat === 'all' || CAT_OF[ruleCat(r)] === cat)
      .map((r) => ({
        type: 'rule' as const,
        id: r.id,
        title: r.name,
        on: r.enabled,
        date: r.updatedAt ?? '',
        rule: r,
      })),
    ...(cat === 'all' || cat === 'ops'
      ? memeList.map((m) => ({
          type: 'meme' as const,
          id: m.id,
          title: m.name,
          on: true,
          date: m.updatedAt,
          meme: m,
        }))
      : []),
  ];
  const ofCat = (c: RuleCat) => rules.filter((r) => ruleCat(r) === c).length;
  const counts: Record<Cat, number> = {
    all: rules.length + memeList.length + words.length,
    algo: ofCat('ALGO'),
    brand: ofCat('BRAND') + words.length,
    ops: ofCat('OPS') + memeList.length,
  };
  const shown = entries.slice((page - 1) * size, page * size);
  const loading = presets.isPending || memes.isPending;
  const title = svc ? svc.label : CATS.find((c) => c.key === cat)!.label;

  /** 上传话术文档：读出文本存成一条创作规则（只认纯文本；PDF、Word 还解析不了） */
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(txt|md)$/i.test(f.name) && !f.type.startsWith('text/')) {
      notify('现在只能上传 .txt 或 .md 文本；PDF、Word 请先复制成文本');
      return;
    }
    const text = (await f.text()).trim();
    if (!text) return notify('文档是空的');
    if (text.length > 10000) return notify('文档太长了，一条规则最多 1 万字，请拆开上传');
    try {
      await post(`/clients/${client.id}/presets`, {
        name: f.name.replace(/\.[^.]+$/, '').slice(0, 100),
        kind: 'RULE',
        content: text,
        enabled: true,
      });
      await presets.refetch();
      notify(`「${f.name}」已存成创作规则`);
      go({ cat: 'ops' });
    } catch (e) {
      notify((e as Error).message);
    }
  };

  return (
    <section className="dz-view view-knowledge">
      <div className="body-frame">
        <aside className="kside">
          <button
            type="button"
            className="btn-upload"
            disabled={!canEdit}
            title={canEdit ? '上传 .txt / .md，存成一条创作规则' : '只有管理员和组长可以改知识库'}
            onClick={() => file.current?.click()}
          >
            <I n="upload" size="sm" />
            <span>上传话术文档</span>
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".txt,.md,text/plain,text/markdown"
            aria-label="选择话术文档"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <p className="kside-label">
            知识分类
            {canEdit && (
              <button
                type="button"
                className="kside-add"
                aria-label="新建规则"
                title="新建规则"
                onClick={() => setEditRule('new')}
              >
                <I n="plus" size="xs" />
              </button>
            )}
          </p>
          <nav aria-label="知识分类">
            {CATS.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`kside-item${!svc && cat === c.key ? ' is-active' : ''}`}
                aria-current={!svc && cat === c.key ? 'true' : undefined}
                onClick={() => go({ cat: c.key === 'all' ? null : c.key })}
              >
                <I n={c.icon} size="sm" />
                <span className="lbl">{c.label}</span>
                <span className="cnt num">{counts[c.key]}</span>
              </button>
            ))}
          </nav>
          <div className="kside-divider" />
          <p className="kside-label">知识服务</p>
          <nav aria-label="知识服务">
            {SERVICES.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`kside-item${service === s.key ? ' is-active' : ''}`}
                aria-current={service === s.key ? 'page' : undefined}
                onClick={() => go({ view: s.key })}
              >
                <I n={s.icon} size="sm" />
                <span className="lbl">{s.label}</span>
                {s.key === 'documents' && !!docCount && (
                  <span className="badge-amber num">{docCount}</span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        <main className="kmain">
          <div className="main-head">
            <h1 className="page-title">
              {title}{' '}
              {!svc && (
                <em className="num" aria-hidden="true">
                  {counts[cat]}
                </em>
              )}
            </h1>
            <div className="k-actions">
              <button type="button" className="btn-dark" onClick={() => setAskOpen(true)}>
                <I n="bot" size="sm" />
                <span>AI 问答</span>
              </button>
            </div>
          </div>

          {svc ? (
            <ServiceView service={svc.key} canEdit={canEdit} />
          ) : (
            <>
              {(cat === 'all' || cat === 'brand') && <GuardNotes canEdit={canEdit} />}
              {(
                <section className="table-card">
                  <div className="kb-notes" role="list" aria-label="知识条目">
                    {shown.map((e) => (
                      <button
                        key={`${e.type}-${e.id}`}
                        type="button"
                        role="listitem"
                        className={`knote ${e.type === 'rule' ? RULE_CLASS[ruleCat(e.rule)] : 'is-ops'}`}
                        title={e.type === 'rule' ? e.rule.content : e.meme.meaning || e.meme.fit}
                        aria-label={`${canEdit ? '修改' : '查看'} ${e.title}`}
                        onClick={() =>
                          e.type === 'rule' ? setEditRule(e.rule) : canEdit && setEditMeme(e.meme)
                        }
                      >
                        <span className="knote-top">
                          <span className="knote-lvl">
                            {e.type === 'rule' ? RULE_LABEL[ruleCat(e.rule)] : '运营热梗'}
                          </span>
                          {e.type === 'rule' ? (
                            <span className="knote-hits num">召回 {e.rule.recalls ?? 0}</span>
                          ) : (
                            e.meme.tags.length > 0 && (
                              <span className="knote-hits">{e.meme.tags.slice(0, 2).join(' · ')}</span>
                            )
                          )}
                        </span>
                        <span className="knote-title">{e.title}</span>
                        <span className="knote-foot">
                          <span
                            className={`st ${!e.on ? 'is-off' : e.type === 'rule' && e.rule.level === 'MUST' ? 'is-must' : 'is-ok'}`}
                          >
                            <i />
                            {!e.on ? '已停用' : e.type === 'rule' && e.rule.level === 'MUST' ? '必达' : '生效中'}
                          </span>
                          <span className="knote-date num">{md(e.date)}</span>
                        </span>
                      </button>
                    ))}
                    {!shown.length && (
                      <p className="k-none">
                        {loading
                          ? '正在加载…'
                          : cat === 'all'
                            ? '知识库还是空的。可以上传话术文档，或者新建一条规则。'
                            : '这一类还没有知识。新建规则时选好分类，就会出现在这里。'}
                      </p>
                    )}
                  </div>
                  {entries.length > 0 && (
                    <Pager
                      total={entries.length}
                      page={page}
                      size={size}
                      sizes={[10, 20]}
                      onPage={setPage}
                      onSize={(n) => {
                        setSize(n);
                        setPage(1);
                      }}
                    />
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>
      {askOpen && <AskDialog onClose={() => setAskOpen(false)} />}
      {editRule && (
        <RuleDialog
          rule={editRule === 'new' ? null : editRule}
          canEdit={canEdit}
          onClose={() => setEditRule(null)}
          onSaved={() => void presets.refetch()}
        />
      )}
      {editMeme && (
        <MemeDialog
          meme={editMeme === 'new' ? null : editMeme}
          onClose={() => {
            setEditMeme(null);
            void refreshLists('memes');
          }}
        />
      )}
    </section>
  );
}

/** 防串牌黑名单便签：每个词一张签，按层级（平台 / 品牌 / 团队自定）上色；可以加、删 */
function GuardNotes({ canEdit }: { canEdit: boolean }) {
  const { client, notify } = useWorkspace();
  const q = useGuardWords();
  const refresh = useRefreshLists();
  const [word, setWord] = useState('');
  const [kind, setKind] = useState<GuardKind>('BRAND');
  const [busy, setBusy] = useState(false);
  const items = q.data ?? [];
  const add = async () => {
    const w = word.trim();
    if (w.length < 2) return notify('至少 2 个字，太短会误伤正常台词');
    setBusy(true);
    try {
      await post(`/clients/${client.id}/guard-words`, { word: w, kind, note: '' });
      setWord('');
      await refresh('guard-words');
      notify(`「${w}」已加入防串牌黑名单`);
    } catch (e) {
      notify((e as Error).message);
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
    <section className="bl-notes" aria-label="防串牌黑名单">
      <div className="bl-notes-head">
        <span className="bl-label">
          <I n="ban" size="sm" />
          <span>防串牌黑名单</span>
        </span>
        <span className="muted" title="分镜和出片词里出现会被标成「防串牌」">按知识层级分签</span>
      </div>
      <div className="notes-grid">
        {items.map((g) => (
          <div key={g.id} className={`note${NOTE_CLASS[g.kind] ?? ''}`}>
            <span className="note-type">
              <i />
              {GUARD_KIND[g.kind] ?? g.kind}
            </span>
            <p>{g.note ? `${g.note}：${g.word}` : g.word}</p>
            {canEdit && (
              <button
                type="button"
                className="note-x"
                aria-label={`把 ${g.word} 移出黑名单`}
                onClick={() => void remove(g.id, g.word)}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {canEdit && (
          <form
            className="note is-new"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <GySelect
              className="note-kind"
              aria-label="黑名单层级"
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
              aria-label="不能出现的词"
              placeholder="不能出现的词，回车加入"
              maxLength={40}
              value={word}
              disabled={busy}
              onChange={(e) => setWord(e.target.value)}
            />
          </form>
        )}
        {!items.length && !canEdit && <p className="k-none">还没有黑名单词。</p>}
      </div>
    </section>
  );
}

/** 创作规则：名字、内容、是否启用；启用的规则写脚本和出片时会带上 */
function RuleDialog({
  rule,
  canEdit,
  onClose,
  onSaved,
}: {
  rule: Preset | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { client, notify } = useWorkspace();
  const [name, setName] = useState(rule?.name ?? '');
  const [content, setContent] = useState(rule?.content ?? '');
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [category, setCategory] = useState<RuleCat>(rule ? ruleCat(rule) : 'OPS');
  const [level, setLevel] = useState<'MUST' | 'ON'>(rule?.level === 'MUST' ? 'MUST' : 'ON');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    if (!name.trim() || !content.trim()) return setErr('名字和内容都要写');
    setBusy(true);
    setErr('');
    const body = { name: name.trim(), kind: 'RULE', content: content.trim(), enabled, category, level };
    try {
      if (rule) await put(`/clients/${client.id}/presets/${rule.id}`, body);
      else await post(`/clients/${client.id}/presets`, body);
      onSaved();
      notify(rule ? '规则已保存' : '已新建规则');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={!canEdit ? '创作规则' : rule ? '修改创作规则' : '新建创作规则'}
      onClose={onClose}
      width={620}
      footer={
        canEdit ? (
          <>
            <Btn onClick={onClose}>取消</Btn>
            <Btn variant="primary" busy={busy} onClick={() => void save()}>
              保存
            </Btn>
          </>
        ) : (
          <Btn onClick={onClose}>关闭</Btn>
        )
      }
    >
      <div className="gy-memes-form">
        <label>
          <span>规则名称</span>
          <input
            maxLength={100}
            value={name}
            disabled={!canEdit}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          <span>知识分类</span>
          <GySelect
            value={category}
            disabled={!canEdit}
            onChange={(e) => setCategory(e.target.value as RuleCat)}
          >
            {(Object.keys(RULE_LABEL) as RuleCat[]).map((k) => (
              <option key={k} value={k}>
                {RULE_LABEL[k]}
              </option>
            ))}
          </GySelect>
        </label>
        <label>
          <span>约束级别</span>
          <GySelect
            value={level}
            disabled={!canEdit}
            onChange={(e) => setLevel(e.target.value as 'MUST' | 'ON')}
          >
            <option value="ON">生效中（参考）</option>
            <option value="MUST">必达（每条成片都要满足）</option>
          </GySelect>
        </label>
        <label>
          <span>规则内容</span>
          <textarea
            rows={8}
            maxLength={10000}
            value={content}
            disabled={!canEdit}
            onChange={(e) => setContent(e.target.value)}
          />
        </label>
        <label className="gy-check">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!canEdit}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>启用（写脚本和出片时带上这条规则）</span>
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

/** AI 问答：POST /knowledge/ask，基于当前客户真实规则/黑名单/热梗作答并落日志 */
function AskDialog({ onClose }: { onClose: () => void }) {
  const { client } = useWorkspace();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ text: string; hits: number; elapsedMs: number } | null>(
    null,
  );
  const ask = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    try {
      const r = await post<{ answer: string; hits: number; elapsedMs: number }>(
        `/clients/${client.id}/knowledge/ask`,
        { question: q.trim() },
      );
      setAnswer({ text: r.answer, hits: r.hits, elapsedMs: r.elapsedMs });
    } catch (e) {
      setAnswer({ text: (e as Error).message, hits: 0, elapsedMs: 0 });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="AI 问答" onClose={onClose}>
      <div className="ask-box">
        <textarea
          className="ask-input"
          placeholder="问知识库：规则、防串牌黑名单、热梗、原文档里写了什么…"
          rows={3}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask();
            }
          }}
        />
        <button
          type="button"
          className="btn-dark"
          onClick={() => void ask()}
          disabled={busy || !q.trim()}
        >
          {busy ? '正在检索…' : '提问'}
        </button>
      </div>
      {answer && (
        <div className="ask-answer">
          <div className="ai-status">
            <I n="bot" size="xs" />
            <span>
              知识库 · 命中 {answer.hits} 条 · 用时 {answer.elapsedMs}ms
            </span>
          </div>
          <p style={{ whiteSpace: 'pre-wrap' }}>{answer.text}</p>
        </div>
      )}
    </Dialog>
  );
}

/** 知识服务真实视图：原文档 / 知识图谱 / 接口服务 / 问答记录 */
function ServiceView({ service, canEdit }: { service: string; canEdit: boolean }) {
  const [keyStep, setKeyStep] = useState<null | 'name' | { key: string; note: string }>(null);
  const { client, notify } = useWorkspace();
  const cache = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const docs = useQuery({
    queryKey: [client.id, 'kdocs'],
    queryFn: () =>
      request<{ id: string; name: string; sizeBytes: number; at: string }[]>(
        `/clients/${client.id}/knowledge/documents`,
      ),
    enabled: service === 'documents',
  });
  const logs = useQuery({
    queryKey: [client.id, 'qa-logs'],
    queryFn: () =>
      request<{ question: string; answer: string; hits: number; at: string }[]>(
        `/clients/${client.id}/knowledge/qa-logs`,
      ),
    enabled: service === 'logs',
  });
  const graph = useQuery({
    queryKey: [client.id, 'kgraph'],
    queryFn: () =>
      request<{
        nodes: { id: string; label: string; kind: string }[];
        edges: { from: string; to: string; label: string }[];
      }>(`/clients/${client.id}/knowledge/graph`),
    enabled: service === 'graph',
  });
  const keys = useQuery({
    queryKey: [client.id, 'api-keys'],
    queryFn: () =>
      request<{ id: string; name: string; prefix: string; createdAt: string }[]>(
        `/clients/${client.id}/knowledge/api-keys`,
      ),
    enabled: service === 'api',
  });

  if (service === 'documents')
    return (
      <section className="table-card">
        <div className="main-head">
          <h1 className="page-title">原文档</h1>
          {canEdit && (
            <button type="button" className="btn-dark" onClick={() => fileRef.current?.click()}>
              <I n="upload" size="sm" />
              <span>上传文档</span>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            hidden
            accept=".txt,.md,text/plain,text/markdown"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const text = (await f.text()).trim();
              if (!text) return notify('文档是空的');
              await post(`/clients/${client.id}/knowledge/documents`, {
                name: f.name.replace(/\.[^.]+$/, '').slice(0, 100),
                content: text.slice(0, 10000),
              });
              await cache.invalidateQueries({ queryKey: [client.id, 'kdocs'] });
              notify(`「${f.name}」已入库`);
            }}
          />
        </div>
        <ul className="kdoc-list">
          {(docs.data ?? []).map((d) => (
            <li key={d.id}>
              <I n="file-check" size="sm" />
              <span className="kdoc-name">{d.name}</span>
              <span className="num">{Math.max(1, Math.round(d.sizeBytes))} 字</span>
              {canEdit && (
                <button
                  type="button"
                  className="sl-addtag"
                  onClick={async () => {
                    await del(`/clients/${client.id}/knowledge/documents/${d.id}`);
                    await cache.invalidateQueries({ queryKey: [client.id, 'kdocs'] });
                    notify('已删除');
                  }}
                >
                  删除
                </button>
              )}
            </li>
          ))}
          {!docs.isPending && !(docs.data ?? []).length && (
            <p className="k-none">还没有原文档。上传 .txt / .md 后这里可预览、可删除。</p>
          )}
        </ul>
      </section>
    );

  if (service === 'graph') {
    const g = graph.data;
    return (
      <section className="table-card">
        <div className="main-head">
          <h1 className="page-title">知识图谱</h1>
          {g && (
            <span className="num">
              {g.nodes.length} 节点 · {g.edges.length} 关系
            </span>
          )}
        </div>
        {g && g.nodes.length > 0 ? (
          <div className="kgraph">
            {(['规则', '黑名单', '热梗', '原文档'] as const).map((k) => {
              const ns = g.nodes.filter((n) => n.kind === k);
              if (!ns.length) return null;
              return (
                <div key={k} className="kgraph-group">
                  <b>{k}</b>
                  <div className="kgraph-nodes">
                    {ns.map((n) => (
                      <span key={n.id} className="kgraph-node">
                        {n.label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
            {g.edges.length > 0 && (
              <p className="kgraph-edges">
                关联：
                {g.edges.slice(0, 10).map((e, i) => {
                  const from = g.nodes.find((n) => n.id === e.from)?.label ?? e.from;
                  const to = g.nodes.find((n) => n.id === e.to)?.label ?? e.to;
                  return (
                    <span key={i} className="kgraph-edge">
                      {from} → {to}
                    </span>
                  );
                })}
              </p>
            )}
          </div>
        ) : (
          <p className="k-none">
            {graph.isPending ? '正在加载…' : '还没有知识条目，先加规则或黑名单。'}
          </p>
        )}
      </section>
    );
  }

  if (service === 'api')
    return (
      <section className="table-card">
        <div className="main-head">
          <h1 className="page-title">接口服务</h1>
          {canEdit && (
            <button
              type="button"
              className="btn-dark"
              onClick={() => setKeyStep('name')}
            >
              <I n="plus" size="sm" />
              <span>新建 API 密钥</span>
            </button>
          )}
        </div>
        <ul className="kdoc-list">
          {(keys.data ?? []).map((k) => (
            <li key={k.id}>
              <I n="tag" size="sm" />
              <span className="kdoc-name">{k.name}</span>
              <code className="num">{k.prefix}…</code>
              {canEdit && (
                <button
                  type="button"
                  className="sl-addtag"
                  onClick={async () => {
                    await del(`/clients/${client.id}/knowledge/api-keys/${k.id}`);
                    await cache.invalidateQueries({ queryKey: [client.id, 'api-keys'] });
                    notify('已删除密钥');
                  }}
                >
                  删除
                </button>
              )}
            </li>
          ))}
          {!keys.isPending && !(keys.data ?? []).length && (
            <p className="k-none">还没有 API 密钥。密钥全文只在创建时显示一次，库内只存摘要。</p>
          )}
        </ul>
        {keyStep === 'name' && (
          <ApiKeyNameDialog
            onClose={() => setKeyStep(null)}
            onCreate={async (name) => {
              const r = await post<{ key: string; note: string }>(
                `/clients/${client.id}/knowledge/api-keys`,
                { name },
              );
              await cache.invalidateQueries({ queryKey: [client.id, 'api-keys'] });
              setKeyStep(r);
            }}
          />
        )}
        {keyStep && keyStep !== 'name' && (
          <Dialog
            title="新的 API 密钥"
            onClose={() => setKeyStep(null)}
            width={480}
            footer={
              <>
                <span style={{ flex: 1 }} />
                <Btn
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(keyStep.key)
                      .then(() => notify('已复制密钥'))
                      .catch(() => notify('复制失败，请手动选中复制'))
                  }
                >
                  复制
                </Btn>
                <Btn variant="primary" onClick={() => setKeyStep(null)}>
                  我已保存
                </Btn>
              </>
            }
          >
            <p className="gy-muted">{keyStep.note}</p>
            <code className="gy-keyshow" onFocus={(e) => window.getSelection()?.selectAllChildren(e.currentTarget)} tabIndex={0}>
              {keyStep.key}
            </code>
          </Dialog>
        )}
      </section>
    );

  // logs
  return (
    <section className="table-card">
      <div className="main-head">
        <h1 className="page-title">问答记录</h1>
      </div>
      <ul className="kdoc-list">
        {(logs.data ?? []).map((l, i) => (
          <li key={i} className="kqa-item">
            <b>{l.question}</b>
            <span className="kqa-answer">{l.answer}</span>
            <small className="num">
              命中 {l.hits} 条 · {String(l.at).slice(0, 16).replace('T', ' ')}
            </small>
          </li>
        ))}
        {!logs.isPending && !(logs.data ?? []).length && (
          <p className="k-none">还没有问答记录。点右上「AI 问答」问一句就会记下来。</p>
        )}
      </ul>
    </section>
  );
}

/** 新建 API 密钥：先起个名字（代替浏览器的 prompt 框） */
function ApiKeyNameDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setErr('');
    try {
      await onCreate(name.trim());
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="新建 API 密钥"
      onClose={onClose}
      width={420}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn onClick={onClose}>取消</Btn>
          <Btn variant="primary" busy={busy} disabled={!name.trim()} onClick={() => void submit()}>
            生成密钥
          </Btn>
        </>
      }
    >
      <label className="gy-field">
        <span>密钥名称</span>
        <input
          className="gy-input"
          autoFocus
          maxLength={60}
          placeholder="例如：投放系统对接"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
        />
      </label>
      {err && <p className="gy-err">{err}</p>}
    </Dialog>
  );
}
