import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type InputHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';

/**
 * 带候选的输入框，代替 <input list> + <datalist>（浏览器自带的提示列表样式没法改）。
 * 输入框本身还是普通 <input>，写法不变；候选列表是自己画的，按输入内容过滤，
 * 上下键挑、回车或点击填进输入框（填进去后照常走外面的 onChange）。
 */
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'list'> & { suggestions: string[] };

const SuggestInput = forwardRef<HTMLInputElement, Props>(function SuggestInput(
  { suggestions, onFocus, onBlur, onKeyDown, ...rest },
  outer,
) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(outer, () => input.current as HTMLInputElement);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hot, setHot] = useState(-1);
  const [pos, setPos] = useState<CSSProperties>({});
  const value = String(rest.value ?? '');
  const q = value.trim().toLowerCase();
  const list = [...new Set(suggestions)]
    .filter((s) => s && s.toLowerCase() !== q && (!q || s.toLowerCase().includes(q)))
    .slice(0, 12);
  const show = open && list.length > 0;

  const place = () => {
    const r = input.current?.getBoundingClientRect();
    if (!r) return;
    const h = Math.min(260, list.length * 32 + 12);
    const up = r.bottom + h + 12 > window.innerHeight && r.top > h + 12;
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8)),
      minWidth: Math.max(r.width, 160),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
  };
  useLayoutEffect(() => {
    if (show) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, list.length]);
  useEffect(() => {
    if (!show) return;
    const scroll = (e: Event) => {
      if (!pop.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const pick = (s: string) => {
    const el = input.current;
    setOpen(false);
    setHot(-1);
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, s);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return (
    <>
      <input
        {...rest}
        ref={input}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={show}
        onFocus={(e) => {
          setOpen(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setOpen(false);
          onBlur?.(e);
        }}
        onInput={() => {
          setOpen(true);
          setHot(-1);
        }}
        onKeyDown={(e) => {
          if (show && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setHot((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
            return;
          }
          if (show && e.key === 'Enter' && hot >= 0) {
            e.preventDefault();
            pick(list[hot]);
            return;
          }
          if (show && e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
            return;
          }
          onKeyDown?.(e);
        }}
      />
      {show &&
        createPortal(
          <div className="gy gy-dd-pop gy-suggest-pop" ref={pop} style={pos} role="listbox">
            {list.map((s, i) => (
              <div
                key={s}
                role="option"
                aria-selected={i === hot}
                className={`gy-dd-o${i === hot ? ' hot' : ''}`}
                onMouseEnter={() => setHot(i)}
                // 不让输入框先失焦（失焦时外面可能会直接提交）
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
              >
                <span>{s}</span>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
});
export default SuggestInput;
