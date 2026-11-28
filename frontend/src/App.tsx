import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell, Aurora } from './components/AppShell'
import { LoadingState } from './components/States'
import { AuthProvider, useAuth } from './lib/auth'
import { AdminPage } from './pages/Admin'
import { ChatPage } from './pages/Chat'
import { CodingPage } from './pages/Coding'
import { DashboardPage } from './pages/Dashboard'
import { LoginPage } from './pages/Login'
import { MediaPage } from './pages/Media'
import { MemoryPage } from './pages/Memory'
import { PremiumPage } from './pages/Premium'
import { SettingsPage } from './pages/Settings'
import { TasksPage } from './pages/Tasks'
import { ToolsPage } from './pages/Tools'
import { VoicePage } from './pages/Voice'

function ProtectedRoute() {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen">
        <Aurora />
        <div className="flex min-h-screen items-center justify-center"><LoadingState label="Restoring your session…" /></div>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return <AppShell />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/coding" element={<CodingPage />} />
        <Route path="/voice" element={<VoicePage />} />
        <Route path="/media" element={<MediaPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/tools" element={<ToolsPage />} />
        <Route path="/memory" element={<MemoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/premium" element={<PremiumPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
