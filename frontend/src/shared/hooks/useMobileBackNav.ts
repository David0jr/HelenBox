import { useEffect, useCallback } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

// Session navigation stack synced 1:1 with React Router PUSH / POP / REPLACE
const navStack: string[] = [];

const MENU_CHILD_PREFIXES = [
  '/mapa-galpao',
  '/realocar-carga',
  '/invoices-cn',
  '/movimentacoes',
  '/permissoes',
  '/auditoria',
  '/configuracoes',
];

const getParentFallbackRoute = (pathname: string): string => {
  if (pathname.startsWith('/produtos/')) return '/produtos';
  if (pathname.startsWith('/invoices-cn/')) return '/invoices-cn';
  if (pathname.startsWith('/bipagem-picking') || pathname.startsWith('/picking')) return '/pedidos';
  if (MENU_CHILD_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return '/menu';
  return '/dashboard';
};

export const useMobileBackNav = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const fullPath = `${location.pathname}${location.search}`;

  useEffect(() => {
    if (navigationType === 'POP') {
      const idx = navStack.lastIndexOf(fullPath);
      if (idx !== -1) {
        navStack.length = idx + 1;
      } else {
        navStack.push(fullPath);
      }
      return;
    }

    if (navigationType === 'REPLACE') {
      if (navStack.length > 0) {
        navStack[navStack.length - 1] = fullPath;
      } else {
        navStack.push(fullPath);
      }
      return;
    }

    // PUSH
    if (navStack.length === 0 || navStack[navStack.length - 1] !== fullPath) {
      navStack.push(fullPath);
      if (navStack.length > 60) {
        navStack.shift();
      }
    }
  }, [fullPath, navigationType]);

  const isRootDashboard =
    location.pathname === '/dashboard' ||
    location.pathname === '/' ||
    location.pathname === '/visao-geral';

  const canGoBack = !isRootDashboard || navStack.length > 1;

  const goBack = useCallback(() => {
    if (navStack.length > 1) {
      navigate(-1);
      return;
    }
    const fallback = getParentFallbackRoute(location.pathname);
    navigate(fallback, { replace: true });
  }, [location.pathname, navigate]);

  return { canGoBack, isRootDashboard, goBack };
};
