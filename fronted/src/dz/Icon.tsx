import { ICONS } from './icons';

export type IconName = keyof typeof ICONS;

/** 设计稿图标：<I n="plus" /> 默认 16px，size="sm" 14px，"xs" 12px。 */
export function I({ n, size, className }: { n: IconName; size?: 'sm' | 'xs'; className?: string }) {
  return (
    <svg
      className={`ic${size ? ' ic-' + size : ''}${className ? ' ' + className : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[n] }}
    />
  );
}
