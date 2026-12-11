/**
 * Decides what to show: the login screen, the shop app (logged in or demo) or the admin dashboard (/admin).
 * For a logged-in shop the khata is loaded from the server into the browser cache before the app starts,
 * and the app then saves changes back (see useShopSync in App.tsx).
 */
import React, { useCallback, useEffect, useState } from 'react';
const loadApp = () => import('./App');
const App = React.lazy(loadApp);
const AdminApp = React.lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })));
import { LoginScreen } from './components/auth/LoginScreen';
const StatementPage = React.lazy(() => import('./components/statement/StatementPage').then((m) => ({ default: m.StatementPage })));
const BillPage = React.lazy(() => import('./components/bills/BillPage').then((m) => ({ default: m.BillPage })));
const PayPage = React.lazy(() => import('./components/statement/PayPage').then((m) => ({ default: m.PayPage })));
const JoinPage = React.lazy(() => import('./components/join/JoinPage').then((m) => ({ default: m.JoinPage })));
const LegalPage = React.lazy(() => import('./components/legal/LegalPage').then((m) => ({ default: m.LegalPage })));
import { account, ApiError, Me, PublicShop } from './services/account';
import { clearLocalData, hasUnsynced, LAST_SHOP_KEY, localOwner, readLocalData, setLocalOwner, writeLocalData } from './lib/storage';
import { initialProducts, initialShopProfile } from './utils/seedData';
import { isBusinessType, preloginLang, SIGNUP_BUSINESS_KEY, starterCatalog } from './lib/business';
import { pick } from './lib/i18n';
import { computeAccess } from './lib/access';
const PremiumScreen = React.lazy(() => import('./components/premium/PremiumScreen').then((m) => ({ default: m.PremiumScreen })));
import { syncHold } from './hooks/useShopSync';
import type { LocalShopData } from './lib/storage';

/** Business type picked during signup on this phone (read once for the new account's first load). */
function takeSignupBusiness() {
  try {
    const v = localStorage.getItem(SIGNUP_BUSINESS_KEY);
    localStorage.removeItem(SIGNUP_BUSINESS_KEY);
    return isBusinessType(v) ? v : 'kirana';
  } catch {
    return 'kirana';
  }
}

type View =
  | { kind: 'loading' }
  | { kind: 'login'; signupAllowed: boolean; apiError: string | null }
  | { kind: 'demo' }
  | { kind: 'shop'; shop: PublicShop }
  | { kind: 'locked'; shop: PublicShop }
  | { kind: 'admin' };

const DEMO_FLAG = 'ds_demo';
const isAdminPath = () => window.location.pathname.startsWith('/admin');

/** Empty khata for a brand-new shop account (the catalog starts with common items, status unknown). */
function freshShopData(shop: PublicShop) {
  const businessType = takeSignupBusiness();
  const lang = preloginLang();
  return {
    profile: {
      ...initialShopProfile,
      id: shop.id,
      name: shop.name,
      owner: shop.owner,
      owner_phone: shop.phone,
      upi_id: shop.upi_id,
      created_at: shop.created_at,
      consent_accepted: false,
      address: '',
      business_type: businessType,
      language: lang,
      reminder_settings: { ...initialShopProfile.reminder_settings, language: lang },
    },
    customers: [],
    transactions: [],
    reminders: [],
    catalog: starterCatalog(businessType, shop.id, initialProducts),
    scans: [],
    reorder: [],
  };
}

type Prefetched = { data: LocalShopData | null } | undefined;

/**
 * Put the shop's server copy into the browser cache (using data already fetched when given).
 * Returns true when what is on this phone changed, so an app already open from the cache re-opens.
 */
async function hydrateShop(shop: PublicShop, pre?: Prefetched): Promise<boolean> {
  // Offline queue / edits made while the server copy was loading: this phone's changes win and upload next.
  if (localOwner() === shop.id && hasUnsynced() && readLocalData()) {
    rememberShop(shop);
    return false;
  }
  const data = pre ? pre.data : (await account.loadData()).data;
  const before = localOwner() === shop.id ? JSON.stringify(readLocalData()) : null;
  if (data) {
    writeLocalData(data);
  } else if (!(localOwner() === shop.id && readLocalData())) {
    clearLocalData();
    writeLocalData(freshShopData(shop));
  }
  setLocalOwner(shop.id);
  rememberShop(shop);
  return before !== JSON.stringify(readLocalData());
}

const demoFlag = () => {
  try {
    return sessionStorage.getItem(DEMO_FLAG) === '1';
  } catch {
    return false;
  }
};

/** Shown for the moment the app needs before its first screen: just the background, no text. */
const Blank = () => <div className="min-h-screen bg-canvas" aria-busy="true" />;

function rememberShop(shop: PublicShop) {
  try {
    localStorage.setItem(LAST_SHOP_KEY, JSON.stringify(shop));
  } catch {
    // ignore
  }
}

/** The shop this phone was last logged in as, if its khata is cached here (for opening without signal). */
function cachedShop(): PublicShop | null {
  try {
    const shop = JSON.parse(localStorage.getItem(LAST_SHOP_KEY) ?? 'null') as PublicShop | null;
    return shop && localOwner() === shop.id && readLocalData() ? shop : null;
  } catch {
    return null;
  }
}

/**
 * Trial over without premium: the whole app is locked behind the Premium screen (data stays safe on the server).
 * The server decides; offline, the cached dates are re-checked against today's clock.
 */
function isLocked(shop: PublicShop): boolean {
  const access = shop.access ?? computeAccess({ status: shop.status, created_at: shop.created_at, trial_ends_at: shop.trial_ends_at, premium_until: shop.premium_until });
  if (!shop.access) return !access.allowed;
  // A cached copy can be stale: re-check its dates against today's clock.
  return !shop.access.allowed || !computeAccess({ status: shop.status, created_at: shop.created_at, trial_ends_at: shop.access.trial_ends_at, premium_until: shop.access.premium_until }).allowed;
}

export default function Root() {
  return (
    <React.Suspense fallback={<Blank />}>
      <RootRoutes />
    </React.Suspense>
  );
}

function RootRoutes() {
  // Customer statement links (/s/<token>) open without any login.
  const statementMatch = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)\/?$/);
  if (statementMatch) return <StatementPage token={statementMatch[1]} />;
  const billMatch = window.location.pathname.match(/^\/b\/([A-Za-z0-9_-]+)\/?$/);
  if (billMatch) return <BillPage token={billMatch[1]} />;
  const payMatch = window.location.pathname.match(/^\/p\/([A-Za-z0-9_-]+)\/?$/);
  if (payMatch) return <PayPage token={payMatch[1]} />;
  const joinMatch = window.location.pathname.match(/^\/j\/([A-Za-z0-9_-]+)\/?$/);
  if (joinMatch) return <JoinPage token={joinMatch[1]} />;
  if (/^\/privacy\/?$/.test(window.location.pathname)) return <LegalPage kind="privacy" />;
  if (/^\/terms\/?$/.test(window.location.pathname)) return <LegalPage kind="terms" />;
  return <ShopRoot />;
}

function ShopRoot() {
  // Opened before on this phone: show the cached khata at once (no loading screen); the server copy follows.
  const [view, setView] = useState<View>(() => {
    const cached = isAdminPath() ? null : cachedShop();
    if (cached && !demoFlag()) {
      syncHold.on = true;
      if (isLocked(cached)) return { kind: 'locked', shop: cached };
      return { kind: 'shop', shop: cached };
    }
    return { kind: 'loading' };
  });
  const [appKey, setAppKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    // Start downloading the app while the login check runs.
    if (!isAdminPath()) void loadApp().catch(() => undefined);
  }, []);

  const enterDemo = useCallback(() => {
    if (localOwner() !== 'demo') {
      clearLocalData();
      setLocalOwner('demo');
    }
    try {
      sessionStorage.setItem(DEMO_FLAG, '1');
    } catch {
      // ignore
    }
    setView({ kind: 'demo' });
  }, []);

  const handleMe = useCallback(
    async (me: Me, pre?: Prefetched) => {
      if (me.role === 'admin') {
        syncHold.on = false;
        if (!isAdminPath()) window.history.replaceState(null, '', '/admin');
        setView({ kind: 'admin' });
        return;
      }
      if (me.role === 'shop') {
        if (isAdminPath()) window.history.replaceState(null, '', '/');
        try {
          const changed = await hydrateShop(me.shop, pre);
          try {
            sessionStorage.removeItem(DEMO_FLAG);
          } catch {
            // ignore
          }
          // Already showing this shop from the cache: re-open only if the server copy was different.
          if (changed) setAppKey((k) => k + 1);
          setView({ kind: isLocked(me.shop) ? 'locked' : 'shop', shop: me.shop });
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : pick(preloginLang(), 'Data load nahi hua', 'Could not load your data', 'डेटा लोड नहीं हुआ'));
          setView({ kind: 'login', signupAllowed: true, apiError: null });
        } finally {
          syncHold.on = false;
        }
        return;
      }
      syncHold.on = false;
      if (demoFlag() && !isAdminPath()) return enterDemo();
      setView({ kind: 'login', signupAllowed: me.signupAllowed !== false, apiError: null });
    },
    [enterDemo],
  );

  useEffect(() => {
    // Ask "who am I" and fetch the khata at the same time: one wait instead of two.
    const dataReq = isAdminPath() ? null : account.loadData().then((r) => ({ data: r.data }), () => undefined);
    account
      .me()
      .then(async (me) => handleMe(me, me.role === 'shop' && dataReq ? await dataReq : undefined))
      .catch((err) => {
        syncHold.on = false;
        // No signal but this phone has the shop's khata: open it offline; changes upload later.
        const offlineShop = err instanceof ApiError && err.status === 0 ? cachedShop() : null;
        if (offlineShop && !isAdminPath()) {
          setView({ kind: isLocked(offlineShop) ? 'locked' : 'shop', shop: offlineShop });
          return;
        }
        const msg =
          err instanceof ApiError && err.status !== 401
            ? pick(
                preloginLang(),
                'Server se connect nahi ho paya, isliye login abhi kaam nahi karega. Thodi der baad koshish karein.',
                'Could not reach the server, so login will not work right now. Please try again in a while.',
                'सर्वर से कनेक्ट नहीं हो पाया, इसलिए लॉगिन अभी काम नहीं करेगा। थोड़ी देर बाद कोशिश करें।',
              )
            : null;
        setView({ kind: 'login', signupAllowed: true, apiError: msg });
      });
  }, [handleMe]);

  const logout = useCallback(async () => {
    try {
      await account.logout();
    } catch {
      // ignore: the cookie may already be gone
    }
    clearLocalData();
    try {
      sessionStorage.removeItem(DEMO_FLAG);
    } catch {
      // ignore
    }
    window.location.href = isAdminPath() ? '/admin' : '/';
  }, []);

  if (view.kind === 'loading') return <Blank />;
  if (view.kind === 'admin') return <React.Suspense fallback={<Blank />}><AdminApp onLogout={logout} /></React.Suspense>;
  if (view.kind === 'login') {
    return (
      <LoginScreen
        variant={isAdminPath() ? 'admin' : 'shop'}
        signupAllowed={view.signupAllowed}
        apiError={view.apiError ?? loadError}
        onLoggedIn={handleMe}
      />
    );
  }
  if (view.kind === 'demo') return <React.Suspense fallback={<Blank />}><App mode="demo" onLogout={logout} /></React.Suspense>;
  if (view.kind === 'locked') return <PremiumScreen shop={view.shop} lang={readLocalData()?.profile?.language ?? preloginLang()} onLogout={logout} />;
  return (
    <React.Suspense fallback={<Blank />}>
      <App key={`${view.shop.id}:${appKey}`} mode="shop" shop={view.shop} onLogout={logout} />
    </React.Suspense>
  );
}
