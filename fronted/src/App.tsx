import GySelect from './gy/Select';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Route, Routes, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request, post, resetCsrf } from './api';
import { Workspace, Loading, ErrorState, Modal, Field } from './components/UI';
import type { Client } from './types';
import { categories } from './types';
import Shell, { Legacy } from './gy/Shell';
import DetailFrame from './components/DetailFrame';
import Login from './pages/login/Login';
import type { Me } from './pages/team/data';
// 各页面按需加载：首屏只下载外壳和当前页面，不再一次下载全部页面
const Campaigns = lazy(() => import('./pages/Campaigns'));
const CampaignDetail = lazy(() =>
  import('./pages/Campaigns').then((m) => ({ default: m.CampaignDetail })),
);
const ContentHome = lazy(() => import('./pages/Content').then((m) => ({ default: m.ContentHome })));
const Gallery = lazy(() => import('./pages/Content').then((m) => ({ default: m.Gallery })));
const Team = lazy(() => import('./pages/Content').then((m) => ({ default: m.Team })));
const Studio = lazy(() => import('./pages/Studio'));
const Assets = lazy(() => import('./pages/Assets'));
const Queue = lazy(() => import('./pages/Queue'));
const Batch = lazy(() => import('./pages/Batch'));
const Presets = lazy(() => import('./pages/Presets'));
const Analytics = lazy(() => import('./pages/Analytics'));
const VideoRemake = lazy(() => import('./pages/VideoRemake'));
const ProjectEcommerceStart = lazy(() => import('./pages/ProjectEcommerceStart'));
const ProductList = lazy(() => import('./pages/products/ProductList'));
const ProductNew = lazy(() => import('./pages/products/ProductNew'));
const ProductDetail = lazy(() => import('./pages/products/ProductDetail'));
const ProductReview = lazy(() => import('./pages/products/ProductReview'));
const ReferenceList = lazy(() => import('./pages/references/ReferenceList'));
const ReferenceDetail = lazy(() => import('./pages/references/ReferenceDetail'));
const ProjectList = lazy(() => import('./pages/projects/ProjectList'));
const Home = lazy(() => import('./pages/home/Home'));
const Dialogue = lazy(() => import('./pages/create/Dialogue'));
const AssetLibrary = lazy(() => import('./pages/assetlib/AssetLibrary'));
const Knowledge = lazy(() => import('./pages/knowledge/Knowledge'));
const Billing = lazy(() => import('./pages/billing/Billing'));
const ProjectNew = lazy(() => import('./pages/projects/ProjectNew'));
const ProjectDetail = lazy(() => import('./pages/projects/ProjectDetail'));
const VideoList = lazy(() => import('./pages/library/VideoList'));
const VideoDetail = lazy(() => import('./pages/library/VideoDetail'));
const ImportPage = lazy(() => import('./pages/library/ImportPage'));
const DataBoard = lazy(() => import('./pages/library/DataBoard'));
const LaunchFrame = lazy(() => import('./pages/library/LaunchFrame'));
const Suggestions = lazy(() => import('./pages/library/Suggestions'));
const Members = lazy(() => import('./pages/team/Members'));
const TeamFrame = lazy(() => import('./pages/team/TeamFrame'));
const MemberNew = lazy(() => import('./pages/team/MemberNew'));
const Roles = lazy(() => import('./pages/team/Roles'));
const Workload = lazy(() => import('./pages/team/Workload'));

export default function App() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => request<Me>('/auth/me').then((m) => m ?? null),
  });
  const clients = useQuery({
    queryKey: ['clients'],
    queryFn: () => request<Client[]>('/clients'),
    enabled: !!me.data,
  });
  const [active, setActive] = useState(() => localStorage.getItem('shangzhen-client') ?? '');
  const [toast, setToast] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  useEffect(() => {
    const onUnauthorized = () => {
      cache.setQueryData(['me'], null);
    };
    window.addEventListener('unauthorized', onUnauthorized);
    return () => window.removeEventListener('unauthorized', onUnauthorized);
  }, [cache]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  const client = clients.data?.find((c) => c.id === active) ?? clients.data?.[0];
  if (me.isPending) return <Loading />;
  if (!me.data)
    return (
      <Login
        onLogin={() => {
          cache.clear();
          me.refetch();
        }}
      />
    );
  if (clients.isPending) return <Loading />;
  if (clients.error) return <ErrorState error={clients.error} retry={() => clients.refetch()} />;
  const createDialog = creating && (
    <Modal title="新建客户空间" onClose={() => setCreating(false)}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setCreateError('');
          try {
            const c = await post<Client>('/clients', Object.fromEntries(fd));
            await cache.invalidateQueries({ queryKey: ['clients'] });
            setActive(c.id);
            localStorage.setItem('shangzhen-client', c.id);
            setCreating(false);
            navigate('/');
          } catch (err) {
            setCreateError((err as Error).message);
          }
        }}
      >
        <Field label="客户名称">
          <input name="name" required maxLength={100} placeholder="例如：新品牌 · 内容组" />
        </Field>
        <Field label="主营品类">
          <GySelect name="category">
            {categories.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </GySelect>
        </Field>
        {createError && <ErrorState error={new Error(createError)} />}
        <button className="primary" type="submit">
          创建客户空间
        </button>
      </form>
    </Modal>
  );
  if (!client && me.data.canManage === false)
    return (
      <div className="login">
        <section className="login-form">
          <h2>暂无可访问的客户</h2>
          <p>请联系团队管理员，在「团队管理 · 成员与权限」中为你分配客户。</p>
          <button
            onClick={async () => {
              await request('/auth/logout', { method: 'POST' });
              resetCsrf();
              try {
                localStorage.removeItem('shangzhen-client');
              } catch {
                /* 存储不可用时忽略 */
              }
              cache.clear();
              me.refetch();
            }}
          >
            退出登录
          </button>
        </section>
      </div>
    );
  if (!client)
    return (
      <>
        <button onClick={() => setCreating(true)}>创建第一个客户</button>
        {createDialog}
      </>
    );
  return (
    <Workspace.Provider
      value={{
        client,
        username: me.data.username,
        notify: setToast,
        clients: clients.data ?? [],
        switchClient: (id) => {
          setActive(id);
          localStorage.setItem('shangzhen-client', id);
        },
      }}
    >
      <Shell
        client={client}
        clients={clients.data ?? []}
        username={me.data.username}
        displayName={me.data.displayName || me.data.username}
        roleLabel={me.data.roleLabel}
        canCreateClient={me.data.canManage !== false}
        onSwitch={(id) => {
          setActive(id);
          localStorage.setItem('shangzhen-client', id);
          navigate('/');
        }}
        onCreateClient={() => setCreating(true)}
        onLogout={async () => {
          await request('/auth/logout', { method: 'POST' });
          resetCsrf();
          try {
            localStorage.removeItem('shangzhen-client');
          } catch {
            /* 存储不可用时忽略 */
          }
          cache.clear();
          navigate('/');
          me.refetch();
        }}
      >
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/home" element={<Home />} />
            <Route path="/asset-library" element={<AssetLibrary />} />
            <Route path="/create" element={<Dialogue />} />
            <Route path="/launch/*" element={<Navigate to="/library/data/materials" replace />} />
            <Route path="/knowledge" element={<Knowledge />} />
            <Route path="/billing" element={<Billing />} />
            <Route path="/" element={<ProjectList />} />
            <Route path="/p/new" element={<ProjectNew />} />
            <Route path="/p/:id" element={<ProjectDetail />} />
            {/* 旧的交付项目列表（新界面不再露出这一层，地址保留） */}
            <Route path="/campaigns" element={<Legacy page={<Campaigns />} />} />
            <Route path="/projects/:id" element={<Legacy page={<CampaignDetail />} />} />
            <Route path="/projects/:id/remake" element={<Legacy page={<VideoRemake />} />} />
            <Route
              path="/projects/:id/ecommerce"
              element={<Legacy page={<ProjectEcommerceStart />} />}
            />
            <Route path="/content" element={<Legacy page={<ContentHome />} />} />
            <Route path="/gallery" element={<Legacy page={<Gallery />} />} />
            {/* 团队管理：成员与权限、新增成员、角色与权限、工作负荷；以前的分工联系人挪到 /team/contacts */}
            <Route path="/team" element={<Members />} />
            <Route
              path="/team/new"
              element={
                <TeamFrame>
                  <MemberNew />
                </TeamFrame>
              }
            />
            <Route
              path="/team/roles"
              element={
                <TeamFrame>
                  <Roles />
                </TeamFrame>
              }
            />
            <Route
              path="/team/workload"
              element={
                <TeamFrame>
                  <Workload />
                </TeamFrame>
              }
            />
            <Route path="/team/contacts" element={<Legacy page={<Team />} />} />
            <Route path="/studio" element={<Legacy page={<Studio />} />} />
            <Route path="/studio/:id" element={<Legacy page={<Studio />} />} />
            <Route path="/batch" element={<Legacy page={<Batch />} />} />
            <Route path="/queue" element={<Legacy page={<Queue />} />} />
            <Route path="/review" element={<Legacy page={<Queue reviewOnly />} />} />
            <Route path="/products" element={<ProductList />} />
            <Route path="/products/new" element={<ProductNew />} />
            <Route
              path="/products/:id"
              element={
                <DetailFrame>
                  <ProductDetail />
                </DetailFrame>
              }
            />
            <Route
              path="/products/:id/review"
              element={
                <DetailFrame>
                  <ProductReview />
                </DetailFrame>
              }
            />
            {/* 资产库：项目出好的成片；数据组 = 投流看板（素材 / 商品 / 账户 / 效果对比）、数据导入、投放建议（含素材衰退） */}
            <Route path="/library" element={<VideoList />} />
            <Route
              path="/library/data"
              element={<Navigate to="/library/data/materials" replace />}
            />
            <Route
              path="/library/data/materials"
              element={
                <LaunchFrame>
                  <DataBoard tab="materials" />
                </LaunchFrame>
              }
            />
            <Route
              path="/library/data/products"
              element={
                <LaunchFrame>
                  <DataBoard tab="products" />
                </LaunchFrame>
              }
            />
            <Route
              path="/library/data/accounts"
              element={
                <LaunchFrame>
                  <DataBoard tab="accounts" />
                </LaunchFrame>
              }
            />
            <Route
              path="/library/data/win"
              element={
                <LaunchFrame>
                  <DataBoard tab="win" />
                </LaunchFrame>
              }
            />
            <Route
              path="/library/data/import"
              element={
                <LaunchFrame>
                  <ImportPage />
                </LaunchFrame>
              }
            />
            <Route
              path="/library/data/suggestions"
              element={
                <LaunchFrame>
                  <Suggestions />
                </LaunchFrame>
              }
            />
            {/* 以前的地址：跳到新位置（带上查询参数） */}
            <Route path="/library/import" element={<Moved to="/library/data/import" />} />
            <Route path="/library/win" element={<Moved to="/library/data/win" />} />
            <Route
              path="/library/tired"
              element={<Moved to="/library/data/suggestions" extra="tab=tired" />}
            />
            <Route path="/library/:id" element={<VideoDetail />} />
            <Route path="/assets" element={<Legacy page={<Assets key="assets" />} />} />
            <Route
              path="/models"
              element={<Legacy page={<Assets key="models" kind="MODEL" />} />}
            />
            <Route
              path="/wardrobe"
              element={<Legacy page={<Assets key="wardrobe" kind="GARMENT" />} />}
            />
            <Route
              path="/voices"
              element={<Legacy page={<Assets key="voices" kind="VOICE" />} />}
            />
            <Route path="/references" element={<ReferenceList />} />
            <Route
              path="/references/:id"
              element={
                <DetailFrame>
                  <ReferenceDetail />
                </DetailFrame>
              }
            />
            {/* 旧的参考片拆解页地址，跳到新的参考视频库 */}
            <Route path="/reference" element={<Navigate to="/references" replace />} />
            <Route path="/analytics" element={<Legacy page={<Analytics />} />} />
            <Route path="/presets" element={<Legacy page={<Presets />} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Shell>
      {toast && (
        <div className="gy-toast gy-new" role="status">
          {toast}
        </div>
      )}
      {createDialog}
    </Workspace.Provider>
  );
}
/** 旧地址跳到新位置，保留查询参数 */
function Moved({ to, extra }: { to: string; extra?: string }) {
  const { search } = useLocation();
  const q = [search.replace(/^\?/, ''), extra].filter(Boolean).join('&');
  return <Navigate to={q ? `${to}?${q}` : to} replace />;
}
