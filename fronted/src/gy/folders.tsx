import { useState, type ReactNode } from 'react';
import { Folder as FolderIcon, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { post, put, request } from '../api';
import { useWorkspace } from '../components/UI';
import { I, type IconName } from '../dz/Icon';

/**
 * 库文件夹（商品库、参考视频库共用）：最多两层，一条东西只在一个文件夹里，
 * 「全部…」和「未分类」是固定项，不能改名。后端规则见 LibraryFolders.java。
 */
export interface Folder {
  id: string;
  parentId?: string | null;
  name: string;
  sortOrder: number;
  revision: number;
}

/** 文件夹本身和它的子文件夹 */
export function folderScope(folders: Folder[], id: string) {
  return new Set([id, ...folders.filter((f) => f.parentId === id).map((f) => f.id)]);
}
export function folderPath(folders: Folder[], id: string | null | undefined) {
  const f = folders.find((x) => x.id === id);
  if (!f) return '未分类';
  const parent = folders.find((x) => x.id === f.parentId);
  return parent ? `${parent.name} / ${f.name}` : f.name;
}
/** 按「父文件夹、它的子文件夹」的顺序排好，方便放进下拉框 */
export function orderedFolders(folders: Folder[]) {
  return folders
    .filter((f) => !f.parentId)
    .flatMap((f) => [f, ...folders.filter((c) => c.parentId === f.id)]);
}

/** 行内改名输入框：回车保存、Esc 取消、失焦保存。 */
export function InlineName({
  label,
  initial,
  onDone,
  maxLength = 30,
  className = 'gy-rename sm',
  placeholder = '输入名称，回车保存',
}: {
  label: string;
  initial: string;
  onDone: (v: string | null) => void;
  maxLength?: number;
  className?: string;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);
  const [done, setDone] = useState(false);
  const finish = (ok: boolean) => {
    if (done) return;
    setDone(true);
    onDone(ok ? value : null);
  };
  return (
    <input
      className={className}
      aria-label={label}
      autoFocus
      maxLength={maxLength}
      value={value}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

/**
 * 左栏的「文件夹」一组：全部、各文件夹（悬停出现改名 / 新建子文件夹 / 删除空文件夹）、未分类、新建文件夹。
 * endpoint 是文件夹接口，例如 /clients/{id}/product-folders；不传 endpoint 就是只读（选择弹窗里用）。
 */
export function FolderGroup({
  folders,
  current,
  onSelect,
  all,
  count,
  unfiled,
  endpoint,
  onChanged,
}: {
  folders: Folder[];
  current: string;
  onSelect: (key: string) => void;
  all: { label: string; icon: ReactNode; count: number };
  count: (folderId: string) => number;
  unfiled: number;
  endpoint?: string;
  onChanged?: () => Promise<unknown>;
}) {
  const { notify } = useWorkspace();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const top = folders.filter((f) => !f.parentId);
  const editable = !!endpoint;

  const finishRename = async (f: Folder, value: string | null) => {
    setRenaming(null);
    const name = value?.trim();
    if (!name || name === f.name) return;
    try {
      await put(`${endpoint}/${f.id}`, { name, revision: f.revision });
      await onChanged?.();
      notify(`文件夹已改名为「${name}」`);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const finishCreate = async (value: string | null) => {
    const parentId = creating?.parentId ?? null;
    setCreating(null);
    const name = value?.trim();
    if (!name) return;
    try {
      const f = await post<Folder>(endpoint!, { name, parentId });
      await onChanged?.();
      notify(`已新建文件夹「${name}」`);
      onSelect(f.id);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const remove = async (f: Folder) => {
    try {
      await request(`${endpoint}/${f.id}`, { method: 'DELETE' });
      await onChanged?.();
      notify(`已删除文件夹「${f.name}」`);
      if (current === f.id) onSelect('all');
    } catch (e) {
      notify((e as Error).message);
    }
  };

  const inlineInput = (
    label: string,
    initial: string,
    done: (v: string | null) => void,
    sub = false,
  ) => (
    <div className={`gy-rnrow${sub ? ' sub' : ''}`}>
      <InlineName label={label} initial={initial} onDone={done} />
    </div>
  );
  const folderRow = (f: Folder, sub: boolean) => {
    if (renaming === f.id)
      return (
        <div key={f.id}>
          {inlineInput('文件夹名称', f.name, (v) => void finishRename(f, v), sub)}
        </div>
      );
    const empty = count(f.id) === 0 && !folders.some((x) => x.parentId === f.id);
    return (
      <div key={f.id}>
        <div className="gy-fwrap">
          <button
            type="button"
            className={`gy-snav-item${sub ? ' sub' : ''}`}
            aria-current={current === f.id ? 'true' : undefined}
            title={f.name}
            onClick={() => onSelect(f.id)}
          >
            <FolderIcon size={16} aria-hidden="true" />
            <span className="lbl">{f.name}</span>
            <span className="n">{count(f.id)}</span>
          </button>
          {editable && (
            <span className="gy-ftools">
              <button
                type="button"
                aria-label={`重命名文件夹 ${f.name}`}
                title="重命名"
                onClick={() => setRenaming(f.id)}
              >
                <Pencil size={12} />
              </button>
              {!sub && (
                <button
                  type="button"
                  aria-label={`在 ${f.name} 里新建子文件夹`}
                  title="新建子文件夹"
                  onClick={() => setCreating({ parentId: f.id })}
                >
                  <FolderPlus size={12} />
                </button>
              )}
              {empty && (
                <button
                  type="button"
                  aria-label={`删除文件夹 ${f.name}`}
                  title="删除空文件夹"
                  onClick={() => void remove(f)}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </span>
          )}
        </div>
        {creating?.parentId === f.id &&
          inlineInput('子文件夹名称', '', (v) => void finishCreate(v), true)}
      </div>
    );
  };

  return (
    <>
      <div className="g">文件夹</div>
      <button
        type="button"
        className="gy-snav-item"
        aria-current={current === 'all' ? 'true' : undefined}
        title={all.label}
        onClick={() => onSelect('all')}
      >
        {all.icon}
        <span className="lbl">{all.label}</span>
        <span className="n">{all.count}</span>
      </button>
      {top.map((f) => (
        <div key={f.id}>
          {folderRow(f, false)}
          {folders.filter((c) => c.parentId === f.id).map((c) => folderRow(c, true))}
        </div>
      ))}
      <button
        type="button"
        className="gy-snav-item"
        aria-current={current === 'unfiled' ? 'true' : undefined}
        title="未分类"
        onClick={() => onSelect('unfiled')}
      >
        <FolderIcon size={16} aria-hidden="true" />
        <span className="lbl">未分类</span>
        <span className="n">{unfiled}</span>
      </button>
      {editable &&
        (creating?.parentId === null ? (
          inlineInput('新文件夹名称', '', (v) => void finishCreate(v))
        ) : (
          <button
            type="button"
            className="gy-addfold"
            onClick={() => setCreating({ parentId: null })}
          >
            + 新建文件夹
          </button>
        ))}
    </>
  );
}

/**
 * 设计稿版的文件夹分组（.side-sec / .side-item）：功能同 FolderGroup——
 * 全部、各文件夹（悬停出现改名 / 新建子文件夹 / 删除空文件夹）、未分类，标题右边的 + 新建文件夹。
 */
export function DzFolderGroup({
  title,
  folders,
  current,
  onSelect,
  all,
  count,
  unfiled,
  endpoint,
  onChanged,
  itemClass = 'side-item',
  variant = 'side',
  pinned,
  onPin,
}: {
  title: string;
  folders: Folder[];
  current: string;
  onSelect: (key: string) => void;
  all?: { label: string; icon?: IconName; count: number };
  count: (folderId: string) => number;
  unfiled?: number;
  endpoint?: string;
  onChanged?: () => Promise<unknown>;
  itemClass?: string;
  /** gnav：商品库那种「商品导航」——全部、未分类在前，父文件夹带展开箭头，子文件夹是小方块 */
  variant?: 'side' | 'gnav';
  /** 左栏图钉（设计稿 references--pin）：固定的文件夹排最前、带图钉标记 */
  pinned?: string[];
  onPin?: (f: Folder, next: boolean) => void;
}) {
  const { notify } = useWorkspace();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [shut, setShut] = useState<Set<string>>(new Set());
  const isPinned = (id: string) => !!pinned?.includes(id);
  const top = folders
    .filter((f) => !f.parentId)
    .sort((a, b) => Number(isPinned(b.id)) - Number(isPinned(a.id)));
  const editable = !!endpoint;
  const gnav = variant === 'gnav';
  if (gnav) itemClass = 'gnav-item';

  const finishRename = async (f: Folder, value: string | null) => {
    setRenaming(null);
    const name = value?.trim();
    if (!name || name === f.name) return;
    try {
      await put(`${endpoint}/${f.id}`, { name, revision: f.revision });
      await onChanged?.();
      notify(`文件夹已改名为「${name}」`);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const finishCreate = async (value: string | null) => {
    const parentId = creating?.parentId ?? null;
    setCreating(null);
    const name = value?.trim();
    if (!name) return;
    try {
      const f = await post<Folder>(endpoint!, { name, parentId });
      await onChanged?.();
      notify(`已新建文件夹「${name}」`);
      onSelect(f.id);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const remove = async (f: Folder) => {
    try {
      await request(`${endpoint}/${f.id}`, { method: 'DELETE' });
      await onChanged?.();
      notify(`已删除文件夹「${f.name}」`);
      if (current === f.id) onSelect('all');
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const input = (label: string, initial: string, done: (v: string | null) => void, sub = false) => (
    <div className={`${itemClass} is-input${sub ? ' is-sub' : ''}`}>
      <I n="folder" />
      <InlineName label={label} initial={initial} onDone={done} className="side-rename" />
    </div>
  );
  const kids = (f: Folder) => folders.some((x) => x.parentId === f.id);
  const row = (f: Folder, sub: boolean) => {
    if (renaming === f.id)
      return (
        <div key={f.id}>{input('文件夹名称', f.name, (v) => void finishRename(f, v), sub)}</div>
      );
    const empty = count(f.id) === 0 && !folders.some((x) => x.parentId === f.id);
    return (
      <div key={f.id} className={`side-fwrap${isPinned(f.id) ? ' is-pinned' : ''}`}>
        <button
          type="button"
          className={`${itemClass}${sub ? (gnav ? ' is-leaf' : ' is-sub') : ''}${current === f.id ? ' is-active' : ''}`}
          aria-current={current === f.id ? 'true' : undefined}
          title={f.name}
          onClick={() => onSelect(f.id)}
        >
          {gnav && sub ? (
            <span className="gnav-square" />
          ) : gnav && kids(f) ? (
            <span
              className="gnav-toggle"
              role="button"
              aria-label={shut.has(f.id) ? `展开 ${f.name}` : `收起 ${f.name}`}
              onClick={(e) => {
                e.stopPropagation();
                setShut((x) => {
                  const n = new Set(x);
                  if (n.has(f.id)) n.delete(f.id);
                  else n.add(f.id);
                  return n;
                });
              }}
            >
              <I n={shut.has(f.id) ? 'chev-r' : 'chev-d'} size="xs" className="gnav-chev" />
            </span>
          ) : (
            <I n="folder" size={gnav ? 'sm' : undefined} />
          )}
          <span className="lbl">{f.name}</span>
          {isPinned(f.id) && <I n="pin" size="xs" className="fold-pinned" />}
          <span className="cnt num">{count(f.id)}</span>
        </button>
        {editable && (
          <span className="side-ftools">
            {onPin && !sub && (
              <button
                type="button"
                aria-label={isPinned(f.id) ? `取消固定 ${f.name}` : `固定 ${f.name}`}
                aria-pressed={isPinned(f.id)}
                title={isPinned(f.id) ? '取消固定' : '固定该文件夹'}
                onClick={() => onPin(f, !isPinned(f.id))}
              >
                <I n="pin" size="xs" />
              </button>
            )}
            <button
              type="button"
              aria-label={`重命名文件夹 ${f.name}`}
              title="重命名"
              onClick={() => setRenaming(f.id)}
            >
              <I n="edit" size="xs" />
            </button>
            {!sub && (
              <button
                type="button"
                aria-label={`在 ${f.name} 里新建子文件夹`}
                title="新建子文件夹"
                onClick={() => setCreating({ parentId: f.id })}
              >
                <I n="plus" size="xs" />
              </button>
            )}
            {empty && (
              <button
                type="button"
                aria-label={`删除文件夹 ${f.name}`}
                title="删除空文件夹"
                onClick={() => void remove(f)}
              >
                <I n="trash" size="xs" />
              </button>
            )}
          </span>
        )}
        {creating?.parentId === f.id &&
          input('子文件夹名称', '', (v) => void finishCreate(v), true)}
      </div>
    );
  };
  const addBtn = editable && (
    <button
      type="button"
      className="side-sec-add"
      aria-label="新建文件夹"
      title="新建文件夹"
      onClick={() => setCreating({ parentId: null })}
    >
      <I n="plus" size="xs" />
    </button>
  );
  const allRow = all && (
    <button
      type="button"
      className={`${itemClass}${current === 'all' ? ' is-active' : ''}`}
      aria-current={current === 'all' ? 'true' : undefined}
      title={all.label}
      onClick={() => onSelect('all')}
    >
      <I n={all.icon ?? 'folder'} size={gnav ? 'sm' : undefined} />
      <span className="lbl">{all.label}</span>
      <span className="cnt num">{all.count}</span>
    </button>
  );
  const unfiledRow = unfiled !== undefined && (
    <button
      type="button"
      className={`${itemClass}${current === 'unfiled' ? ' is-active' : ''}`}
      aria-current={current === 'unfiled' ? 'true' : undefined}
      title="未分类"
      onClick={() => onSelect('unfiled')}
    >
      <I n="inbox" size={gnav ? 'sm' : undefined} />
      <span className="lbl">未分类</span>
      <span className="cnt num">{unfiled}</span>
    </button>
  );
  const tree = top.map((f) => (
    <div key={f.id}>
      {row(f, false)}
      {!shut.has(f.id) && folders.filter((c) => c.parentId === f.id).map((c) => row(c, true))}
    </div>
  ));
  const newRow =
    creating?.parentId === null && input('新文件夹名称', '', (v) => void finishCreate(v));
  if (gnav)
    return (
      <>
        <p className="gnav-label">
          {title}
          {addBtn}
        </p>
        {allRow}
        {unfiledRow}
        {tree}
        {newRow}
      </>
    );
  return (
    <div className="side-sec">
      <div className="side-sec-head">
        <I n="chev-d" size="xs" />
        <span>{title}</span>
        {addBtn}
      </div>
      {allRow}
      {tree}
      {unfiledRow}
      {newRow}
    </div>
  );
}
