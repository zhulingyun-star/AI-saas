import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Film, ImagePlus, Plus, Upload, X } from 'lucide-react';
import { fileUrl, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Dialog, Notice, SearchBox } from '../../gy/ui';
import { ReferencePicker } from '../references';
import type { RefItem } from '../references/data';
import type { Asset } from '../../types';

/** 一条选中的参考视频（新建页用参考视频库的条目，详情页用后端给的卡片） */
export interface RefChip {
  assetId: string;
  name: string;
  ready: boolean;
  status?: string;
  shotCount?: number;
}
export const chipOf = (r: RefItem): RefChip => ({
  assetId: r.assetId,
  name: r.name,
  ready: r.storyboard.hasReport,
  status: r.storyboard.status,
  shotCount: r.storyboard.shotCount,
});
const chipState = (c: RefChip) =>
  c.ready
    ? `${c.shotCount ?? 0} 个镜头`
    : c.status === 'QUEUED' || c.status === 'RUNNING'
      ? '拆解中'
      : '还没拆解';

/** 故事的参考视频：0 到 max 条，小卡片 + 「加参考」（复用参考视频选择弹窗） */
export function StoryRefChips({
  refs,
  max = 2,
  busy,
  onChange,
}: {
  refs: RefChip[];
  max?: number;
  busy?: boolean;
  onChange: (next: RefChip[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="gy-srefs">
      {refs.map((c) => (
        <span className={`gy-sref${c.ready ? '' : ' wait'}`} key={c.assetId}>
          <Film size={13} aria-hidden="true" />
          <Link to={`/references/${c.assetId}`} title={c.name}>
            {c.name}
          </Link>
          <small>{chipState(c)}</small>
          <button
            type="button"
            className="gy-icon-btn"
            aria-label={`不参考「${c.name}」`}
            disabled={busy}
            onClick={() => onChange(refs.filter((x) => x.assetId !== c.assetId))}
          >
            <X size={12} />
          </button>
        </span>
      ))}
      {refs.length < max && (
        <Btn size="xs" disabled={busy} onClick={() => setOpen(true)}>
          <Plus size={12} aria-hidden="true" />
          加参考
        </Btn>
      )}
      {open && (
        <ReferencePicker
          title="选参考视频"
          note={`照它的剧情和节奏改编，最多 ${max} 条`}
          onClose={() => setOpen(false)}
          onPick={(item) => {
            setOpen(false);
            if (refs.some((x) => x.assetId === item.assetId)) return;
            onChange([...refs, chipOf(item)].slice(0, max));
          }}
        />
      )}
    </span>
  );
}

/** 小方图（商品图、参考图） */
export function Thumb({
  id,
  label,
  className = '',
}: {
  id: string;
  label?: string;
  className?: string;
}) {
  const { client } = useWorkspace();
  return (
    <span className={`gy-sthumb ${className}`} title={label || undefined}>
      <img src={fileUrl(client.id, id)} alt={label ?? ''} loading="lazy" />
      {label && <small>{label}</small>}
    </span>
  );
}

/** 从资产库已有的图片里挑一张，或当场上传（走现有的素材上传接口，存成「其他」素材） */
export function ImagePicker({
  exclude,
  productImages = [],
  onPick,
  onClose,
}: {
  exclude: string[];
  productImages?: string[];
  onPick: (a: Asset) => void;
  onClose: () => void;
}) {
  const { client } = useWorkspace();
  const cache = useQueryClient();
  const key = [client.id, 'image-assets'];
  const q = useQuery({
    queryKey: key,
    queryFn: () => request<Asset[]>(`/clients/${client.id}/assets`),
  });
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const images = useMemo(() => {
    const t = query.trim().toLowerCase();
    return (q.data ?? [])
      .filter((a) => a.mime.startsWith('image/') && !exclude.includes(a.id))
      .filter(
        (a) =>
          !t ||
          `${a.name} ${a.tags} ${String(a.metadata?.productName ?? '')}`.toLowerCase().includes(t),
      )
      .slice(0, 120);
  }, [q.data, query, exclude]);
  const chosen = images.find((a) => a.id === sel);
  const upload = async (f: File) => {
    if (!f.type.startsWith('image/')) return setErr('只能传图片');
    setBusy(true);
    setErr('');
    try {
      const body = new FormData();
      body.set('file', f);
      body.set('kind', 'OTHER');
      body.set('tags', '故事参考图');
      const a = await request<Asset>(`/clients/${client.id}/assets`, { method: 'POST', body });
      await cache.invalidateQueries({ queryKey: key });
      onPick(a);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="选参考图"
      wide
      onClose={() => !busy && onClose()}
      footer={
        <>
          <span className="gy-muted gy-ipick-sel">已选：{chosen?.name ?? '无'}</span>
          <Btn variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Btn>
          <Btn
            variant="primary"
            disabled={!chosen || busy}
            onClick={() => chosen && onPick(chosen)}
          >
            用这张
          </Btn>
        </>
      }
    >
      <div className="gy-ipick-head">
        <SearchBox label="搜索图片" placeholder="搜索图片名称" value={query} onChange={setQuery} />
        <Btn busy={busy} onClick={() => file.current?.click()}>
          <Upload size={13} aria-hidden="true" />
          上传图片
        </Btn>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          aria-label="上传参考图"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      <div className="gy-ipick" role="radiogroup" aria-label="资产库里的图片">
        {q.isPending ? (
          <span className="gy-muted">正在加载…</span>
        ) : images.length ? (
          images.map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={sel === a.id}
              aria-label={a.name}
              className="gy-ipickc"
              onClick={() => setSel(a.id)}
              onDoubleClick={() => onPick(a)}
            >
              <img src={fileUrl(client.id, a.id)} alt="" loading="lazy" />
              <small title={a.name}>{a.name}</small>
              {productImages.includes(a.id) && <small>本项目商品图</small>}
            </button>
          ))
        ) : (
          <span className="gy-muted">
            <ImagePlus size={14} aria-hidden="true" /> 没有图片，传一张
          </span>
        )}
      </div>
    </Dialog>
  );
}
