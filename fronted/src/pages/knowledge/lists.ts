import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { useMe } from '../team/data';

/** 防串牌黑名单里的一个词 */
export interface GuardWordItem {
  id: string;
  word: string;
  kind: GuardKind;
  note: string;
  createdBy: string;
  createdAt: string;
}
export type GuardKind = 'PLATFORM' | 'BRAND' | 'USER';
export const GUARD_KIND: Record<GuardKind, string> = {
  PLATFORM: '平台知识',
  BRAND: '品牌知识',
  USER: '用户知识',
};

/** 团队人工维护的热梗 */
export interface Meme {
  id: string;
  name: string;
  meaning: string;
  fit: string;
  tags: string[];
  revision: number;
  createdBy: string;
  updatedAt: string;
  /** 热度（次）与周环比（%），V20 client_meme_heat；没维护时没有 */
  heat?: number;
  trendPct?: number;
}

export function useGuardWords() {
  const { client } = useWorkspace();
  return useQuery({
    queryKey: [client.id, 'guard-words'],
    queryFn: () => request<GuardWordItem[]>(`/clients/${client.id}/guard-words`),
  });
}
export function useMemes() {
  const { client } = useWorkspace();
  return useQuery({
    queryKey: [client.id, 'memes'],
    queryFn: () => request<Meme[]>(`/clients/${client.id}/memes`),
  });
}
/** 改完以后刷新：清单本身，加上项目详情（广告用语检查要用新的黑名单） */
export function useRefreshLists() {
  const { client } = useWorkspace();
  const qc = useQueryClient();
  return (what: 'guard-words' | 'memes') =>
    Promise.all([
      qc.invalidateQueries({ queryKey: [client.id, what] }),
      what === 'guard-words' ? qc.invalidateQueries({ queryKey: [client.id, 'project-flow'] }) : null,
    ]);
}
/** 和后端一样：管理员、项目负责人能改这两份清单 */
export function useCanEditKnowledge() {
  const me = useMe();
  return me.data?.role === 'ADMIN' || me.data?.role === 'LEAD' || !me.data?.role;
}
