import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type InputHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * 代替浏览器原生日期框（系统日历）的样子，做法和 gy/Select 一样：
 * 底下还是一个真的 <input type="date">（收成看不见的一个点），标签关联、表单、读屏、自动化测试的 fill 都对着它；
 * 用户看到的是一颗按钮和我们自己画的月历。写法和 <input type="date"> 一样（value / min / max / onChange）。
 */
const WEEK = ['一', '二', '三', '四', '五', '六', '日'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

export default function DateInput({
  className = '',
  style,
  placeholder = '选择日期',
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const input = useRef<HTMLInputElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(String(rest.defaultValue ?? ''));
  const value = rest.value !== undefined ? String(rest.value ?? '') : inner;
  const picked = parse(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = picked ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [pos, setPos] = useState<CSSProperties>({});
  const min = typeof rest.min === 'string' ? rest.min : '';
  const max = typeof rest.max === 'string' ? rest.max : '';

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const h = 320;
    const up = r.bottom + h + 12 > window.innerHeight && r.top > h + 12;
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - 268)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
  };
  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !pop.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const scroll = (e: Event) => {
      if (!pop.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** 选了一天：写回真的 <input> 并发 input / change，外面的 onChange 照常收到 */
  const commit = (next: string) => {
    setOpen(false);
    const el = input.current;
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus({ preventScroll: true });
  };
  const toggle = () => {
    if (rest.disabled) return;
    if (!open) {
      const d = parse(value) ?? parse(max) ?? new Date();
      setView(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    setOpen((x) => !x);
  };
  const out = (s: string) => (!!min && s < min) || (!!max && s > max);

  // 当月的格子：周一开头，前后用空格补齐
  const first = (view.getDay() + 6) % 7;
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: days }, (_, i) => ymd(new Date(view.getFullYear(), view.getMonth(), i + 1))),
  ];
  const today = ymd(new Date());
  return (
    <>
      <input
        {...rest}
        ref={input}
        type="date"
        className="gy-date-native"
        onChange={(e) => {
          setInner(e.target.value);
          onChange?.(e);
        }}
        // 点到关联的 <label> 文字时浏览器会把点击转给它：打开我们自己的月历，不弹系统日历
        onClick={(e) => {
          e.preventDefault();
          toggle();
        }}
        onKeyDown={(e) => {
          rest.onKeyDown?.(e);
          if (e.key === 'Enter' || e.key === ' ' || (e.altKey && e.key === 'ArrowDown')) {
            e.preventDefault();
            toggle();
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <button
        ref={btn}
        type="button"
        className={`gy-date ${className}`}
        style={style}
        disabled={rest.disabled}
        tabIndex={-1}
        aria-hidden="true"
        data-open={open || undefined}
        onClick={(e) => {
          e.preventDefault();
          toggle();
        }}
      >
        <CalendarDays size={13} aria-hidden="true" className="gy-date-ic" />
        <span className={value ? 'gy-date-v' : 'gy-date-v is-empty'}>{value || placeholder}</span>
      </button>
      {open &&
        createPortal(
          <div className="gy gy-date-pop" ref={pop} style={pos} role="dialog" aria-label="选择日期">
            <div className="gy-date-head">
              <button
                type="button"
                aria-label="上个月"
                onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}
              >
                <ChevronLeft size={14} />
              </button>
              <b className="num">
                {view.getFullYear()} 年 {view.getMonth() + 1} 月
              </b>
              <button
                type="button"
                aria-label="下个月"
                onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>
            <div className="gy-date-grid">
              {WEEK.map((w) => (
                <span key={w} className="gy-date-w">
                  {w}
                </span>
              ))}
              {cells.map((c, i) =>
                c ? (
                  <button
                    key={c}
                    type="button"
                    className={`gy-date-d num${c === value ? ' on' : ''}${c === today ? ' today' : ''}`}
                    disabled={out(c)}
                    onClick={() => commit(c)}
                  >
                    {Number(c.slice(8))}
                  </button>
                ) : (
                  <span key={'e' + i} />
                ),
              )}
            </div>
            <div className="gy-date-foot">
              {!rest.required && value ? (
                <button type="button" onClick={() => commit('')}>
                  清除
                </button>
              ) : (
                <span />
              )}
              <button type="button" disabled={out(today)} onClick={() => commit(today)}>
                今天
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
