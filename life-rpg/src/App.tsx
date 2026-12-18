import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { SettingsRoot } from '@/components/layout/SettingsRoot';
import { AppShell } from '@/components/layout/AppShell';
import { RewardOverlay } from '@/components/game/RewardOverlay';
import { PwaUpdatePrompt } from '@/app/PwaUpdatePrompt';
import { BootGate } from '@/app/BootGate';
import { RequirePlayer } from '@/app/RequirePlayer';
import { ProgressProvider } from '@/state/progress';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import HomePage from '@/features/home/HomePage';
import NotFoundPage from '@/features/NotFoundPage';

const AwakeningPage = lazy(() => import('@/features/onboarding/AwakeningPage'));
const QuestsPage = lazy(() => import('@/features/quests/QuestsPage'));
const QuestEditorPage = lazy(() => import('@/features/quests/QuestEditorPage'));
const QuestDetailPage = lazy(() => import('@/features/quests/QuestDetailPage'));
const QuestEvaluatePage = lazy(() => import('@/features/quests/QuestEvaluatePage'));
const GoalEditorPage = lazy(() => import('@/features/quests/goals/GoalEditorPage'));
const GoalDetailPage = lazy(() => import('@/features/quests/goals/GoalDetailPage'));
const SystemPage = lazy(() => import('@/features/system/SystemPage'));
const SkillsPage = lazy(() => import('@/features/skills/SkillsPage'));
const SkillDetailPage = lazy(() => import('@/features/skills/SkillDetailPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const XpHistoryPage = lazy(() => import('@/features/profile/XpHistoryPage'));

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
                      <Route path="quests/new" element={<QuestEditorPage />} />
                      <Route path="quests/goals/new" element={<GoalEditorPage />} />
                      <Route path="quests/goals/:goalId" element={<GoalDetailPage />} />
                      <Route path="quests/goals/:goalId/edit" element={<GoalEditorPage />} />
                      <Route path="quests/:questId" element={<QuestDetailPage />} />
                      <Route path="quests/:questId/edit" element={<QuestEditorPage />} />
                      <Route path="quests/:questId/evaluate" element={<QuestEvaluatePage />} />
                      <Route path="system" element={<SystemPage />} />
                      <Route path="skills" element={<SkillsPage />} />
                      <Route path="skills/:skillId" element={<SkillDetailPage />} />
                      <Route path="profile" element={<ProfilePage />} />
                      <Route path="profile/history" element={<XpHistoryPage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>
                  </Route>
                </Routes>
                </Suspense>
                <RewardOverlay />
                <PwaUpdatePrompt />
              </ProgressProvider>
            </BootGate>
          </SettingsRoot>
        </ToastProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
