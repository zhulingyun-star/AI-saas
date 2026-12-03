import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  Image as ImageIcon,
  Layers,
  Minus,
  MousePointer2,
  Plus,
  Type,
  Upload,
  Video,
  Wand2,
  ArrowUp,
  ChevronsLeft,
  MessageSquare,
  X,
} from 'lucide-react';
import './canvas.css';

type Kind = 'text' | 'image' | 'video';
interface Node {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  text: string;
  /** 由对话出图 / 出片生成的节点：生成中或已完成 */
  gen?: 'wait' | 'done';
}
interface Msg {
  me: boolean;
  text: string;
  gen?: { meta: string; state: 'wait' | 'done'; kind: Kind };
}
const MODES = { chat: '助手对话', image: '出图', video: '出视频' } as const;
type Mode = keyof typeof MODES;
const PRICE: Record<Mode, string> = { chat: '', image: '预估 ¥0.20', video: '预估 ¥4.50' };
const LABEL: Record<Kind, string> = { text: '文本节点', image: '图片节点', video: '视频节点' };
const TOOLS: [string, string, typeof Type][] = [
  ['select', '选择', MousePointer2],
  ['text', '文本', Type],
  ['image', '图片', ImageIcon],
  ['style', '风格', Wand2],
  ['video', '视频', Video],
  ['upload', '上传', Upload],
];

/** 无限画布（参考 Wellflow 自由创作）：自带顶栏、点阵背景、右侧竖工具条、右下缩略图和缩放。 */
const WELCOME =
  '你好，我是光影云的创作助手。\n我可以帮你：\n· 写台词：开头钩子、口播稿、字幕花字\n· 出画面：商品图、场景图、分镜关键帧\n· 出视频：商品图生视频、参考片二创\n直接说想做什么，比如「给轻羽羽绒服写一条 15 秒的开头」。';

export default function Canvas() {
  const { state } = useLocation() as { state?: { q?: string } };
  const [chat, setChat] = useState(!!state?.q);
  const [mode, setMode] = useState<Mode>('chat');
  const [preview, setPreview] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>(() =>
    state?.q
      ? [
          { me: true, text: state.q },
          { me: false, text: WELCOME },
        ]
      : [{ me: false, text: WELCOME }],
  );
  const [draft, setDraft] = useState('');
  const [nodes, setNodes] = useState<Node[]>([]);
  const [tool, setTool] = useState('select');
  const [zoom, setZoom] = useState(100);
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const add = (kind: Kind, x = 0, y = 0) => {
    const id = Date.now();
    setNodes((n) => [
      ...n,
      {
        id,
        kind,
        x: x || 360 + n.length * 40,
        y: y || 200 + n.length * 30,
        text: kind === 'text' ? '双击写点什么' : '',
      },
    ]);
    setSel(id);
    setTool('select');
  };
  const onDown = (e: RPointerEvent, n: Node) => {
    setSel(n.id);
    drag.current = { id: n.id, dx: e.clientX - n.x, dy: e.clientY - n.y };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setNodes((ns) =>
      ns.map((n) => (n.id === d.id ? { ...n, x: e.clientX - d.dx, y: e.clientY - d.dy } : n)),
    );
  };
  return (
    <div className="cv gy-new">
      <header className="cv-top">
        <Link to="/home" className="gy-wordmark" aria-label="回到首页">
          <span className="gy-mark" aria-hidden="true" />
        </Link>
        <button type="button" className="cv-title">
          自由创作
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <div className="cv-top-r">
          <button type="button" className="cv-pill" disabled={sel == null}>
            选中的放进素材
          </button>
          <Link to="/home" className="cv-back">
            <ChevronLeft size={14} aria-hidden="true" />
            返回
          </Link>
          <button
            type="button"
            className="cv-pill on"
            aria-pressed={chat}
            onClick={() => setChat(!chat)}
          >
            {chat ? (
              <MessageSquare size={13} aria-hidden="true" />
            ) : (
              <Layers size={13} aria-hidden="true" />
            )}
            {chat ? '对话 · 画布' : '画布'}
          </button>
        </div>
      </header>
      <div
        ref={board}
        className="cv-board"
        style={{ backgroundSize: `${(16 * zoom) / 100}px ${(16 * zoom) / 100}px` }}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onClick={(e) => {
          if (e.target !== board.current) return;
          setSel(null);
          if (tool === 'text' || tool === 'image' || tool === 'video')
            add(tool, e.clientX - 90, e.clientY - 40);
        }}
      >
        <div className="cv-layer" style={{ transform: `scale(${zoom / 100})` }}>
          {nodes.map((n) => (
            <div
              key={n.id}
              className={`cv-node ${n.kind}${sel === n.id ? ' on' : ''}`}
              style={{ left: n.x, top: n.y }}
              onPointerDown={(e) => onDown(e, n)}
            >
              <div className="cv-node-h">
                {n.kind === 'text' ? (
                  <Type size={12} />
                ) : n.kind === 'image' ? (
                  <ImageIcon size={12} />
                ) : (
                  <Video size={12} />
                )}
                {LABEL[n.kind]}
              </div>
              {n.gen ? (
                <div className={`cv-genbox${n.kind === 'video' ? ' v' : ''}`}>
                  {n.gen === 'wait' ? (
                    <span className="cv-spin">正在生成…</span>
                  ) : (
                    <img
                      src={n.kind === 'video' ? '/demo/fashion.jpg' : '/demo/shirt.jpg'}
                      alt=""
                    />
                  )}
                  <small className="cv-genp">{n.text}</small>
                </div>
              ) : n.kind === 'text' ? (
                <p
                  contentEditable
                  suppressContentEditableWarning
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {n.text}
                </p>
              ) : (
                <div className="cv-drop">
                  <Upload size={16} aria-hidden="true" />
                  拖入或上传{n.kind === 'image' ? '图片' : '视频'}
                </div>
              )}
            </div>
          ))}
        </div>
        {nodes.length === 0 && (
          <div className="cv-empty">
            <span className="cv-empty-ic">
              <Layers size={18} aria-hidden="true" />
            </span>
            <h1>从空白开始创作</h1>
            <p>右键打开菜单，也可以把素材拖进来或直接粘贴</p>
            <div className="cv-empty-a">
              <button type="button" onClick={() => add('text')}>
                <Type size={14} aria-hidden="true" />
                文本节点
              </button>
              <button type="button" onClick={() => add('image')}>
                <ImageIcon size={14} aria-hidden="true" />
                图片节点
              </button>
              <button type="button" onClick={() => add('video')}>
                <Video size={14} aria-hidden="true" />
                视频节点
              </button>
              <button type="button">
                <Upload size={14} aria-hidden="true" />
                上传素材
              </button>
            </div>
          </div>
        )}
      </div>
      {chat && (
        <section className="cv-chat" aria-label="创作助手对话">
          <header>
            <b>创作助手</b>
            <button type="button" aria-label="收起对话" onClick={() => setChat(false)}>
              <ChevronsLeft size={15} aria-hidden="true" />
            </button>
          </header>
          <div className="cv-msgs">
            {msgs.map((m, i) =>
              m.gen ? (
                <div key={i} className="cv-gen">
                  <small>{m.gen.meta}</small>
                  <div className={`cv-gen-box${m.gen.kind === 'video' ? ' v' : ''}`}>
                    {m.gen.state === 'wait' ? (
                      <span className="cv-spin">
                        {m.gen.kind === 'video' ? '排队 → 生成中…' : '等待出图…'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="cv-gen-open"
                        aria-label="看大图"
                        onClick={() =>
                          setPreview(
                            m.gen?.kind === 'video' ? '/demo/fashion.jpg' : '/demo/shirt.jpg',
                          )
                        }
                      >
                        <img
                          src={m.gen.kind === 'video' ? '/demo/fashion.jpg' : '/demo/shirt.jpg'}
                          alt="生成结果（示例）"
                        />
                      </button>
                    )}
                  </div>
                  {m.gen.state === 'done' && (
                    <>
                      <div className="cv-gen-acts">
                        <button type="button">改了再出</button>
                        <button type="button">下载</button>
                        <button type="button">再出一次</button>
                        <button type="button" className="hi">
                          放进资产库
                        </button>
                        <button type="button">套版式</button>
                      </div>
                      <small>已完成 · 示例结果</small>
                    </>
                  )}
                </div>
              ) : (
                <p key={i} className={m.me ? 'me' : ''}>
                  {m.text}
                </p>
              ),
            )}
          </div>
          <form
            className="cv-chat-box"
            onSubmit={(e) => {
              e.preventDefault();
              const q = draft.trim();
              if (!q) return;
              if (mode === 'chat') {
                setMsgs((m) => [
                  ...m,
                  { me: true, text: q },
                  { me: false, text: '（示例）收到，我会把结果放到右边画布上。' },
                ]);
              } else {
                const kind: Kind = mode === 'image' ? 'image' : 'video';
                const meta =
                  mode === 'image'
                    ? 'Nano Banana 2.1 · 1:1 · 2K · 1 张'
                    : 'seedance-2.5-m6 · 9:16 · 720p · 15 秒';
                const id = Date.now();
                setMsgs((m) => [
                  ...m,
                  { me: true, text: q },
                  { me: false, text: '', gen: { meta, state: 'wait', kind } },
                ]);
                setNodes((n) => [
                  ...n,
                  {
                    id,
                    kind,
                    x: 560 + n.length * 30,
                    y: 140 + n.length * 30,
                    text: q,
                    gen: 'wait',
                  },
                ]);
                setSel(id);
                window.setTimeout(() => {
                  setMsgs((m) =>
                    m.map((x) =>
                      x.gen?.state === 'wait' ? { ...x, gen: { ...x.gen, state: 'done' } } : x,
                    ),
                  );
                  setNodes((n) => n.map((x) => (x.id === id ? { ...x, gen: 'done' } : x)));
                }, 4000);
              }
              setDraft('');
            }}
          >
            <textarea
              placeholder={
                mode === 'chat'
                  ? '和创作助手说说想法，开始创作…'
                  : mode === 'image'
                    ? '描述想出的图片…'
                    : '描述想出的视频…'
              }
              aria-label="对话输入"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={4}
            />
            <div className="cv-chat-row">
              <select
                aria-label="这次要做什么"
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                {(Object.keys(MODES) as Mode[]).map((k) => (
                  <option key={k} value={k}>
                    {MODES[k]}
                  </option>
                ))}
              </select>
              <select aria-label="模型" key={mode}>
                <option>
                  {mode === 'chat'
                    ? 'gemini-4-hydrogen'
                    : mode === 'image'
                      ? 'Nano Banana 2.1'
                      : 'seedance-2.5-m6'}
                </option>
              </select>
              {PRICE[mode] && <span className="cv-price">{PRICE[mode]}</span>}
              <button type="submit" className="cv-send" aria-label="发送" disabled={!draft.trim()}>
                <ArrowUp size={16} aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>
      )}
      {preview && (
        <div
          className="al-overlay"
          onClick={() => setPreview(null)}
          onKeyDown={(e) => e.key === 'Escape' && setPreview(null)}
        >
          <div
            className="cv-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="生成结果大图"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="cv-lb-close"
              aria-label="关闭大图"
              autoFocus
              onClick={() => setPreview(null)}
            >
              <X size={15} aria-hidden="true" />
            </button>
            <img src={preview} alt="生成结果（示例）" />
          </div>
        </div>
      )}
      <nav className="cv-tools" aria-label="画布工具">
        {TOOLS.map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            className={tool === k ? 'on' : ''}
            aria-pressed={tool === k}
            onClick={() => setTool(k)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="cv-mini" aria-hidden="true">
        {nodes.map((n) => (
          <i key={n.id} style={{ left: `${(n.x / 1440) * 100}%`, top: `${(n.y / 900) * 100}%` }} />
        ))}
      </div>
      <div className="cv-zoom">
        <button
          type="button"
          aria-label="缩小"
          onClick={() => setZoom((z) => Math.max(25, z - 25))}
        >
          <Minus size={13} />
        </button>
        <span>{zoom}%</span>
        <button
          type="button"
          aria-label="放大"
          onClick={() => setZoom((z) => Math.min(200, z + 25))}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
