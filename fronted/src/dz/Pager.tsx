import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { I } from './Icon';

/** 设计稿里用 <a> 画的可点项：保留 <a> 让稿的样式直接生效，补上按钮语义和键盘操作。 */
export function A({
  className,
  onClick,
  children,
  label,
  pressed,
  disabled,
}: {
  className?: string;
  onClick: () => void;
  children: ReactNode;
  label?: string;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <a
      role="button"
      tabIndex={disabled ? -1 : 0}
      className={className}
      aria-label={label}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      onClick={() => !disabled && onClick()}
      onKeyDown={(e: KeyboardEvent) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {children}
    </a>
  );
}

/** 页码：最多显示 7 个，当前页前后各两页，首尾页总在 */
function pages(cur: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total));
  const list = [...set].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  list.forEach((n, i) => {
    if (i && n - list[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}

/** 设计稿翻页器（.pager）：共 N 条 · 第 a–b 条 / 上一页 页码 下一页 / 每页 10·20·50 条 */
export function Pager({
  total,
  page,
  size,
  onPage,
  onSize,
  sizes = [10, 20, 50],
  label = '翻页导航',
  jump = false,
}: {
  total: number;
  page: number;
  size: number;
  onPage: (p: number) => void;
  onSize?: (s: number) => void;
  sizes?: number[];
  label?: string;
  /** 右边「跳至 N 页」 */
  jump?: boolean;
}) {
  const [to2, setTo2] = useState('');
  const count = Math.max(1, Math.ceil(total / size));
  const cur = Math.min(page, count);
  const from = total ? (cur - 1) * size + 1 : 0;
  const to = Math.min(total, cur * size);
  return (
    <footer className="pager">
      <span className="pg-meta num">
        共 {total} 条 · 第 {from}–{to} 条
      </span>
      <nav className="pg-nav" aria-label={label}>
        <A
          className={`pg-btn${cur <= 1 ? ' is-disabled' : ''}`}
          disabled={cur <= 1}
          onClick={() => onPage(cur - 1)}
        >
          <I n="chev-l" size="xs" />
          <span>上一页</span>
        </A>
        {pages(cur, count).map((n, i) =>
          n === '…' ? (
            <span key={'e' + i} className="pg-num pg-gap">
              …
            </span>
          ) : (
            <A
              key={n}
              className={`pg-num num${n === cur ? ' is-active' : ''}`}
              label={`第 ${n} 页`}
              pressed={n === cur}
              onClick={() => onPage(n)}
            >
              {n}
            </A>
          ),
        )}
        <A
          className={`pg-btn${cur >= count ? ' is-disabled' : ''}`}
          disabled={cur >= count}
          onClick={() => onPage(cur + 1)}
        >
          <span>下一页</span>
          <I n="chev-r" size="xs" />
        </A>
      </nav>
      <div className="pg-right">
        {onSize && (
          <span className="pg-size" role="group" aria-label="每页条数">
            {sizes.map((s) => (
              <A
                key={s}
                className={`num${s === size ? ' is-active' : ''}`}
                label={`每页 ${s} 条`}
                pressed={s === size}
                onClick={() => onSize(s)}
              >
                {s}
              </A>
            ))}
            <span className="unit">条/页</span>
          </span>
        )}
        {jump && (
          <label className="pg-jump">
            跳至
            <input
              className="jump-box num"
              inputMode="numeric"
              aria-label="跳到第几页"
              placeholder={String(cur)}
              value={to2}
              onChange={(e) => setTo2(e.target.value.replace(/D/g, ''))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const n = Number(to2);
                if (n) onPage(Math.min(Math.max(1, n), count));
                setTo2('');
              }}
            />
            页
          </label>
        )}
      </div>
    </footer>
  );
}
