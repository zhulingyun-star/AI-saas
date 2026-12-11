import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { I, type IconName } from '../../dz/Icon';
import ChatNodeRail from '../../components/ChatNodeRail';
import { post } from '../../api';
import { useWorkspace } from '../../components/UI';
import { useLibrary } from '../products/data';
import { useProjectLibrary } from '../projects/data';
import { useReferenceLibrary } from '../references/data';

/**
 * 光影电商数据助手（设计稿首页 .composer）。
 * 不调用模型：在本客户真实的商品、项目、参考视频里找，或者按选的技能直接去对应页面。
 * 抖音 CLI 还没有接入，状态点显示灰色。
 */
const SKILLS: { key: string; icon: IconName; label: string; to: string; hint: string }[] = [
  {
    key: 'hot',
    icon: 'flame',
    label: '抖音热点',
    to: '/references',
    hint: '团队维护的热梗 TOP 10',
  },
  {
    key: 'guard',
    icon: 'target',
    label: '竞品卖点',
    to: '/knowledge',
    hint: '知识库和防串牌黑名单',
  },
  { key: 'break', icon: 'cut', label: '爆款拆解', to: '/references', hint: '参考视频的分镜拆解' },
  {
    key: 'roi',
    icon: 'chart',
    label: '投流诊断',
    to: '/library/data/materials',
    hint: '千川数据看板',
  },
  { key: 'd12', icon: 'clap', label: '双12 企划', to: '/p/new', hint: '新建双12 大促项目' },
];

interface Hit {
  kind: string;
  name: string;
  to: string;
}
interface Msg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  hits: Hit[];
  /** 本地检索真实耗时（毫秒） */
  elapsedMs?: number;
  /** 结构化数据表（接 assistant/chat 接口后由后端返回） */
  table?: { columns: string[]; rows: string[][] };
  /** 快捷动作胶囊 */
  actions?: { label: string; to: string }[];
}

/** 底部工具栏的下拉：点外面或按 Esc 收起 */
function Pop({
  label,
  icon,
  text,
  open,
  onOpen,
  children,
}: {
  label: string;
  icon: IconName;
  text: string;
  open: boolean;
  onOpen: (v: boolean) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open, onOpen]);
  return (
    <div className="ctl-wrap" ref={ref}>
      <button
        type="button"
        className="ctl-pill"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
      >
        <I n={icon} size="sm" />
        <span>{text}</span>
        <I n="chev-d" size="xs" />
      </button>
      {open && (
        <div className="ctl-pop" role="menu" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function Assistant({
  onThreadChange,
  modes,
}: {
  onThreadChange?: (count: number) => void;
  modes?: { to: string; icon: IconName; title: string; flow: string }[];
}) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [skill, setSkill] = useState<string | null>(null);
  const [open, setOpen] = useState<'' | 'agent' | 'spu' | 'skill' | 'at'>('');
  /** 多轮消息流：回复内容 = 本地三库真实检索结果（不伪造 AI） */
  const [messages, setMessages] = useState<Msg[]>([]);
  const threadRef = useRef<HTMLDivElement>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const seq = useRef(0);
  const { client } = useWorkspace();
  const { products } = useLibrary();
  const { projects } = useProjectLibrary();
  const { refs } = useReferenceLibrary();
  const area = useRef<HTMLTextAreaElement>(null);
  const opener = (k: typeof open) => (v: boolean) => setOpen(v ? k : '');

  const search = (asked: string): Hit[] => {
    const words = asked
      .replace(/@\S+/g, ' ')
      .split(/[\s,，。？?、]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 1);
    const mentioned = [...asked.matchAll(/@(\S+)/g)].map((m) => m[1].toLowerCase());
    if (!words.length && !mentioned.length) return [];
    const match = (name: string) => {
      const n = name.toLowerCase().replace(/\s+/g, '');
      return mentioned.some((m) => n === m) || words.some((w) => n.includes(w));
    };
    return [
      ...products
        .filter((p) => match(p.group.productName))
        .map((p) => ({ kind: '商品', name: p.group.productName, to: `/products/${p.anchorId}` })),
      ...projects
        .filter((p) => match(p.name))
        .map((p) => ({ kind: '项目', name: p.name, to: `/p/${p.id}` })),
      ...refs
        .filter((r) => match(r.name))
        .map((r) => ({ kind: '参考视频', name: r.name, to: `/references/${r.assetId}` })),
    ].slice(0, 8);
  };

  const current = SKILLS.find((x) => x.key === skill);
  const [sending, setSending] = useState(false);
  /** 真实数据助手：POST /assistant/chat 查当前客户空间真实数据；接口不通时回退本地检索 */
  const submit = async () => {
    const t = text.trim();
    if (current) {
      const q = t.replace(/@\S+/g, '').trim();
      navigate(
        current.key === 'break' && q ? `${current.to}?q=${encodeURIComponent(q)}` : current.to,
      );
      return;
    }
    if (!t || sending) return;
    setSending(true);
    seq.current += 2;
    const aid = `a${seq.current}`;
    setMessages((m) => [
      ...m,
      { id: `u${seq.current - 1}`, role: 'user', text: t, hits: [] },
      { id: aid, role: 'assistant', text: '正在查当前客户空间的真实数据…', hits: [] },
    ]);
    setText('');
    try {
      const r = await post<{
        summary: string;
        elapsedMs: number;
        hits: Hit[];
        table?: { columns: string[]; rows: string[][] };
        actions?: { label: string; to: string }[];
      }>(`/clients/${client.id}/assistant/chat`, { message: t });
      setMessages((m) =>
        m.map((x) =>
          x.id === aid
            ? {
                ...x,
                text: r.summary,
                hits: r.hits ?? [],
                table: r.table,
                actions: r.actions,
                elapsedMs: r.elapsedMs,
              }
            : x,
        ),
      );
    } catch (e) {
      const found = search(t);
      setMessages((m) =>
        m.map((x) =>
          x.id === aid
            ? {
                ...x,
                text: `数据接口暂时不通（${(e as Error).message}），先用本地检索：${found.length ? `找到 ${found.length} 条相关内容` : `没找到和「${t}」相关的内容`}`,
                hits: found,
                elapsedMs: 1,
              }
            : x,
        ),
      );
    } finally {
      setSending(false);
    }
  };
  // 新消息自动滚到底
  useEffect(() => {
    const t = threadRef.current;
    if (t) t.scrollTop = t.scrollHeight;
  }, [messages.length]);
  // 通知首页：有消息即进入对话态（隐藏大标题与方式大卡）
  useEffect(() => {
    onThreadChange?.(messages.length);
  }, [messages.length, onThreadChange]);
  const mention = (name: string) => {
    setText((cur) => {
      const base = cur.replace(/@$/, '').trimEnd();
      return `${base}${base ? ' ' : ''}@${name.replace(/\s+/g, '')} `;
    });
    setOpen('');
    area.current?.focus();
  };
  const productItems = products.length ? (
    products.slice(0, 12).map((p) => (
      <button
        key={p.key}
        type="button"
        role="menuitem"
        onClick={() => mention(p.group.productName)}
      >
        <I n="box" size="sm" />
        <span>{p.group.productName}</span>
      </button>
    ))
  ) : (
    <span className="ctl-empty">商品库还没有商品</span>
  );

  return (
    <>
      {messages.length > 0 && (
        <div className="chat-thread-wrap">
          <div className="chat-thread" ref={threadRef} aria-live="polite" aria-label="对话记录">
            {messages.map((m) => (
              <div
                key={m.id}
                ref={(el) => {
                  msgRefs.current[m.id] = el;
                }}
                className={`msg ${m.role === 'user' ? 'is-user' : 'is-ai'}`}
              >
                {m.role === 'user' ? (
                  <div className="msg-bubble">{m.text}</div>
                ) : (
                  <div className="msg-ai-body">
                    <div className="ai-status">
                      <I n="bot" size="xs" />
                      <span>
                        数据 Agent · 找到 {m.hits.length} 条 · 用时 {m.elapsedMs ?? 1}ms
                      </span>
                    </div>
                    <p>{m.text}</p>
                    {m.table && m.table.rows.length > 0 && (
                      <div className="ai-table" role="table">
                        <div className="ai-row is-head" role="row">
                          {m.table.columns.map((c) => (
                            <span key={c}>{c}</span>
                          ))}
                        </div>
                        {m.table.rows.map((r, i) => (
                          <div className="ai-row" role="row" key={i}>
                            {r.map((c, j) => (
                              <span key={j} className={j > 0 ? 'num' : ''}>
                                {c}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                    {m.hits.length > 0 && (
                      <ul className="ast-hits-list">
                        {m.hits.map((hit) => (
                          <li key={hit.kind + hit.to}>
                            <button type="button" onClick={() => navigate(hit.to)}>
                              <small>{hit.kind}</small>
                              <span>{hit.name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!!m.actions?.length && (
                      <div className="ai-actions">
                        {m.actions.map((a) => (
                          <Link key={a.label} className="ai-chip" to={a.to}>
                            {a.label} ›
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <ChatNodeRail
            items={messages.map((m) => ({
              id: m.id,
              role: m.role,
              senderLabel: m.role === 'user' ? '你' : '数据助手',
              preview: m.text,
            }))}
            scrollContainerRef={threadRef}
            getMessageElement={(id) => msgRefs.current[id] || null}
          />
        </div>
      )}
      {messages.length > 0 && modes && (
        <nav className="chat-modes" aria-label="创作方式">
          {modes.map((m) => (
            <Link key={m.title} className="cm-card" to={m.to} title={m.flow}>
              <I n={m.icon} size="sm" />
              <span>{m.title}</span>
            </Link>
          ))}
        </nav>
      )}
      <form
        className={`composer${messages.length ? ' is-compact' : ''}`}
        aria-label="光影电商数据助手"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="composer-top">
          <Link className="ref-slot" to="/references" title="去参考视频库上传或挑选参考素材">
            <I n="plus" />
            <span>参考素材</span>
          </Link>
          <textarea
            ref={area}
            className="composer-input"
            aria-label="想找什么"
            value={text}
            placeholder="查近 7 天抖音鞋服挂车爆款、拆解竞品卖点，或输入 @ 引用商品与千川投流数据"
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.endsWith('@')) setOpen('at');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>

        <div className="mention-row">
          <div className="ctl-wrap">
            <button
              type="button"
              className="mention-tag"
              aria-label="引用商品"
              aria-expanded={open === 'at'}
              onClick={() => setOpen(open === 'at' ? '' : 'at')}
            >
              <I n="at" size="xs" />
              <span>引用</span>
            </button>
            {open === 'at' && (
              <div className="ctl-pop" role="menu" aria-label="引用商品">
                {productItems}
              </div>
            )}
          </div>
          {current && (
            <span className="skill-on">
              <I n={current.icon} size="xs" />
              {current.label}
              <button type="button" aria-label="取消技能" onClick={() => setSkill(null)}>
                ×
              </button>
            </span>
          )}
        </div>

        <div className="composer-foot">
          <div className="foot-left">
            <Pop
              label="助手模式"
              icon="bot"
              text="数据 Agent"
              open={open === 'agent'}
              onOpen={opener('agent')}
            >
              <button
                type="button"
                role="menuitemradio"
                aria-checked="true"
                onClick={() => setOpen('')}
              >
                <I n="search" size="sm" />
                <span>
                  站内查找
                  <small>在商品、项目、参考视频里找，不调用模型</small>
                </span>
              </button>
            </Pop>
            <Pop
              label="SPU 商品"
              icon="box"
              text="SPU 商品"
              open={open === 'spu'}
              onOpen={opener('spu')}
            >
              {productItems}
            </Pop>
            <Pop
              label="技能"
              icon="skill"
              text={current ? current.label : '技能'}
              open={open === 'skill'}
              onOpen={opener('skill')}
            >
              {SKILLS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={skill === s.key}
                  onClick={() => {
                    setSkill(skill === s.key ? null : s.key);
                    setOpen('');
                  }}
                >
                  <I n={s.icon} size="sm" />
                  <span>
                    {s.label}
                    <small>{s.hint}</small>
                  </span>
                </button>
              ))}
            </Pop>
          </div>
          <div className="foot-right">
            <span className="cli-status is-off" title="抖音 CLI 还没有接入">
              <i className="cli-dot" />
              <span>抖音 CLI</span>
            </span>
            <button
              type="submit"
              className="send-btn"
              aria-label={current ? '打开' : '查找'}
              disabled={(!current && !text.trim()) || sending}
            >
              <I n="up" />
            </button>
          </div>
        </div>
      </form>

      {messages.length === 0 && (
        <div className="quick-pills" aria-label="技能">
          {SKILLS.map((s) => (
            <Link key={s.key} className="q-pill" to={s.to} title={s.hint}>
              <I n={s.icon} size="sm" />
              <span>{s.label}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
