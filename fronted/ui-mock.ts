import type { Plugin } from 'vite';

/**
 * 只给界面设计预览用：`npx vite --mode uimock`（或 UI_MOCK=1） 时，不连后端，/api 返回一份假的登录用户和客户。
 * 正常开发和打包都不会加载它。
 */
export default function uiMock(): Plugin {
  const me = { username: 'admin', displayName: '胡思宇', roleLabel: '管理员', canManage: true };
  const clients = [
    { id: 'c1', name: '轻羽·服饰内容组', category: '服饰', createdAt: '2026-11-01T00:00:00Z' },
    { id: 'c2', name: '露米·美妆内容组', category: '美妆', createdAt: '2026-11-01T00:00:00Z' },
  ];
  return {
    name: 'ui-mock',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api', (req, res) => {
        const url = (req.url ?? '').split('?')[0];
        let body: unknown = [];
        if (url === '/auth/me' && (req.headers.referer ?? '').includes('loggedout')) {
          res.statusCode = 401;
          res.end('{}');
          return;
        }
        if (url === '/auth/me') body = me;
        else if (url === '/auth/csrf') body = { token: 'mock', headerName: 'X-CSRF-TOKEN' };
        else if (url === '/clients') body = clients;
        else if (url.endsWith('/project-library')) body = { folders: [], projects: [] };
        else if (url.endsWith('/metrics')) body = { rows: [] };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      });
    },
  };
}
