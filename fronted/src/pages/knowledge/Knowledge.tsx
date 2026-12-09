import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  HelpCircle,
  MessageCircle,
  RotateCw,
  ScrollText,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { CATEGORIES, DOCS, LOGS, QUICK, WIKI } from './data';
import { Empty, Select } from '../assetlib/parts';
import '../assetlib/assetlib.css';
import '../shared/panels.css';
import './knowledge.css';
import GuardWords from './GuardWords';

type View = 'wiki' | 'documents' | 'graph' | 'api' | 'logs';
const SERVICES: [View, string, typeof FileText][] = [
  ['documents', '原文档', FileText],
  ['graph', '知识图谱', Share2],
  ['api', '接口服务', Code2],
  ['logs', '问答记录', ScrollText],
];

/** 知识库：左侧 知识分类 + 服务入口两块面板，右侧按视图切换；AI 问答是弹窗。 */
export default function Knowledge() {
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) || 'wiki';
  const cat = params.get('cat') ?? 'all';
  const [open, setOpen] = useState<string[]>(['brand']);
  const [chat, setChat] = useState(false);
  const go = (v: View, c?: string) => {
    const next = new URLSearchParams();
    if (v !== 'wiki') next.set('view', v);
    if (c && c !== 'all') next.set('cat', c);
    setParams(next, { replace: true });
  };
  return (
    <div className="kb gy-new">
      <div className="kb-head">
        <span className="kb-eyebrow">资料沉淀</span>
        <h1>
          知识库
          <Tip text="沉淀品牌、商品与平台规则，在脚本创作与出片时自动引用。" />
        </h1>
      </div>
      <span className="kb-space">团队独立空间</span>
      <aside className="kb-side">
        <section className="kb-panel kb-cats" aria-label="知识分类">
          <h3>知识分类</h3>
          <button
            type="button"
            className={`kb-cat top${view === 'wiki' && cat === 'all' ? ' on' : ''}`}
            onClick={() => go('wiki')}
          >
            <span>全部知识</span>
            <small>{WIKI.length}</small>
          </button>
          {CATEGORIES.map((c) => {
            const isOpen = open.includes(c.id);
            return (
              <div key={c.id}>
                <div className="kb-cat-row">
                  <button
                    type="button"
                    className="kb-tree"
                    aria-label={isOpen ? `收起${c.name}` : `展开${c.name}`}
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpen((o) => (isOpen ? o.filter((x) => x !== c.id) : [...o, c.id]))
                    }
                  >
                    {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  <button
                    type="button"
                    className={`kb-cat${view === 'wiki' && cat === c.id ? ' on' : ''}`}
                    onClick={() => go('wiki', c.id)}
                  >
                    <span>{c.name}</span>
                    <small>{c.count}</small>
                  </button>
                </div>
                {isOpen &&
                  c.children.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      className={`kb-cat sub${cat === ch ? ' on' : ''}`}
                      onClick={() => go('wiki', ch)}
                    >
                      <span>{ch}</span>
                    </button>
                  ))}
              </div>
            );
          })}
        </section>
        <nav className="kb-panel kb-services" aria-label="知识服务">
          {SERVICES.map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              className={view === k ? 'on' : ''}
              aria-current={view === k ? 'page' : undefined}
              onClick={() => go(k)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
              {k === 'documents' && <small>1 待审核</small>}
            </button>
          ))}
        </nav>
      </aside>
      <section className="kb-main">
        {view === 'wiki' && <WikiView cat={cat} onAsk={() => setChat(true)} />}
        {view === 'documents' && <DocsView />}
        {view === 'graph' && <GraphView />}
        {view === 'api' && <ApiView />}
        {view === 'logs' && <LogsView />}
      </section>
      {chat && <Chat onClose={() => setChat(false)} />}
    </div>
  );
}

function Tip({ text }: { text: string }) {
  return (
    <span className="kb-tip" tabIndex={0} aria-label={text} title={text}>
      <HelpCircle size={13} aria-hidden="true" />
    </span>
  );
}

function AddDoc() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="kb-add" ref={ref}>
      <button
        type="button"
        className="al-btn dark"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
      >
        添加文档
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="kb-menu" role="menu">
          {['上传文件', '上传文件夹', '导入网页'].map((x) => (
            <button key={x} type="button" role="menuitem" onClick={() => setOpen(false)}>
              {x}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CardListSwitch({ list, onChange }: { list: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className="kb-vswitch"
      role="switch"
      aria-checked={list}
      aria-label="列表显示"
      onClick={() => onChange(!list)}
    >
      <span className={list ? '' : 'cur'}>卡片</span>
      <span className={`kb-track${list ? ' on' : ''}`}>
        <i />
      </span>
      <span className={list ? 'cur' : ''}>列表</span>
    </button>
  );
}

/** 卡片底色跟着大类走：平台规则淡紫、品牌和商品淡桃、热点淡薄荷（设计稿 gy-knowledge） */
function toneOf(cat: string) {
  const top = CATEGORIES.find((c) => c.id === cat || c.children.includes(cat))?.id;
  return top === 'platform' ? 'lilac' : top === 'hot' ? 'mint' : 'peach';
}

function WikiView({ cat, onAsk }: { cat: string; onAsk: () => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(false);
  const catName = CATEGORIES.find((c) => c.id === cat);
  const items = WIKI.filter(
    (w) =>
      (cat === 'all' || w.cat === cat || catName?.children.includes(w.cat)) &&
      (!q || (w.title + w.body).includes(q)),
  );
  return (
    <>
      <div className="kb-title-row">
        <h2>
          团队知识库
          <Tip text="已审核通过的知识条目，供脚本创作、出片与 AI 问答引用。" />
        </h2>
        <button type="button" className="al-refresh" aria-label="刷新">
          <RotateCw size={15} aria-hidden="true" />
        </button>
      </div>
      <form className="kb-hub" onSubmit={(e) => e.preventDefault()}>
        <label className="kb-search">
          <Search size={16} aria-hidden="true" />
          <input
            placeholder="搜索品牌、商品、卖点说法或平台规则"
            aria-label="搜索知识"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button type="submit" className="al-btn dark kb-big">
          搜索知识
        </button>
        <button type="button" className="al-btn kb-big" onClick={onAsk}>
          <MessageCircle size={14} aria-hidden="true" />
          AI 知识问答
        </button>
      </form>
      {cat === 'all' && <GuardWords />}
      <div className="kb-title-row">
        <h3>{catName?.name ?? (cat === 'all' ? '全部知识' : cat)}</h3>
        <AddDoc />
      </div>
      <div className="kb-title-row sub">
        <span className="kb-count">轻羽·服饰内容组 · {items.length} 条知识</span>
        <CardListSwitch list={list} onChange={setList} />
      </div>
      {items.length === 0 ? (
        <div className="kb-emptybox">
          <Empty title="该分类暂无知识" hint="上传文档后将自动生成知识条目。" />
        </div>
      ) : (
        <div className={list ? 'kb-list' : 'kb-cards'}>
          {items.map((w) => (
            <article key={w.id} className="kb-card" data-tone={toneOf(w.cat)}>
              <div className="kb-card-top">
                <span className="al-tag">{w.cat}</span>
                <small>{w.updated}</small>
              </div>
              <h4>{w.title}</h4>
              <p>{w.body}</p>
              <div className="kb-card-foot">
                <span>来源：{w.source}</span>
                <button type="button" className="al-link">
                  编辑
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function DocsView() {
  const [list, setList] = useState(false);
  const [manage, setManage] = useState(false);
  return (
    <>
      <div className="kb-title-row">
        <h2>
          原文档
          <Tip text="原始文档经解析生成知识条目，审核通过后进入知识库。" />
        </h2>
        <button type="button" className="al-refresh" aria-label="刷新">
          <RotateCw size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="kb-title-row">
        <h3>全部文件</h3>
        <div className="kb-inline">
          <Select
            label="文件类型"
            hideLabel
            pill
            value="全部类型"
            options={['全部类型', 'PDF', 'DOCX', 'XLSX', '网页']}
          />
          <AddDoc />
        </div>
      </div>
      <div className="kb-title-row sub">
        <span className="kb-count">轻羽·服饰内容组 · {DOCS.length} 份文档</span>
        <div className="kb-inline">
          <button
            type="button"
            className={`al-link${manage ? ' strong' : ''}`}
            aria-pressed={manage}
            onClick={() => setManage(!manage)}
          >
            {manage ? '完成' : '批量管理'}
          </button>
          <CardListSwitch list={list} onChange={setList} />
        </div>
      </div>
      <div className={list ? 'kb-list' : 'kb-cards four'}>
        {DOCS.map((d) => (
          <article key={d.id} className="kb-card doc">
            <div className="kb-card-top">
              {manage && <input type="checkbox" aria-label={`选择 ${d.name}`} />}
              <span className="kb-type">{d.type}</span>
              <span className="kb-badges">
                <span className={`kb-badge ${d.parsed ? 'ok' : 'run'}`}>
                  {d.parsed ? '已解析' : '解析中'}
                </span>
                {d.review && <span className="kb-badge wait">知识待审核</span>}
              </span>
            </div>
            <h4>{d.name}</h4>
            <p className="clamp">{d.summary}</p>
            <small className="kb-date">{d.date}</small>
            <div className="kb-card-foot">
              <span>引用 {d.calls} 次</span>
              <button type="button" className="al-link">
                查看原文
              </button>
            </div>
          </article>
        ))}
      </div>
      <section className="kb-panel kb-proc">
        <h3>
          处理进度
          <Tip text="上传后依次进行：解析 → 生成知识 → 人工审核。" />
        </h3>
        <div className="kb-proc-row">
          <ChevronRight size={14} aria-hidden="true" />
          <b>批量上传 · 共 4 份文件</b>
          <span className="al-status wait">
            <i aria-hidden="true" />1 份待审核
          </span>
          <button type="button" className="al-link">
            查看审核结果
          </button>
        </div>
        <small className="kb-muted">2 分钟前</small>
      </section>
    </>
  );
}

const NODES = [
  { id: '轻羽', x: 50, y: 50, r: 34, main: true },
  { id: '品牌语气', x: 22, y: 22, r: 22 },
  { id: '主色', x: 78, y: 20, r: 20 },
  { id: '羽绒服', x: 80, y: 66, r: 26 },
  { id: '充绒量 180g', x: 92, y: 88, r: 18 },
  { id: '千川红线', x: 20, y: 76, r: 24 },
  { id: '绝对化用语', x: 8, y: 94, r: 18 },
  { id: 'AI 标识', x: 38, y: 92, r: 18 },
];
const EDGES = [
  ['轻羽', '品牌语气'],
  ['轻羽', '主色'],
  ['轻羽', '羽绒服'],
  ['羽绒服', '充绒量 180g'],
  ['轻羽', '千川红线'],
  ['千川红线', '绝对化用语'],
  ['千川红线', 'AI 标识'],
];

function GraphView() {
  const [sel, setSel] = useState('轻羽');
  const at = (id: string) => NODES.find((n) => n.id === id)!;
  return (
    <section className="kb-panel kb-graph" aria-label="知识图谱">
      <div className="kb-title-row">
        <h2>知识图谱</h2>
        <span className="kb-count">点一个节点看它连着哪些知识</span>
      </div>
      <div className="kb-graph-body">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {EDGES.map(([a, b]) => (
            <line
              key={a + b}
              x1={at(a).x}
              y1={at(a).y}
              x2={at(b).x}
              y2={at(b).y}
              className={a === sel || b === sel ? 'on' : ''}
            />
          ))}
        </svg>
        {NODES.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`kb-node${n.main ? ' main' : ''}${n.id === sel ? ' on' : ''}`}
            style={{ left: `${n.x}%`, top: `${n.y}%`, width: n.r * 2.4, height: n.r * 2.4 }}
            aria-pressed={n.id === sel}
            onClick={() => setSel(n.id)}
          >
            {n.id}
          </button>
        ))}
      </div>
    </section>
  );
}

function ApiView() {
  return (
    <>
      <div className="kb-title-row">
        <div>
          <h2>接口服务</h2>
          <p className="kb-desc">查看应用和 Agent 的调用情况，一次接口请求算一次调用。</p>
        </div>
        <div className="kb-inline">
          <button type="button" className="al-btn">
            接入说明
          </button>
          <button type="button" className="al-btn dark">
            新增应用
          </button>
        </div>
      </div>
      <section className="kb-panel">
        <h3>调用概览</h3>
        <div className="kb-stats">
          <div>
            <span>接口调用次数</span>
            <strong>0 次</strong>
            <small>按已查询的应用和时间统计</small>
          </div>
          <div>
            <span>已创建应用</span>
            <strong>0 个</strong>
            <small>当前团队创建的全部应用</small>
          </div>
        </div>
      </section>
      <section className="kb-panel">
        <h3>调用记录</h3>
        <p className="kb-desc">每次应用请求的时间和状态</p>
        <DateFilter
          extra={<Select label="应用" hideLabel value="全部应用" options={['全部应用']} />}
        />
        <div className="al-tablewrap flat">
          <table className="al-table">
            <thead>
              <tr>
                <th>调用时间</th>
                <th>应用名称</th>
                <th>调用状态</th>
              </tr>
            </thead>
          </table>
          <Empty title="还没有调用记录" />
        </div>
      </section>
      <section className="kb-panel">
        <h3>应用管理</h3>
        <p className="kb-desc">已创建的应用和密钥状态</p>
        <div className="al-tablewrap flat">
          <table className="al-table">
            <thead>
              <tr>
                <th>应用名称</th>
                <th>密钥状态</th>
                <th>操作</th>
              </tr>
            </thead>
          </table>
          <Empty title="还没有应用" hint="新增应用后即可调用。" />
        </div>
      </section>
    </>
  );
}

function DateFilter({ extra }: { extra?: React.ReactNode }) {
  return (
    <div className="kb-datefilter">
      {extra}
      <div className="lc-dates kb-dates">
        <input type="date" aria-label="开始时间" />
        <span>—</span>
        <input type="date" aria-label="结束时间" />
      </div>
      <button type="button" className="al-btn dark">
        查询
      </button>
      <button type="button" className="al-btn">
        重置
      </button>
    </div>
  );
}

function LogsView() {
  return (
    <>
      <div className="kb-title-row">
        <div>
          <h2>问答记录</h2>
          <p className="kb-desc">每次提问记一条，看团队成员问了什么、AI 怎么答、引用了哪份资料。</p>
        </div>
      </div>
      <section className="kb-panel">
        <div className="kb-title-row">
          <h3>成员问答</h3>
          <span className="kb-count">{LOGS.length} 条问答</span>
        </div>
        <DateFilter />
        <div className="al-tablewrap flat">
          <table className="al-table kb-logtable">
            <thead>
              <tr>
                <th>提问时间</th>
                <th>成员</th>
                <th>问题与回答</th>
                <th>知识来源</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {LOGS.map((l) => (
                <tr key={l.time}>
                  <td className="nw">{l.time}</td>
                  <td className="nw">{l.user}</td>
                  <td>
                    <b className="ink">{l.q}</b>
                    <p className="kb-answer">{l.a}</p>
                    <button type="button" className="al-link">
                      查看详情 →
                    </button>
                  </td>
                  <td>{l.source}</td>
                  <td>
                    <span className="al-status ok">
                      <i aria-hidden="true" />
                      已回答
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Chat({ onClose }: { onClose: () => void }) {
  const [msgs, setMsgs] = useState<{ me: boolean; text: string }[]>([]);
  const [text, setText] = useState('');
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const send = (t: string) => {
    if (!t.trim()) return;
    setMsgs((m) => [
      ...m,
      { me: true, text: t },
      { me: false, text: '（示例）根据知识库里的资料，回答会显示在这里，并列出引用的文档。' },
    ]);
    setText('');
  };
  return (
    <div className="al-overlay" onClick={onClose}>
      <div
        className="kb-chat"
        role="dialog"
        aria-modal="true"
        aria-label="AI 知识问答"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <h2>
              AI 知识问答 <Tip text="仅基于团队知识库作答，无依据时会明确说明。" />
            </h2>
            <div className="kb-chat-sub">
              轻羽·服饰内容组 <span className="al-tag">知识问答</span>
            </div>
          </div>
          <div className="kb-inline">
            <button type="button" className="al-link" onClick={() => setMsgs([])}>
              新对话
            </button>
            <button type="button" className="al-close static" aria-label="关闭" onClick={onClose}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="kb-chat-body">
          {msgs.length === 0 ? (
            <>
              <h3>想了解哪一类知识？</h3>
              <div className="kb-chips">
                {QUICK.map((q) => (
                  <button key={q} type="button" className="al-chip" onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </>
          ) : (
            msgs.map((m, i) => (
              <div key={i} className={`kb-msg${m.me ? ' me' : ''}`}>
                {m.text}
              </div>
            ))
          )}
        </div>
        <form
          className="kb-chat-foot"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <div className="kb-chips sm">
            {['拍摄风格', '面料参数', '素材复盘'].map((q) => (
              <button key={q} type="button" className="kb-mini" onClick={() => setText(q)}>
                {q}
              </button>
            ))}
          </div>
          <textarea
            placeholder="向团队知识库提问，支持连续追问"
            aria-label="提问"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
          />
          <button type="submit" className="al-btn dark">
            发送
          </button>
        </form>
      </div>
    </div>
  );
}
