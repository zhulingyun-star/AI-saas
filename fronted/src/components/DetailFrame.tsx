import type { ReactNode } from 'react';

/**
 * 详情页新框架（dz）：无侧栏的内容页容器，用于商品/参考片等详情页迁入 DZ_PAGES。
 * 页面自带返回链（gy-backlink），内容区与栏目页同间距、极光透出。
 */
export default function DetailFrame({ children }: { children: ReactNode }) {
  return (
    <section className="dz-view view-detail">
      <div className="detail-wrap">{children}</div>
    </section>
  );
}
