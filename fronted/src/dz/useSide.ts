import { useState } from 'react';

/** 稿里左栏顶上的「收起 / 固定」：收起状态按页面分别记在浏览器里 */
export function useSideCollapse(key: string) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(`dz-side-${key}`) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(`dz-side-${key}`, next ? '1' : '0');
    } catch {
      /* 浏览器不让存也没关系 */
    }
  };
  return [collapsed, toggle] as const;
}
