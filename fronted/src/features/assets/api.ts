import { post, put, request } from '../../api';

export type Section = 'OUTPUT' | 'MATERIAL';
export type Category = 'GENERAL' | 'MODEL' | 'OUTFIT' | 'SCENE' | 'TEMPLATE' | 'VOICE';
export type Tab = 'PLATFORM' | 'UPLOAD' | 'FAVORITE' | 'PRODUCT';
export type Asset = {
  id: string;
  name: string;
  type: 'IMAGE' | 'VIDEO' | 'DOC' | 'AUDIO';
  library: 'PLATFORM' | 'UPLOAD';
  section: Section;
  category: Category | null;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  url: string | null;
  thumbUrl: string | null;
  spu: { id: string; name: string } | null;
  sku: { id: string; name: string; skuCode: string } | null;
  project: { id: string; name: string } | null;
  creationMode: 'REMAKE' | 'QUICK' | 'PRO' | null;
  shop: string | null;
  favorite: boolean;
  tags: { system: string[]; custom: string[] };
  creator: string;
  createdAt: string;
  deliveredAt: string | null;
  export: { status: 'NOT_EXPORTED' | 'EXPORTED'; exportedAt: string | null; count: number };
  revision: number;
};
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type Group = { key: string; label: string; count: number };
export type Counts = { PLATFORM: number; UPLOAD: number; FAVORITE: number; SPU: number };
export type BatchResult = { succeeded: number; failed: { id: string; code: string }[] };
export type ExportTask = { status: string; progress: number; downloadUrl: string | null; failed: { id: string; code: string }[] };

export const base = (client: string) => `/clients/${encodeURIComponent(client)}`;
export const assetApi = {
  list: (client: string, query: URLSearchParams) => request<Page<Asset>>(`${base(client)}/assets?${query}`),
  counts: (client: string) => request<Counts>(`${base(client)}/assets/counts`),
  groups: (client: string, section: Section, by?: string) => request<Group[]>(`${base(client)}/assets/groups?section=${section}${by ? `&by=${by}` : ''}`),
  detail: (client: string, id: string, query: URLSearchParams) => request<Asset & { prevId: string | null; nextId: string | null }>(`${base(client)}/assets/${encodeURIComponent(id)}?${query}`),
  update: (client: string, asset: Asset, custom: string[]) => put<Asset>(`${base(client)}/assets/${encodeURIComponent(asset.id)}`, { tags: { ...asset.tags, custom }, revision: asset.revision }),
  remove: (client: string, id: string) => request<void>(`${base(client)}/assets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  favorite: (client: string, asset: Asset) => put<Asset>(`${base(client)}/assets/${encodeURIComponent(asset.id)}/favorite`, { favorite: !asset.favorite }),
  batch: (client: string, ids: string[], action: string, params: object = {}) => post<BatchResult>(`${base(client)}/assets/batch`, { ids, action, params }),
  upload: (client: string, data: FormData) => request<Asset[]>(`${base(client)}/assets`, { method: 'POST', body: data }),
  exportBatch: (client: string, ids: string[]) => post<{ taskId: string }>(`${base(client)}/assets/export`, { ids, format: 'FILE' }),
  exportStatus: (client: string, taskId: string) => request<ExportTask>(`${base(client)}/assets/export/${encodeURIComponent(taskId)}`),
};

export async function exportSingle(client: string, asset: Asset) {
  const response = await fetch(`/api${base(client)}/assets/${encodeURIComponent(asset.id)}/export?format=FILE`, { credentials: 'same-origin' });
  if (!response.ok) {
    let message = '导出失败，请重试';
    try { message = (await response.json()).message || message; } catch { /* non-JSON error */ }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = asset.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
