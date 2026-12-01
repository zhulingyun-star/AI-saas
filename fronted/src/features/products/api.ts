import { post, put, request } from '../../api';
import { base, type Page } from '../assets/api';

export type DossierStatus = 'NONE' | 'ANALYZING' | 'PENDING_REVIEW' | 'APPROVED' | 'FAILED';
export type EffectiveDossier = { ownerType: 'SPU' | 'SKU'; ownerId: string; version: number } | null;
export type SkuSummary = {
  id: string; spuId: string; spuName: string; skuCode: string; name: string; specLabel: string;
  coverUrl: string | null; completeness: number; dossierStatus: DossierStatus;
  effectiveDossier: EffectiveDossier; updatedAt: string;
};
export type Sku = SkuSummary & {
  facts: { sellingPoints: string[]; specs: { name: string; value: string }[]; price: { list: string; promo: string | null }; bannedWords: string[] };
  inheritedFacts: { sellingPoints: string[]; bannedWords: string[] };
  completenessItems: { key: string; label: string; done: boolean; hint: string }[];
  assetCounts: { image: number; video: number; ref: number };
  revision: number;
};
export type SpuSummary = {
  id: string; name: string; category: string; brand: string; shop: string; coverUrl: string | null;
  skuCount: number; dossierStatus: DossierStatus; completeness: number; updatedAt: string;
};
export type Spu = SpuSummary & { skus: SkuSummary[]; revision: number };
export type Dimension = { key: string; label: string; items: { id: string; text: string; source: 'AI' | 'USER'; confidence: number; confirmed: boolean }[] };
export type Dossier = {
  ownerType: 'SPU' | 'SKU'; ownerId: string; status: DossierStatus;
  currentVersion: number | null; draftVersion: number | null;
  versions: { version: number; status: DossierStatus; approvedBy: string | null; approvedAt: string | null }[];
  dimensions: Dimension[];
};
export type Owner = { type: 'SPU' | 'SKU'; id: string; name: string };
const ownerBase = (client: string, owner: Owner) => `${base(client)}/${owner.type === 'SPU' ? 'spus' : 'products'}/${encodeURIComponent(owner.id)}`;
export const productApi = {
  list: (client: string, query: URLSearchParams) => request<Page<SpuSummary>>(`${base(client)}/spus?${query}`),
  spu: (client: string, id: string) => request<Spu>(`${base(client)}/spus/${encodeURIComponent(id)}`),
  sku: (client: string, id: string) => request<Sku>(`${base(client)}/products/${encodeURIComponent(id)}`),
  dossier: (client: string, owner: Owner, version?: number, effective = false) => {
    const query = new URLSearchParams();
    if (version != null) query.set('version', String(version));
    if (effective) query.set('effective', 'true');
    return request<Dossier>(`${ownerBase(client, owner)}/dossier${query.size ? `?${query}` : ''}`);
  },
  analyze: (client: string, owner: Owner) => post<{ taskId: string }>(`${ownerBase(client, owner)}/dossier/analyze`, {}),
  save: (client: string, owner: Owner, dimensions: Dimension[], baseVersion: number | null) => put<Dossier>(`${ownerBase(client, owner)}/dossier/draft`, { dimensions, baseVersion }),
  approve: (client: string, owner: Owner) => post<Dossier>(`${ownerBase(client, owner)}/dossier/approve`, {}),
};
