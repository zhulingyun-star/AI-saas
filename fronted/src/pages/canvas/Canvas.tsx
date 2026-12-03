import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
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
} from 'lucide-react';
import './canvas.css';

type Kind = 'text' | 'image' | 'video';
interface Node {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  text: string;
}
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
export default function Canvas() {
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
          <span className="cv-pill on">
            <Layers size={13} aria-hidden="true" />
            画布
          </span>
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
              {n.kind === 'text' ? (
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
