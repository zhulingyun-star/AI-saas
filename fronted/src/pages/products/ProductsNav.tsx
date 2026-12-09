import { useWorkspace } from '../../components/UI';
import { DzFolderGroup } from '../../gy/folders';
import { I } from '../../dz/Icon';
import { folderScope, needsReview, useLibrary, useRefreshLibrary } from './data';

/** 商品库左栏（设计稿 .gnav）：商品导航文件夹 + 待处理。商品列表和新建商品共用。 */
export default function ProductsNav({
  current,
  onSelect,
}: {
  current: string;
  onSelect: (folder: string) => void;
}) {
  const { client } = useWorkspace();
  const { folders, products } = useLibrary();
  const refresh = useRefreshLibrary();
  const pending = products.filter(needsReview).length;
  return (
    <aside className="gnav">
      <nav aria-label="商品文件夹" className="gnav-nav">
        <DzFolderGroup
          variant="gnav"
          title="商品导航"
          folders={folders}
          current={current}
          onSelect={onSelect}
          all={{ label: '全部商品', icon: 'box', count: products.length }}
          count={(id) => {
            const sc = folderScope(folders, id);
            return products.filter((p) => p.folderId && sc.has(p.folderId)).length;
          }}
          unfiled={products.filter((p) => !p.folderId).length}
          endpoint={`/clients/${client.id}/product-folders`}
          onChanged={refresh}
        />
        <div className="gnav-divider" />
        <p className="gnav-label">待处理</p>
        <button
          type="button"
          className={`gnav-item${current === 'pending' ? ' is-active' : ''}`}
          aria-current={current === 'pending' ? 'true' : undefined}
          title="分析待核对"
          onClick={() => onSelect('pending')}
        >
          <I n="file-check" size="sm" />
          <span className="lbl">分析待核对</span>
          <span className={`cnt num${pending ? ' is-warn' : ''}`}>{pending}</span>
        </button>
      </nav>
    </aside>
  );
}
