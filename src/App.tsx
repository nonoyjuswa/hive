import { HashRouter, Route, Routes } from 'react-router-dom'
import PublicDashboard from './pages/PublicDashboard'
import AdminLogin from './pages/AdminLogin'
import AdminDashboard from './pages/AdminDashboard'

export default function App() {
  return (
    // HashRouter keeps routes like /#/admin working on GitHub Pages,
    // where refreshing a server route can otherwise return a 404.
    <HashRouter>
      <Routes>
        <Route path="/" element={<PublicDashboard />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<AdminDashboard />} />
      </Routes>
    </HashRouter>
  )
}
