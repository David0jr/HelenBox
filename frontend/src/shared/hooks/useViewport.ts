import { useState, useEffect } from 'react';

export interface ViewportInfo {
  width: number;
  isMobile: boolean;   // < 768px (Telefones)
  isTablet: boolean;   // 768px - 1023px (Tablets)
  isDesktop: boolean;  // >= 1024px (Computador / Admin)
  isCompact: boolean;  // < 1024px (Mobile ou Tablet)
}

const getViewport = (): ViewportInfo => {
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  return {
    width,
    isMobile: width < 768,
    isTablet: width >= 768 && width < 1024,
    isDesktop: width >= 1024,
    isCompact: width < 1024,
  };
};

export const useViewport = (): ViewportInfo => {
  const [viewport, setViewport] = useState<ViewportInfo>(getViewport);

  useEffect(() => {
    const handleResize = () => setViewport(getViewport());
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  return viewport;
};
