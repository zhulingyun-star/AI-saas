import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface Opt {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

/**
 * 代替浏览器原生下拉框的样子，但底下仍然是一个真的 <select>：
 * 表单提交、标签关联、读屏软件、键盘上下键、自动化测试都还是对着这个 <select>；
 * 它被收成看不见的一个点，用户看到和点到的是上面这颗按钮和我们自己画的菜单。
 * 写法和 <select> 完全一样（value / defaultValue / onChange / name，里面放 <option>）。
 */
export default function Select({
  className = '',
  style,
  title,
  children,
  onChange,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const opts: Opt[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    const text = Children.toArray(p.children).join('');
    opts.push({ value: String(p.value ?? text), label: p.children, disabled: p.disabled });
  });
  const [inner, setInner] = useState(String(rest.defaultValue ?? opts[0]?.value ?? ''));
  const cur = rest.value !== undefined ? String(rest.value) : inner;
  const [open, setOpen] = useState(false);
  const [hot, setHot] = useState(-1);
  const [pos, setPos] = useState<CSSProperties>({});
  const sel = useRef<HTMLSelectElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const shown = opts.find((o) => o.value === cur) ?? opts[0];

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const h = Math.min(300, opts.length * 34 + 12);
    const up = r.bottom + h + 12 > window.innerHeight && r.top > h + 12;
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8)),
      minWidth: Math.max(r.width, 160),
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
    const scroll = (e: Event) => {
      if (!pop.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** 在自己的菜单里选了一项：把值写回真的 <select> 并发一个 change，外面的 onChange 照常收到 */
  const pick = (o: Opt) => {
    if (o.disabled) return;
    setOpen(false);
    const el = sel.current;
    if (!el) return;
    el.focus();
    if (o.value === cur) return;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(el, o.value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const move = (d: number) => {
    let i = hot < 0 ? opts.findIndex((o) => o.value === cur) : hot;
    for (let n = 0; n < opts.length; n++) {
      i = (i + d + opts.length) % opts.length;
      if (!opts[i].disabled) break;
    }
    setHot(i);
  };
  const toggle = () => {
    if (rest.disabled) return;
    setHot(-1);
    setOpen((x) => !x);
  };
  return (
    <>
      <select
        {...rest}
        ref={sel}
        className="gy-dd-native"
        onChange={(e: ChangeEvent<HTMLSelectElement>) => {
          setInner(e.target.value);
          onChange?.(e);
        }}
        // 点到关联的 <label> 文字时浏览器会把点击转给它：打开我们自己的菜单
        onClick={toggle}
        onKeyDown={(e) => {
          rest.onKeyDown?.(e);
          const opens = e.key === ' ' || e.key === 'Enter' || e.key === 'F4' || e.altKey;
          if (open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              move(e.key === 'ArrowDown' ? 1 : -1);
            } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (hot >= 0) pick(opts[hot]);
              else setOpen(false);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            } else if (e.key === 'Tab') setOpen(false);
          } else if (opens && (e.key.startsWith('Arrow') || e.key !== 'Alt')) {
            // 不让浏览器弹它自己的菜单
            e.preventDefault();
            toggle();
          }
        }}
      >
        {children}
      </select>
      <button
        ref={btn}
        type="button"
        className={`gy-dd ${className}`}
        style={style}
        title={title}
        disabled={rest.disabled}
        tabIndex={-1}
        aria-hidden="true"
        data-open={open || undefined}
        onClick={(e) => {
          // 按钮在 <label> 里时，不让这次点击再转给 <select>
          e.preventDefault();
          toggle();
        }}
      >
        <span className="gy-dd-v">{shown?.label}</span>
        <ChevronDown size={13} className="gy-dd-c" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div className="gy gy-dd-pop" ref={pop} aria-hidden="true" style={pos}>
            {opts.map((o, i) => (
              <div
                key={o.value + i}
                className={`gy-dd-o${o.value === cur ? ' on' : ''}${i === hot ? ' hot' : ''}${o.disabled ? ' off' : ''}`}
                onMouseEnter={() => setHot(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
              >
                <span>{o.label}</span>
                {o.value === cur && <Check size={14} aria-hidden="true" />}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
