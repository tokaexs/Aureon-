import { useEffect, useState } from 'react';

export const SIDEBAR_COLLAPSED_WIDTH = 68;
export const SIDEBAR_EXPANDED_WIDTH_MD = 220;
export const SIDEBAR_EXPANDED_WIDTH_XL = 240;
export const SIDEBAR_GUTTER = 14;

export function useSidebarMetrics(sidebarCollapsed: boolean) {
  const [isMd, setIsMd] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 768px)').matches
  );
  const [isXl, setIsXl] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1280px)').matches
  );

  useEffect(() => {
    const mdMedia = window.matchMedia('(min-width: 768px)');
    const xlMedia = window.matchMedia('(min-width: 1280px)');
    const updateMd = () => setIsMd(mdMedia.matches);
    const updateXl = () => setIsXl(xlMedia.matches);
    mdMedia.addEventListener('change', updateMd);
    xlMedia.addEventListener('change', updateXl);
    return () => {
      mdMedia.removeEventListener('change', updateMd);
      xlMedia.removeEventListener('change', updateXl);
    };
  }, []);

  const expandedWidth = isXl ? SIDEBAR_EXPANDED_WIDTH_XL : SIDEBAR_EXPANDED_WIDTH_MD;
  const sidebarWidth = sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : expandedWidth;

  return { isMd, isXl, expandedWidth, sidebarWidth };
}
