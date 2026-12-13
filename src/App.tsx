import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import PublicDashboard from './pages/PublicDashboard'
import AdminLogin from './pages/AdminLogin'
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const AdminStudentEditor = lazy(() => import('./pages/AdminStudentEditor'))
const AdminStudents = lazy(() => import('./pages/AdminStudents'))
const AdminOrganizations = lazy(() => import('./pages/AdminOrganizations'))
const AdminOfficers = lazy(() => import('./pages/AdminOfficers'))
const AdminActivity = lazy(() => import('./pages/AdminActivity'))
const AdminImportExport = lazy(() => import('./pages/AdminImportExport'))
const AdminTasks = lazy(() => import('./pages/AdminTasks'))
const AdminTaskBoard = lazy(() => import('./pages/AdminTaskBoard'))
const AdminFollowUp = lazy(() => import('./pages/AdminFollowUp'))
const AdminReports = lazy(() => import('./pages/AdminReports'))
const AdminPenalties = lazy(() => import('./pages/AdminPenalties'))
const AdminPenaltyOverview = lazy(() => import('./pages/AdminPenaltyOverview'))
import { ProtectedRoute } from './components/admin/ProtectedRoute'

function AdminLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
      Loading...
    </main>
  )
}

export default function App() {
  return (
    // HashRouter keeps routes like /#/admin working on GitHub Pages,
    // where refreshing a server route can otherwise return a 404.
    <HashRouter>
      <Suspense fallback={<AdminLoading />}>
        <Routes>
        <Route path="/" element={<PublicDashboard />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/student/:studentId"
          element={
            <ProtectedRoute>
              <AdminStudentEditor />
            </ProtectedRoute>
          }
        />
        <Route path="/admin/students" element={<ProtectedRoute requireMayor><AdminStudents /></ProtectedRoute>} />
        <Route path="/admin/organizations" element={<ProtectedRoute requireMayor><AdminOrganizations /></ProtectedRoute>} />
        <Route path="/admin/officers" element={<ProtectedRoute requireMayor><AdminOfficers /></ProtectedRoute>} />
        <Route path="/admin/activity" element={<ProtectedRoute requireMayor><AdminActivity /></ProtectedRoute>} />
        <Route path="/admin/data" element={<ProtectedRoute requireMayor><AdminImportExport /></ProtectedRoute>} />
        <Route path="/admin/tasks" element={<ProtectedRoute><AdminTasks /></ProtectedRoute>} />
        <Route path="/admin/tasks/:taskId" element={<ProtectedRoute><AdminTaskBoard /></ProtectedRoute>} />
        <Route path="/admin/followup" element={<ProtectedRoute><AdminFollowUp /></ProtectedRoute>} />
        <Route path="/admin/follow-up" element={<Navigate to="/admin/followup" replace />} />
        <Route path="/admin/board" element={<Navigate to="/admin/tasks" replace />} />
        <Route path="/admin/reports" element={<ProtectedRoute requireMayor><AdminReports /></ProtectedRoute>} />
        <Route path="/admin/penalties" element={<ProtectedRoute requireMayor><AdminPenalties /></ProtectedRoute>} />
        <Route path="/admin/penalty-overview" element={<ProtectedRoute><AdminPenaltyOverview /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  )
}
