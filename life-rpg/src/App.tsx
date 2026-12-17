import { HashRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { SettingsRoot } from '@/components/layout/SettingsRoot';
import { AppShell } from '@/components/layout/AppShell';
import HomePage from '@/features/home/HomePage';
import QuestsPage from '@/features/quests/QuestsPage';
import SystemPage from '@/features/system/SystemPage';
import SkillsPage from '@/features/skills/SkillsPage';
import ProfilePage from '@/features/profile/ProfilePage';

export default function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <ToastProvider>
          <SettingsRoot>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<HomePage />} />
                <Route path="quests" element={<QuestsPage />} />
                <Route path="system" element={<SystemPage />} />
                <Route path="skills" element={<SkillsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Routes>
          </SettingsRoot>
        </ToastProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
