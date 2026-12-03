import { useLayoutEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Btn } from './ui';

const listScroll = new Map<string, number>();

/** Keep list state in the URL and return to the same history entry. */
export function useListNavigation(ready: boolean) {
  const { key, pathname, search, state } = useLocation();
  const restoreKey =
    typeof state?.restoreWorkbenchScroll === 'string' ? state.restoreWorkbenchScroll : key;
  useLayoutEffect(() => {
    if (ready && listScroll.has(restoreKey)) window.scrollTo(0, listScroll.get(restoreKey)!);
  }, [restoreKey, ready]);
  return {
    state: { fromWorkbenchList: pathname, workbenchListSearch: search, workbenchListKey: key },
    remember() {
      listScroll.delete(key);
      listScroll.set(key, window.scrollY);
      if (listScroll.size > 50) listScroll.delete(listScroll.keys().next().value!);
    },
  };
}

export function useListBack(list: string, multiStep = false) {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const fromList = state?.fromWorkbenchList === list;
  useLayoutEffect(() => {
    if (fromList) window.scrollTo(0, 0);
  }, [pathname, fromList]);
  return () => {
    if (!fromList) navigate(list);
    else if (!multiStep) navigate(-1);
    else
      navigate(
        { pathname: list, search: state.workbenchListSearch },
        { state: { restoreWorkbenchScroll: state.workbenchListKey }, replace: true },
      );
  };
}

export function useListPage<T>(rows: T[], size: number) {
  const [params, setParams] = useSearchParams();
  const value = Number(params.get('page'));
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pages, Number.isSafeInteger(value) && value > 0 ? value : 1);
  const start = (page - 1) * size;
  return {
    rows: rows.slice(start, start + size),
    count: rows.length,
    page,
    pages,
    start,
    end: Math.min(start + size, rows.length),
    go(nextPage: number) {
      if (nextPage < 1 || nextPage > pages || nextPage === page) return;
      const next = new URLSearchParams(params);
      if (nextPage === 1) next.delete('page');
      else next.set('page', String(nextPage));
      setParams(next);
      window.scrollTo(0, 0);
    },
  };
}

export function ListPages({
  page,
  pages,
  count,
  start,
  end,
  go,
}: Omit<ReturnType<typeof useListPage>, 'rows'>) {
  if (pages < 2) return null;
  const numbers = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((number) => number > 0 && number <= pages)
    .sort((a, b) => a - b);
  return (
    <nav className="gy-list-pages" aria-label="分页">
      <span>
        共 {count} 条 · {start + 1}–{end} 条
      </span>
      <div>
        <Btn size="xs" disabled={page === 1} onClick={() => go(page - 1)}>
          上一页
        </Btn>
        {numbers.map((number, index) => (
          <span key={number}>
            {index > 0 && number - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
            <Btn
              size="xs"
              aria-label={`第 ${number} 页`}
              aria-current={page === number ? 'page' : undefined}
              variant={page === number ? 'primary' : 'secondary'}
              onClick={() => go(number)}
            >
              {number}
            </Btn>
          </span>
        ))}
        <Btn size="xs" disabled={page === pages} onClick={() => go(page + 1)}>
          下一页
        </Btn>
      </div>
    </nav>
  );
}
