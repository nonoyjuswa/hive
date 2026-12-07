import { LoaderCircle } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../../contexts/AuthContext'

interface ProtectedRouteProps {
  children: ReactNode
  requireMayor?: boolean
}

export function ProtectedRoute({
  children,
  requireMayor = false,
}: ProtectedRouteProps) {
  const { session, profile, loading, isMayor } = useAuth()

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoaderCircle aria-label="Loading your account" className="animate-spin text-slate-500" />
      </main>
    )
  }

  if (!session || !profile) return <Navigate to="/admin/login" replace />
  if (requireMayor && !isMayor) return <Navigate to="/admin" replace />
  return children
}
