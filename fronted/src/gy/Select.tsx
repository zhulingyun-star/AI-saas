import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface Opt {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}
type ChangeLike = { target: { value: string; name?: string }; currentTarget: { value: string } };

/**
 * 代替浏览器原生 <select> 的下拉菜单：写法和 <select> 一样（value / defaultValue / onChange / name，里面放 <option>），
 * 但弹出来的菜单用我们自己的样式。带 name 时会放一个隐藏输入框，表单提交照常拿得到值。
 */
export default function Select({
  value,
  defaultValue,
  onChange,
  name,
  disabled,
  required,
  className = '',
  style,
  id,
  title,
  children,
  'aria-label': ariaLabel,
}: {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: ChangeLike) => void;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  title?: string;
  children?: ReactNode;
  'aria-label'?: string;
}) {
  const opts: Opt[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    const text = Children.toArray(p.children).join('');
    opts.push({ value: String(p.value ?? text), label: p.children, disabled: p.disabled });
  });
  const [inner, setInner] = useState(String(defaultValue ?? opts[0]?.value ?? ''));
  const cur = value !== undefined ? String(value) : inner;
  const [open, setOpen] = useState(false);
  const [hot, setHot] = useState(-1);
  const [pos, setPos] = useState<CSSProperties>({});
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

  const pick = (o: Opt) => {
    if (o.disabled) return;
    setInner(o.value);
    setOpen(false);
    btn.current?.focus();
    if (o.value !== cur)
      onChange?.({ target: { value: o.value, name }, currentTarget: { value: o.value } });
  };
  const move = (d: number) => {
    let i = hot < 0 ? opts.findIndex((o) => o.value === cur) : hot;
    for (let n = 0; n < opts.length; n++) {
      i = (i + d + opts.length) % opts.length;
      if (!opts[i].disabled) break;
    }
    setHot(i);
  };
  return (
    <>
      {name && <input type="hidden" name={name} value={cur} />}
      <button
        ref={btn}
        id={id}
        type="button"
        className={`gy-dd ${className}`}
        style={style}
        title={title}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-required={required}
        onClick={() => {
          setHot(-1);
          setOpen(!open);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) setOpen(true);
            else move(e.key === 'ArrowDown' ? 1 : -1);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          } else if ((e.key === 'Enter' || e.key === ' ') && open && hot >= 0) {
            e.preventDefault();
            pick(opts[hot]);
          } else if (e.key === 'Tab') setOpen(false);
        }}
      >
        <span className="gy-dd-v">{shown?.label}</span>
        <ChevronDown size={13} className="gy-dd-c" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div className="gy gy-dd-pop" ref={pop} role="listbox" style={pos}>
            {opts.map((o, i) => (
              <div
                key={o.value + i}
                role="option"
                aria-selected={o.value === cur}
                aria-disabled={o.disabled}
                className={`gy-dd-o${o.value === cur ? ' on' : ''}${i === hot ? ' hot' : ''}`}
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
