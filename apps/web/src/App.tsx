/**
 * The student application.
 *
 * ```text
 *   AuthProvider → AuthGate          who is this (PLATFORM-010); nothing below mounts signed out
 *     CatalogProvider                labs, tracks and progress, loaded once
 *       ActiveSessionProvider        this student's running lab, launch, terminal grants
 *         AppShell                   navigation, active-lab indicator, focus on navigation
 *           <page for the route>
 * ```
 *
 * Providers sit above the routes so that navigating never drops a running
 * lab's state or re-fetches the catalog.
 */
import { lazy, Suspense } from 'react';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { PageErrorBoundary } from './components/PageErrorBoundary';
import { EmptyState, LoadingState } from './components/ui';
import { ActiveSessionProvider } from './lib/ActiveSessionContext';
import { AuthProvider } from './lib/AuthContext';
import { CatalogProvider } from './lib/CatalogContext';
import { hrefFor, usePageTitle, useRoute, type Route } from './lib/router';
import { AccountPage, TestCheckoutPage, TestPortalPage } from './pages/AccountPage';
import { CatalogPage } from './pages/CatalogPage';
import { DashboardPage } from './pages/DashboardPage';
import { HelpPage } from './pages/HelpPage';
import { LabDetailPage } from './pages/LabDetailPage';
import { LearningPathPage } from './pages/LearningPathPage';
import { LearningPathsPage } from './pages/LearningPathsPage';
import { LearningStagePage } from './pages/LearningStagePage';
import { ProgressPage } from './pages/ProgressPage';
import { TrackPage } from './pages/TrackPage';
import { TracksPage } from './pages/TracksPage';

/*
 * The workspace carries the terminal emulator, which is most of the bundle.
 * Loaded on demand, so the dashboard and catalog do not download xterm.js.
 */
const Assignments = lazy(() => import('./pages/Assignments'));
const CertificationCenter = lazy(() => import('./certification/Center'));
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((module) => ({ default: module.WorkspacePage })));

/*
 * The classroom view is for instructors and administrators; students never
 * download it. Hiding it is not what protects it — every `/api/admin` request
 * is authorized server-side from the account's stored role.
 */
const ClassroomPage = lazy(() => import('./pages/ClassroomPage').then((module) => ({ default: module.ClassroomPage })));
const ClassroomSessionPage = lazy(() =>
  import('./pages/ClassroomSessionPage').then((module) => ({ default: module.ClassroomSessionPage })),
);
const ClassroomStudentPage = lazy(() =>
  import('./pages/ClassroomStudentPage').then((module) => ({ default: module.ClassroomStudentPage })),
);
const ClassroomLabsPage = lazy(() => import('./pages/ClassroomLabsPage').then((module) => ({ default: module.ClassroomLabsPage })));

function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <div className="page page--narrow">
      <EmptyState
        headingLevel={1}
        title="Page not found"
        action={
          <a className="btn btn--primary" href={hrefFor({ name: 'dashboard' })}>
            Go to your dashboard
          </a>
        }
      >
        <p>That address does not match any page in JumpToTech Labs.</p>
      </EmptyState>
    </div>
  );
}

function Page({ route, navigation }: { route: Route; navigation: number }) {
  switch (route.name) {
    case 'dashboard':
      return <DashboardPage />;
    case 'labs': {
      const { name: _name, ...filters } = route;
      // Remount on each navigation so a link to `#/labs` really clears filters.
      return <CatalogPage key={navigation} initialFilters={filters} />;
    }
    case 'lab':
      return <LabDetailPage key={route.labId} labId={route.labId} />;
    case 'workspace':
      return (
        <Suspense fallback={<LoadingState label="Loading the lab workspace…" />}>
          <WorkspacePage key={route.labId} labId={route.labId} />
        </Suspense>
      );
    case 'assignments':
      return <Suspense fallback={<LoadingState label="Loading assignments…" />}><Assignments /></Suspense>;
    case 'certification':
      return <Suspense fallback={<LoadingState label="Loading Certification Center…" />}><CertificationCenter /></Suspense>;
    case 'tracks':
      return <TracksPage />;
    case 'track':
      return <TrackPage key={route.trackId} trackId={route.trackId} />;
    case 'paths':
      return <LearningPathsPage />;
    case 'path':
      return <LearningPathPage key={route.pathId} pathId={route.pathId} />;
    case 'stage':
      return <LearningStagePage key={`${route.pathId}/${route.stageId}`} pathId={route.pathId} stageId={route.stageId} />;
    case 'progress':
      return <ProgressPage />;
    case 'account':
      return <AccountPage key={route.checkout ?? 'account'} {...(route.checkout ? { checkout: route.checkout } : {})} />;
    case 'testCheckout':
      return <TestCheckoutPage key={route.checkoutRef} checkoutRef={route.checkoutRef} />;
    case 'testPortal':
      return <TestPortalPage />;
    case 'help':
      return <HelpPage />;
    case 'classroom':
      return (
        <Suspense fallback={<LoadingState label="Loading the classroom…" />}>
          <ClassroomPage />
        </Suspense>
      );
    case 'classroomLabs':
      return (
        <Suspense fallback={<LoadingState label="Loading…" />}>
          <ClassroomLabsPage />
        </Suspense>
      );
    case 'classroomSession':
      return (
        <Suspense fallback={<LoadingState label="Loading…" />}>
          <ClassroomSessionPage key={route.sessionId} sessionId={route.sessionId} />
        </Suspense>
      );
    case 'classroomStudent':
      return (
        <Suspense fallback={<LoadingState label="Loading…" />}>
          <ClassroomStudentPage key={route.userId} userId={route.userId} />
        </Suspense>
      );
    case 'notFound':
      return <NotFoundPage />;
  }
}

export function StudentApp() {
  const { route, hash, navigation } = useRoute();
  return (
    <CatalogProvider>
      <ActiveSessionProvider>
        <AppShell route={route} hash={hash} variant={route.name === 'workspace' ? 'workspace' : 'page'}>
          {/* Keyed by path, so navigating away from a page that failed clears the failure. */}
          <PageErrorBoundary key={hash.split('?')[0]}>
            <Page route={route} navigation={navigation} />
          </PageErrorBoundary>
        </AppShell>
      </ActiveSessionProvider>
    </CatalogProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthGate>
        <StudentApp />
      </AuthGate>
    </AuthProvider>
  );
}
