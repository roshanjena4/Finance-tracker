import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { handleBackInOverlay } from '@/app/back-stack';
import { TABS } from '@/constants/navigation';

export type BackAction = 'overlay' | 'history' | 'home' | 'exit';

/** Decides what Android back does (UI_DESIGN_GUIDELINES §19). Pure, so it can be tested. */
export function decideBackAction(pathname: string, overlayOpen: boolean, canGoBack: boolean): BackAction {
  if (overlayOpen) return 'overlay';
  if (pathname === '/') return 'exit';
  const isTabRoot = TABS.some((tab) => tab.path === pathname);
  if (isTabRoot) return 'home';
  return canGoBack ? 'history' : 'home';
}

/** Wires the hardware back button on Android. Does nothing in a browser. */
export function useAndroidBackButton(): void {
  const navigate = useNavigate();
  const location = useLocation();
  const pathRef = useRef(location.pathname);
  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = App.addListener('backButton', ({ canGoBack }) => {
      if (handleBackInOverlay()) return;
      const action = decideBackAction(pathRef.current, false, canGoBack);
      if (action === 'history') void navigate(-1);
      else if (action === 'home') void navigate('/', { replace: true });
      else if (action === 'exit') void App.exitApp();
    });
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, [navigate]);
}
