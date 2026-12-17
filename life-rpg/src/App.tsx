import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { SettingsRoot } from '@/components/layout/SettingsRoot';
import { AppShell } from '@/components/layout/AppShell';
import { RewardOverlay } from '@/components/game/RewardOverlay';
import { BootGate } from '@/app/BootGate';
import { RequirePlayer } from '@/app/RequirePlayer';
import { ProgressProvider } from '@/state/progress';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import HomePage from '@/features/home/HomePage';
import NotFoundPage from '@/features/NotFoundPage';

const AwakeningPage = lazy(() => import('@/features/onboarding/AwakeningPage'));
const QuestsPage = lazy(() => import('@/features/quests/QuestsPage'));
const SystemPage = lazy(() => import('@/features/system/SystemPage'));
const SkillsPage = lazy(() => import('@/features/skills/SkillsPage'));
const SkillDetailPage = lazy(() => import('@/features/skills/SkillDetailPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));

export default function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <ToastProvider>
          <SettingsRoot>
            <BootGate>
              <ProgressProvider>
                <Suspense fallback={<LoadingScreen />}>
                <Routes>
                  <Route path="awaken" element={<AwakeningPage />} />
                  <Route element={<RequirePlayer />}>
                    <Route element={<AppShell />}>
                      <Route index element={<HomePage />} />
                      <Route path="quests" element={<QuestsPage />} />
                      <Route path="system" element={<SystemPage />} />
                      <Route path="skills" element={<SkillsPage />} />
                      <Route path="skills/:skillId" element={<SkillDetailPage />} />
                      <Route path="profile" element={<ProfilePage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>
                  </Route>
                </Routes>
                </Suspense>
                <RewardOverlay />
              </ProgressProvider>
            </BootGate>
          </SettingsRoot>
        </ToastProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
