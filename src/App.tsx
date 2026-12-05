import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { HouseLoader } from './components/HouseLoader';
import { ProjectProvider } from './context/ProjectContext';
import { MarketingLayout } from './layouts/MarketingLayout';
import { BackdropRenderPage } from './pages/BackdropRenderPage';
import { LandingPage } from './pages/LandingPage';
import { ThemeProvider } from './theme/ThemeProvider';

const LazyAboutPage = lazy(() => import('./pages/AboutPage'));
const LazyAppShell = lazy(() => import('./app/AppShell').then((m) => ({ default: m.AppShell })));
const LazyProjectsHome = lazy(() =>
  import('./app/pages/ProjectsHome').then((m) => ({ default: m.ProjectsHome })),
);
const LazyUploadDetect = lazy(() =>
  import('./app/pages/UploadDetect').then((m) => ({ default: m.UploadDetect })),
);
const LazyReview = lazy(() => import('./app/pages/Review').then((m) => ({ default: m.Review })));
const LazyLayouts = lazy(() =>
  import('./app/pages/Layouts').then((m) => ({ default: m.Layouts })),
);
const LazyEditor = lazy(() => import('./app/pages/Editor').then((m) => ({ default: m.Editor })));
const LazyExport = lazy(() => import('./app/pages/Export').then((m) => ({ default: m.Export })));

const LazyLabShell = lazy(() => import('./lab/LabShell').then((m) => ({ default: m.LabShell })));
const LazyLabOverview = lazy(() =>
  import('./lab/Overview').then((m) => ({ default: m.LabOverview })),
);
const LazyLabDrive = lazy(() =>
  import('./lab/DriveDatasets').then((m) => ({ default: m.DriveDatasets })),
);
const LazyLabPrepare = lazy(() =>
  import('./lab/Prepare').then((m) => ({ default: m.PrepareDataset })),
);
const LazyLabTrain = lazy(() =>
  import('./lab/Train').then((m) => ({ default: m.TrainLaunch })),
);
const LazyLabRuns = lazy(() => import('./lab/Runs').then((m) => ({ default: m.RunsList })));
const LazyLabRunDetail = lazy(() =>
  import('./lab/RunDetail').then((m) => ({ default: m.RunDetail })),
);
const LazyLabWeights = lazy(() =>
  import('./lab/Weights').then((m) => ({ default: m.WeightsManager })),
);

function TrainToLabRedirect() {
  const location = useLocation();
  return <Navigate to={`/lab/drive${location.search}`} replace />;
}

function LabGate({ children }: { children: React.ReactNode }) {
  if (import.meta.env.VITE_ENABLE_LAB !== 'true') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-app-bg text-app-line">
        <div className="rf-app-sheet-card p-6 max-w-[420px] text-center">
          <h1 className="font-display text-[20px] font-bold">Not available</h1>
          <p className="font-body text-[14px] text-app-muted mt-1">
            Internal Model Lab is disabled in this environment.
          </p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

const AppSuspenseFallback = (
  <div className="min-h-screen bg-app-bg flex items-center justify-center">
    <HouseLoader label="LOADING" />
  </div>
);

export function App() {
  return (
    <BrowserRouter>
      <ProjectProvider>
        <ThemeProvider>
          <Routes>
            <Route element={<MarketingLayout />}>
              <Route path="/" element={<LandingPage />} />
              <Route
                path="/about"
                element={
                  <Suspense
                    fallback={
                      <div className="min-h-screen bg-rf-white flex items-center justify-center">
                        <HouseLoader />
                      </div>
                    }
                  >
                    <LazyAboutPage />
                  </Suspense>
                }
              />
            </Route>

            {/* Studio routes */}
            <Route
              path="/app"
              element={
                <Suspense fallback={AppSuspenseFallback}>
                  <LazyAppShell />
                </Suspense>
              }
            >
              <Route index element={<LazyProjectsHome />} />
              <Route path="new" element={<LazyUploadDetect />} />
              <Route path=":id/review" element={<LazyReview />} />
              <Route path=":id/layouts" element={<LazyLayouts />} />
              <Route path=":id/editor" element={<LazyEditor />} />
              <Route path=":id/export" element={<LazyExport />} />
            </Route>

            {/* Internal Lab routes (strictly gated behind VITE_ENABLE_LAB=true) */}
            <Route
              path="/lab"
              element={
                <LabGate>
                  <Suspense fallback={AppSuspenseFallback}>
                    <LazyLabShell />
                  </Suspense>
                </LabGate>
              }
            >
              <Route index element={<LazyLabOverview />} />
              <Route path="drive" element={<LazyLabDrive />} />
              <Route path="prepare" element={<LazyLabPrepare />} />
              <Route path="train" element={<LazyLabTrain />} />
              <Route path="runs" element={<LazyLabRuns />} />
              <Route path="runs/:runId" element={<LazyLabRunDetail />} />
              <Route path="weights" element={<LazyLabWeights />} />
            </Route>

            {/* OAuth callback & legacy studio path redirects */}
            <Route path="/train" element={<TrainToLabRedirect />} />
            <Route path="/upload" element={<Navigate to="/app/new" replace />} />
            <Route path="/review" element={<Navigate to="/app/draft-1/review" replace />} />
            <Route path="/compare" element={<Navigate to="/app/draft-1/layouts" replace />} />
            <Route path="/editor" element={<Navigate to="/app/draft-1/editor" replace />} />
            <Route path="/export" element={<Navigate to="/app/draft-1/export" replace />} />

            <Route path="/__backdrop" element={<BackdropRenderPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ThemeProvider>
      </ProjectProvider>
    </BrowserRouter>
  );
}
