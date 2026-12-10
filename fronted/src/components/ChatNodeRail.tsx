import { useEffect, useState } from 'react';

export interface ChatNodeItem {
  id: string;
  role: 'user' | 'assistant';
  /** 发送者标签，例如「你」/「数据助手」 */
  senderLabel: string;
  /** 节点悬停时显示的摘要文本 */
  preview: string;
}

interface ChatNodeRailProps {
  items: ChatNodeItem[];
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  getMessageElement: (id: string) => HTMLElement | null;
}

/**
 * 对话节点式滚动条（Turn Node Minimap）：右侧一列右对齐短横线 = 每条消息一个节点。
 * 视觉横线 2px 细，但每条的实际悬停/点击热区是 28×14px（线太细瞄准不到）。
 * 少于 2 条消息时自动隐藏；尊重 prefers-reduced-motion。
 */
export default function ChatNodeRail({
  items,
  scrollContainerRef,
  getMessageElement,
}: ChatNodeRailProps) {
  const [activeId, setActiveId] = useState<string>('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // 监听消息流滚动，实时计算当前视口对应的活跃节点
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || items.length === 0) return;

    let rafId = 0;
    const syncActive = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const { scrollTop, clientHeight, scrollHeight } = container;
        // 已经滚到底部时直接高亮最后一个节点
        if (scrollTop + clientHeight >= scrollHeight - 8) {
          setActiveId(items[items.length - 1].id);
          return;
        }
        const containerTop = container.getBoundingClientRect().top;
        const anchorY = containerTop + clientHeight * 0.35;
        let current = items[0].id;
        for (const item of items) {
          const el = getMessageElement(item.id);
          if (!el) continue;
          if (el.getBoundingClientRect().top <= anchorY) current = item.id;
          else break;
        }
        setActiveId(current);
      });
    };

    syncActive();
    container.addEventListener('scroll', syncActive, { passive: true });
    window.addEventListener('resize', syncActive);
    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('scroll', syncActive);
      window.removeEventListener('resize', syncActive);
    };
  }, [items, scrollContainerRef, getMessageElement]);

  const scrollToNode = (id: string) => {
    const el = getMessageElement(id);
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setActiveId(id);
  };

  if (items.length < 2) return null;

  return (
    <nav className="chat-node-rail" aria-label="对话节点导航">
      {items.map((item) => {
        const isActive = item.id === activeId;
        const isHovered = item.id === hoveredId;
        return (
          <button
            key={item.id}
            type="button"
            className={`chat-node-btn is-${item.role}${isActive ? ' is-active' : ''}`}
            aria-label={`跳转到 ${item.senderLabel} 的消息`}
            aria-current={isActive ? 'location' : undefined}
            onClick={() => scrollToNode(item.id)}
            onMouseEnter={() => setHoveredId(item.id)}
            onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
            onFocus={() => setHoveredId(item.id)}
            onBlur={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
          >
            <span className="chat-node-tick" />
            {isHovered && (
              <span className="chat-node-pop" role="tooltip">
                <b className="chat-node-sender">{item.senderLabel}：</b>
                <span className="chat-node-preview">{item.preview || '（空白消息）'}</span>
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
