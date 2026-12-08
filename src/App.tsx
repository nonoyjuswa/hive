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
const AdminRequirementBoard = lazy(() => import('./pages/AdminRequirementBoard'))
const AdminReports = lazy(() => import('./pages/AdminReports'))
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
        <Route path="/admin/board" element={<ProtectedRoute><AdminRequirementBoard /></ProtectedRoute>} />
        <Route path="/admin/reports" element={<ProtectedRoute requireMayor><AdminReports /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  )
}
