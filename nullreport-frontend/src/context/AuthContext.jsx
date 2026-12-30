import { createContext, useContext, useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import * as authService from '../services/auth'

const AuthContext = createContext()

const PUBLIC_ROUTES = ['/login', '/change-password']

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()
  const location = useLocation()

  // On mount, check if user is already logged in (cookie still valid)
  useEffect(() => {
    authService.getMe()
      .then(userData => {
        if (userData.mustChangePassword) {
          navigate('/change-password')
        }
        setUser(userData)
      })
      .catch(() => {
        setUser(null)
        if (!PUBLIC_ROUTES.includes(location.pathname)) {
          navigate('/login')
        }
      })
      .finally(() => setLoading(false))
  }, [])

  // Redirect to login if not authenticated and not on a public route
  useEffect(() => {
    if (!loading && !user && !PUBLIC_ROUTES.includes(location.pathname)) {
      navigate('/login')
    }
  }, [location.pathname, loading, user])

  const login = async (username, password) => {
    const userData = await authService.login(username, password)
    setUser(userData)
    return userData
  }

  const logout = async () => {
    await authService.logout()
    setUser(null)
    navigate('/login')
  }

  const updateUser = (userData) => {
    setUser(userData)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-lavender border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
