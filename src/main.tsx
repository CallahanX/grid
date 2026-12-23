import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { Component, lazy, StrictMode, Suspense, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes, useLocation } from 'react-router';
import { AppProvider } from './app.tsx';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { configured } from './lib/supabase.ts';
import { ExhibitPage } from './pages/Exhibit.tsx';
import { Exhibits } from './pages/Exhibits.tsx';
import { Home } from './pages/Home.tsx';
import { DuelPage } from './pages/DuelPage.tsx';
import { Rankings } from './pages/Rankings.tsx';

const Login = lazy(() => import('./pages/Login.tsx'));
const Garage = lazy(() => import('./pages/Garage.tsx'));
const PublicGarage = lazy(() => import('./pages/PublicGarage.tsx'));
const Submit = lazy(() => import('./pages/Submit.tsx'));
const Admin = lazy(() => import('./pages/Admin.tsx'));
const Legal = lazy(() => import('./pages/Legal.tsx'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  return null;
}

/** Beklenmeyen hatada boş ekran yerine çıkış yolu gösterir. */
class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() {
    return this.state.broken ? <main className="wrap narrow stack"><h1>Bir şey ters gitti</h1><p>Sayfayı yenilemek çoğu zaman yeter.</p><button className="btn self" onClick={() => location.reload()}>Yenile</button></main> : this.props.children;
  }
}

const NotReady = () => (
  <main className="wrap narrow stack"><h1>GRID çok yakında açılıyor</h1><p>Site yayında ama veritabanı bağlantısı henüz yapılmadı. Kurulum adımları depodaki README dosyasında.</p></main>
);
const NotFound = () => <div className="wrap narrow stack"><h1>Böyle bir sayfa yok</h1><a className="link" href="#/">Ana sayfaya dön</a></div>;

createRoot(document.getElementById('root')!).render(
  <StrictMode><Guard>
    {!configured ? <NotReady /> : (
      <AppProvider>
        <HashRouter>
          <ScrollTop />
          <Layout>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/sergiler" element={<Exhibits />} />
                <Route path="/sergi/:id" element={<ExhibitPage />} />
                <Route path="/kafa-kafaya" element={<DuelPage />} />
                <Route path="/siralama" element={<Rankings />} />
                <Route path="/giris" element={<Login />} />
                <Route path="/garajim" element={<Garage />} />
                <Route path="/garaj/:username" element={<PublicGarage />} />
                <Route path="/sergi-ac" element={<Submit key="yeni" />} />
                <Route path="/sergi-duzenle/:id" element={<Submit key="duzenle" />} />
                <Route path="/yonetim" element={<Admin />} />
                <Route path="/kurallar" element={<Legal page="kurallar" />} />
                <Route path="/gizlilik" element={<Legal page="gizlilik" />} />
                <Route path="/kosullar" element={<Legal page="kosullar" />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </Layout>
        </HashRouter>
      </AppProvider>
    )}
  </Guard></StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
