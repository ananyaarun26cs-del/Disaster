import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { PlatformDataProvider } from './context/PlatformDataContext';
import { AdminPage } from './pages/AdminPage';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuthPage } from './pages/AuthPage';
import { EvacuationPage } from './pages/EvacuationPage';
import { LiveWeatherPage } from './pages/LiveWeatherPage';
import { OverviewPage } from './pages/OverviewPage';
import { RiskMapPage } from './pages/RiskMapPage';
import { SmsPortalPage } from './pages/SmsPortalPage';

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <PlatformDataProvider>
            <AppShell>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/risk-map" element={<RiskMapPage />} />
                <Route path="/weather" element={<LiveWeatherPage />} />
                <Route path="/historical" element={<AnalyticsPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/evacuation" element={<EvacuationPage />} />
                <Route path="/alerts" element={<AlertsPage />} />
                <Route path="/sms-portal" element={<SmsPortalPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </PlatformDataProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
