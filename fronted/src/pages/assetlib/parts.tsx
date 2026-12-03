import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';

/** 一组胶囊单选：左边灰色标签，右边选项，选中为暖黑底 */
export function ChipRow({
  label,
  options,
  value,
  onChange,
  disabled = [],
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  disabled?: string[];
}) {
  return (
    <div className="al-chiprow" role="group" aria-label={label}>
      <span className="al-chiprow-l">{label}</span>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          className={`al-chip${o === value ? ' on' : ''}`}
          aria-pressed={o === value}
          disabled={disabled.includes(o)}
          onClick={() => onChange(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** 原生下拉套一层圆角外框 */
export function Select({
  label,
  value,
  options,
  onChange,
  pill,
  hideLabel,
}: {
  label: string;
  value: string;
  options: string[];
  onChange?: (v: string) => void;
  pill?: boolean;
  hideLabel?: boolean;
}) {
  return (
    <label className={`al-select${pill ? ' pill' : ''}`}>
      <span className={hideLabel ? 'sr-only' : 'al-select-l'}>{label}</span>
      <select value={value} onChange={(e) => onChange?.(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown size={13} aria-hidden="true" />
    </label>
  );
}

/** 页码：上一页 / 页码 / 下一页 / 每页条数 / 跳至 */
export function Pager({ total, unit }: { total: number; unit: string }) {
  const [size, setSize] = useState('24 条/页');
  const per = parseInt(size, 10);
  const pages = Math.max(1, Math.ceil(total / per));
  const [page, setPage] = useState(1);
  const from = total ? (page - 1) * per + 1 : 0;
  const to = Math.min(total, page * per);
  return (
    <nav className="al-pager" aria-label="分页">
      <span className="al-pager-sum">
        显示 {from}–{to}，共 {total} {unit}
      </span>
      <div className="al-pager-r">
        <button
          type="button"
          aria-label="上一页"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={14} aria-hidden="true" />
        </button>
        {Array.from({ length: Math.min(pages, 5) }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className={n === page ? 'on' : ''}
            aria-current={n === page ? 'page' : undefined}
            onClick={() => setPage(n)}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          aria-label="下一页"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <Select
          label="每页条数"
          hideLabel
          value={size}
          options={['24 条/页', '48 条/页', '96 条/页']}
          onChange={(v) => {
            setSize(v);
            setPage(1);
          }}
        />
        <label className="al-pager-jump">
          跳至
          <input
            inputMode="numeric"
            aria-label="跳到第几页"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const n = parseInt(e.currentTarget.value, 10);
              if (n >= 1 && n <= pages) setPage(n);
            }}
          />
          页
        </label>
      </div>
    </nav>
  );
}

/** 空状态 */
export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="al-empty">
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
      {action}
    </div>
  );
}
