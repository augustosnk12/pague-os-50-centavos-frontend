import { Suspense } from 'react'
import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { PrivateRoute } from './PrivateRoute'
import { useClientValue } from '../hooks/useClientValue'
import { AppLayout } from '../components/layout/AppLayout'
import { SideProvider } from '../contexts/SideContext'
import { pages } from './routes'
import { getToken } from '../lib/cookies'
import { PUBLIC_PAGES } from '../seo/site'

/** Shown for the instant a page's code is still downloading. */
function PageLoading() {
  return <main aria-busy="true" style={{ minHeight: '60vh' }} />
}

function AppShell() {
  // Item 75: the side (Me devem / Eu devo) covers the whole signed-in area.
  return (
    <SideProvider>
      <AppLayout>
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </AppLayout>
    </SideProvider>
  )
}

/**
 * "/": the landing for visitors; signed-in people go straight to the Painel
 * (index.html already sends them before the page shows; while React hydrates
 * the landing's ready HTML it must render the landing, as the build did).
 */
function Home() {
  const signedIn = useClientValue(() => !!getToken(), false)
  return signedIn ? <Navigate to="/dashboard" replace /> : <LandingPage />
}

const {
  landing: { Component: LandingPage },
  calculator: { Component: CalculatorPage },
  notFound: { Component: NotFoundPage },
  login: { Component: LoginPage },
  register: { Component: RegisterPage },
  verify: { Component: VerifyPage },
  callback: { Component: CallbackPage },
  dashboard: { Component: DashboardPage },
  debtors: { Component: DebtorsPage },
  debtorDetail: { Component: DebtorDetailPage },
  debtForm: { Component: DebtFormPage },
  installments: { Component: InstallmentsPage },
  settings: { Component: SettingsPage },
  receivables: { Component: ReceivablesPage },
  admin: { Component: AdminPage },
  tickets: { Component: TicketsPage },
  ticket: { Component: TicketPage },
  adminTicket: { Component: AdminTicketPage },
} = pages

export function AppRouter() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        {/* Public */}
        <Route path={PUBLIC_PAGES.calculator.path} element={<CalculatorPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/auth/verify" element={<VerifyPage />} />
        <Route path="/auth/callback" element={<CallbackPage />} />

        {/* Protected + with app shell */}
        <Route element={<PrivateRoute />}>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/debtors" element={<DebtorsPage />} />
            <Route path="/debtors/:id" element={<DebtorDetailPage />} />
            <Route path="/debts/new" element={<DebtFormPage />} />
            <Route path="/installments" element={<InstallmentsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/payments" element={<ReceivablesPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/admin/chamados/:numero" element={<AdminTicketPage />} />
            <Route path="/fale-comigo" element={<TicketsPage />} />
            <Route path="/fale-comigo/:numero" element={<TicketPage />} />
          </Route>
        </Route>

        <Route path="/" element={<Home />} />
        {/* Unknown address: a real "not found" (the server answers 404, see vercel.json). */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
