import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, post, request, resetCsrf } from './api';
import { ErrorState, Field, Loading, Modal, Workspace } from './components/UI';
import { categories, type Client } from './types';
import type { Me } from './pages/team/data';
import Shell from './features/shell/Shell';
import Home from './features/home/Home';
import Login from './features/login/Login';
import Placeholder from './features/shell/Placeholder';
import Assets from './pages/Assets';
import VideoList from './pages/library/VideoList';
import AssetsPage from './features/assets/AssetsPage';
import VideoDetail from './pages/library/VideoDetail';
import ProductList from './pages/products/ProductList';
import ProductNew from './pages/products/ProductNew';
import ProductDetail from './pages/products/ProductDetail';
import ProductReview from './pages/products/ProductReview';
import ReferenceList from './pages/references/ReferenceList';
import ReferenceDetail from './pages/references/ReferenceDetail';
import ProjectList from './features/home/ProjectList';
import ProjectNew from './pages/projects/ProjectNew';
import ProjectDetail from './pages/projects/ProjectDetail';
import Members from './pages/team/Members';
import MemberNew from './pages/team/MemberNew';
import Roles from './pages/team/Roles';
import Workload from './pages/team/Workload';
import { Gallery } from './pages/Content';
import Studio from './pages/Studio';
import Queue from './pages/Queue';
import Batch from './pages/Batch';
import Presets from './pages/Presets';
import Analytics from './pages/Analytics';
import ImportPage from './pages/library/ImportPage';
import DataBoard from './pages/library/DataBoard';
import Suggestions from './pages/library/Suggestions';

export default function App() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: () => request<Me>('/auth/me') });
  const clients = useQuery({ queryKey: ['clients'], queryFn: () => request<Client[]>('/clients'), enabled: !!me.data });
  const [active, setActive] = useState(() => localStorage.getItem('guangyingyun-client') ?? '');
  const [toast, setToast] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  useEffect(() => {
    const onUnauthorized = () => cache.setQueryData(['me'], null);
    window.addEventListener('unauthorized', onUnauthorized);
    return () => window.removeEventListener('unauthorized', onUnauthorized);
  }, [cache]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  if (me.isPending) return <Loading />;
  if (me.error && (!(me.error instanceof ApiError) || me.error.status !== 401)) return <ErrorState error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Login onLogin={() => { cache.clear(); me.refetch(); navigate('/'); }} />;
  if (clients.isPending) return <Loading />;
  if (clients.error) return <ErrorState error={clients.error} retry={() => clients.refetch()} />;
  const client = clients.data?.find((item) => item.id === active) ?? clients.data?.[0];
  const logout = async () => {
    await request('/auth/logout', { method: 'POST' });
    resetCsrf();
    cache.clear();
    navigate('/login');
    me.refetch();
  };
  const createDialog = creating && (
    <Modal title="新建品牌方" onClose={() => setCreating(false)}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        setCreateError('');
        try {
          const created = await post<Client>('/clients', Object.fromEntries(new FormData(event.currentTarget)));
          await cache.invalidateQueries({ queryKey: ['clients'] });
          setActive(created.id);
          localStorage.setItem('guangyingyun-client', created.id);
          setCreating(false);
          navigate('/');
        } catch (error) { setCreateError((error as Error).message); }
      }}>
        <Field label="品牌方名称"><input name="name" required maxLength={100} /></Field>
        <Field label="主营品类"><select name="category">{categories.map((category) => <option key={category}>{category}</option>)}</select></Field>
        {createError && <ErrorState error={new Error(createError)} />}
        <button className="primary" type="submit">创建品牌方</button>
      </form>
    </Modal>
  );
  if (!client) return <div className="f1-no-client"><h1>暂无品牌方</h1><p>请联系团队管理员分配品牌方</p>{me.data.canManage !== false && <button onClick={() => setCreating(true)}>新建品牌方</button>}<button onClick={logout}>退出登录</button>{createDialog}</div>;
  const switchClient = (id: string) => {
    setActive(id);
    localStorage.setItem('guangyingyun-client', id);
    navigate('/');
  };
  return (
    <Workspace.Provider value={{ client, username: me.data.username, notify: setToast, clients: clients.data ?? [], switchClient }}>
      <Shell client={client} clients={clients.data ?? []} displayName={me.data.displayName || me.data.username} canCreateClient={me.data.canManage !== false} onSwitch={switchClient} onCreateClient={() => setCreating(true)} onLogout={logout}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/create/:mode" element={<Placeholder title="创作流程" description="创作流程正在建设中" />} />
          <Route path="/creations/:id" element={<Placeholder title="创作详情" description="创作详情正在建设中" />} />
          <Route path="/projects/:id" element={<Placeholder title="项目详情" description="项目详情正在建设中" />} />
          <Route path="/projects" element={<ProjectList />} />
          <Route path="/p/new" element={<ProjectNew />} />
          <Route path="/p/:id" element={<ProjectDetail />} />
          <Route path="/assets" element={<AssetsPage />} />
          <Route path="/library" element={<VideoList />} />
          <Route path="/library/data" element={<Navigate to="/library/data/materials" replace />} />
          <Route path="/library/data/materials" element={<DataBoard tab="materials" />} />
          <Route path="/library/data/products" element={<DataBoard tab="products" />} />
          <Route path="/library/data/accounts" element={<DataBoard tab="accounts" />} />
          <Route path="/library/data/win" element={<DataBoard tab="win" />} />
          <Route path="/library/data/import" element={<ImportPage />} />
          <Route path="/library/data/suggestions" element={<Suggestions />} />
          <Route path="/library/:id" element={<VideoDetail />} />
          <Route path="/materials" element={<div className="gy-legacy"><Assets /></div>} />
          <Route path="/models" element={<div className="gy-legacy"><Assets kind="MODEL" /></div>} />
          <Route path="/wardrobe" element={<div className="gy-legacy"><Assets kind="GARMENT" /></div>} />
          <Route path="/voices" element={<div className="gy-legacy"><Assets kind="VOICE" /></div>} />
          <Route path="/products" element={<ProductList />} />
          <Route path="/products/new" element={<ProductNew />} />
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/products/:id/review" element={<ProductReview />} />
          <Route path="/references" element={<ReferenceList />} />
          <Route path="/references/:id" element={<ReferenceDetail />} />
          <Route path="/ads" element={<Placeholder title="投放台" description="投放数据与复盘功能后续开放" />} />
          <Route path="/knowledge" element={<Placeholder title="知识库" description="品牌知识与平台规则功能后续开放" />} />
          <Route path="/settings" element={<Placeholder title="设置" description="品牌方与用量设置正在建设中" />} />
          <Route path="/settings/team" element={<Members />} />
          <Route path="/team" element={<Members />} />
          <Route path="/team/new" element={<MemberNew />} />
          <Route path="/team/roles" element={<Roles />} />
          <Route path="/team/workload" element={<Workload />} />
          <Route path="/gallery" element={<div className="gy-legacy"><Gallery /></div>} />
          <Route path="/studio" element={<div className="gy-legacy"><Studio /></div>} />
          <Route path="/studio/:id" element={<div className="gy-legacy"><Studio /></div>} />
          <Route path="/queue" element={<div className="gy-legacy"><Queue /></div>} />
          <Route path="/review" element={<div className="gy-legacy"><Queue reviewOnly /></div>} />
          <Route path="/batch" element={<div className="gy-legacy"><Batch /></div>} />
          <Route path="/presets" element={<div className="gy-legacy"><Presets /></div>} />
          <Route path="/analytics" element={<div className="gy-legacy"><Analytics /></div>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
      {toast && <div className="gy-toast gy-new" role="status">{toast}</div>}
      {createDialog}
    </Workspace.Provider>
  );
}
