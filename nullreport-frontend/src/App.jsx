import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ReportTitleProvider } from './context/ReportTitleContext'
import Navbar from './components/Navbar'
import Login from './pages/Login'
import ChangePassword from './pages/ChangePassword'
import Reports from './pages/Reports'
import ReportEditor from './pages/ReportEditor'
import Templates from './pages/Templates'
import Users from './pages/Users'
import Settings from './pages/Settings'
import DesignSystem from './pages/DesignSystem'

const NO_NAV_ROUTES = ['/login', '/change-password']

function AppNavbar() {
  const { user } = useAuth()
  const location = useLocation()
  if (!user || NO_NAV_ROUTES.includes(location.pathname)) return null
  return <Navbar />
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ReportTitleProvider>
          <AppNavbar />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/change-password" element={<ChangePassword />} />
            <Route path="/" element={<Reports />} />
            <Route path="/reports/:id" element={<ReportEditor />} />
            <Route path="/templates" element={<Templates />} />
            <Route path="/users" element={<Users />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/design" element={<DesignSystem />} />
          </Routes>
        </ReportTitleProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
