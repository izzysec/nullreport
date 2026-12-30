import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Logo from '../components/Logo'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'

function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { login } = useAuth()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!username || !password) {
      setError('Please enter username and password')
      return
    }

    setLoading(true)
    try {
      const user = await login(username, password)
      if (user.mustChangePassword) {
        navigate('/change-password')
      } else {
        navigate('/')
      }
    } catch (err) {
      setError(err.message || 'Invalid credentials')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-bg flex">
      {/* Left Side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-lavender via-lavender-dark to-cetacean relative overflow-hidden">
        {/* Abstract shapes */}
        <div className="absolute inset-0">
          <div className="absolute top-20 left-20 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute bottom-32 right-20 w-96 h-96 bg-cetacean/30 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/3 w-48 h-48 bg-lavender-light/20 rounded-full blur-2xl" />
        </div>

        {/* Content */}
        <div className="relative z-10 flex flex-col justify-center px-16">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-8" style={{ opacity: 0, animation: 'fade-right 0.6s ease-out 0.1s forwards' }}>
            <Logo size={48} className="text-white" />
            <span className="text-3xl font-bold text-white">
              <span className="text-white/80">null</span>report
            </span>
          </div>

          <h1 className="text-4xl font-bold text-white mb-4" style={{ opacity: 0, animation: 'fade-right 0.6s ease-out 0.25s forwards' }}>
            Security Reports,<br />Simplified.
          </h1>
          <p className="text-white/70 text-lg max-w-md" style={{ opacity: 0, animation: 'fade-right 0.6s ease-out 0.4s forwards' }}>
            Generate professional, client-ready reports with ease. Self-hosted, open source, and built for security teams.
          </p>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="flex-1 flex items-center justify-center px-8">
        <div className="w-full max-w-md">
          {/* Mobile Logo */}
          <div className="lg:hidden flex items-center justify-center gap-2 mb-8" style={{ opacity: 0, animation: 'fade-up 0.5s ease-out 0.1s forwards' }}>
            <Logo size={32} className="text-lavender" />
            <span className="text-2xl font-bold text-text">
              <span className="text-lavender">null</span>report
            </span>
          </div>

          <div className="text-center lg:text-left mb-8" style={{ opacity: 0, animation: 'fade-up 0.5s ease-out 0.2s forwards' }}>
            <h2 className="text-2xl font-semibold text-text">Welcome back</h2>
            <p className="text-text-muted mt-2">Sign in to continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" style={{ opacity: 0, animation: 'fade-up 0.5s ease-out 0.35s forwards' }}>
            <Input
              label="Username"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              }
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
            />

            <Input
              label="Password"
              type="password"
              icon={
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              showToggle
            />

            {/* Error Message */}
            {error && (
              <p className="text-error text-sm">{error}</p>
            )}

            {/* Submit Button */}
            <Button type="submit" disabled={loading} className="w-full h-12 justify-center">
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          {/* Footer hint for default creds */}
          <p className="text-center text-text-muted text-sm mt-8" style={{ opacity: 0, animation: 'fade-up 0.5s ease-out 0.5s forwards' }}>
            First time? Sign in as <span className="text-text font-medium">admin</span> with the password the installer printed (or from your server logs).
          </p>
        </div>
      </div>
    </div>
  )
}

export default Login
