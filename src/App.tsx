import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import PublicDashboard from './pages/PublicDashboard'
import AdminLogin from './pages/AdminLogin'
import AdminDashboard from './pages/AdminDashboard'
import AdminStudentEditor from './pages/AdminStudentEditor'
import AdminStudents from './pages/AdminStudents'
import AdminOrganizations from './pages/AdminOrganizations'
import AdminOfficers from './pages/AdminOfficers'
import AdminActivity from './pages/AdminActivity'
import AdminImportExport from './pages/AdminImportExport'
import { ProtectedRoute } from './components/admin/ProtectedRoute'

export default function App() {
  return (
    // HashRouter keeps routes like /#/admin working on GitHub Pages,
    // where refreshing a server route can otherwise return a 404.
    <HashRouter>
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
