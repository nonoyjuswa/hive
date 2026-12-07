// Shares the Supabase session and the matching database profile with the app.
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabaseClient'
import type {
  ClearanceCategory,
  Profile,
  ProfilePermissions,
} from '../types/database'

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  isMayor: boolean
  isOfficer: boolean
  message: string | null
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<string | null>
  clearMessage: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)
const NO_ACCESS_MESSAGE = 'Your account has no access. Contact the Mayor.'

function normalizeProfile(data: Record<string, unknown>): Profile {
  const permissions = (data.permissions ?? {}) as Partial<ProfilePermissions>
  return {
    id: typeof data.id === 'string' ? data.id : '',
    full_name: typeof data.full_name === 'string' ? data.full_name : null,
    role: data.role === 'mayor' ? 'mayor' : 'officer',
    created_at:
      typeof data.created_at === 'string' ? data.created_at : '',
    permissions: {
      categories: Array.isArray(permissions.categories)
        ? permissions.categories.filter(
            (category): category is ClearanceCategory =>
              category === 'student_council' ||
              category === 'minor_org' ||
              category === 'class',
          )
        : [],
      orgs: Array.isArray(permissions.orgs)
        ? permissions.orgs.filter(
            (organizationId): organizationId is string =>
              typeof organizationId === 'string',
          )
        : [],
      can_edit_financial: permissions.can_edit_financial === true,
      can_edit_requirements: permissions.can_edit_requirements === true,
    },
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let authEventVersion = 0
    let profileRequestVersion = 0

    async function applySession(nextSession: Session | null) {
      const requestVersion = ++profileRequestVersion
      setSession(nextSession)

      if (!nextSession) {
        setProfile(null)
        setLoading(false)
        return
      }

      setProfile(null)
      setLoading(true)

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, role, permissions, created_at')
          .eq('id', nextSession.user.id)
          .maybeSingle()

        if (!active || requestVersion !== profileRequestVersion) return
        if (error) throw error

        if (!data) {
          setMessage(NO_ACCESS_MESSAGE)
          try {
            const { error: signOutError } = await supabase.auth.signOut()
            if (signOutError) {
              console.error(
                'Unable to sign out an account without a profile:',
                signOutError,
              )
            }
          } catch (signOutError) {
            console.error(
              'Unable to sign out an account without a profile:',
              signOutError,
            )
          }
          if (active && requestVersion === profileRequestVersion) {
            setSession(null)
            setProfile(null)
            setLoading(false)
          }
          return
        }

        setProfile(normalizeProfile(data))
      } catch (error) {
        console.error('Unable to verify the signed-in profile:', error)
        if (active && requestVersion === profileRequestVersion) {
          setProfile(null)
          setMessage('We couldn’t verify your account. Please try signing in again.')
        }
      } finally {
        if (active && requestVersion === profileRequestVersion) {
          setLoading(false)
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const eventVersion = ++authEventVersion
      // Supabase auth callbacks run while its internal lock is held. Defer
      // profile requests until after the callback returns.
      window.setTimeout(() => {
        if (active && eventVersion === authEventVersion) {
          void applySession(nextSession)
        }
      }, 0)
    })

    const initialEventVersion = authEventVersion
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || initialEventVersion !== authEventVersion) return
        if (error) throw error
        return applySession(data.session)
      })
      .catch((error: unknown) => {
        console.error('Unable to restore the Supabase session:', error)
        if (active) {
          setMessage('We couldn’t restore your session. Please sign in again.')
          setLoading(false)
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function signIn(email: string, password: string): Promise<string | null> {
    setMessage(null)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (!error) return null
      console.error('Unable to sign in:', error)
      const friendlyMessage =
        'Email or password is incorrect. Check your details and try again.'
      return friendlyMessage
    } catch (error) {
      console.error('Unable to sign in:', error)
      const friendlyMessage = 'We couldn’t sign you in. Check your connection and try again.'
      return friendlyMessage
    }
  }

  async function signOut(): Promise<string | null> {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      setSession(null)
      setProfile(null)
      setLoading(false)
      setMessage(null)
      return null
    } catch (error) {
      console.error('Unable to sign out:', error)
      const friendlyMessage = 'We couldn’t sign you out. Please try again.'
      setMessage(friendlyMessage)
      return friendlyMessage
    }
  }

  const clearMessage = () => setMessage(null)
  const isMayor = profile?.role === 'mayor'
  const isOfficer = profile?.role === 'officer'

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        isMayor,
        isOfficer,
        message,
        signIn,
        signOut,
        clearMessage,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// oxlint-disable-next-line react/only-export-components
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
