import { useState, useEffect, useRef } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { useGuardedNavigate } from '../../hooks/useGuardedNavigate'
import { useNewDebt } from '../../hooks/useNewDebt'
import { useNewReplies } from '../../hooks/tickets/useTickets'
import { scrollTopIfActive } from '../../lib/scroll'
import { preloadRoute } from '../../router/routes'
import { Logo } from './Logo'
import { HeaderSearch } from './HeaderSearch'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Icon } from '../ui/Icon'
import { useTheme } from '../../contexts/ThemeContext'
import { useAuth } from '../../contexts/AuthContext'
import { Avatar } from '../ui/Avatar'
import { NAV } from '../../constants/nav'
import { SupportSheet } from '../shared/SupportSheet'
import { supportPix } from '../../lib/support'
import { usePlan } from '../../hooks/plan/usePlan'
import { useSide } from '../../contexts/SideContext'
import { SideTabs } from './SideSwitch'

/** Same breakpoint as `.lt-desktop-only` in index.css. */
const DESKTOP_MIN = 880
/** Pixels of scroll before the phone bar hides or shows (ignores tiny jitters). */
const SCROLL_SLACK = 6

function UserMenu({ onCalc }: { onCalc: () => void }) {
  const navigate = useGuardedNavigate()
  const { data: plan } = usePlan()
  const newReplies = useNewReplies()
  const [supportOpen, setSupportOpen] = useState(false)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const { theme, toggleTheme } = useTheme()
  const { logout, lender } = useAuth()
  const { t } = useSide()

  const close = (returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    // Focus the first item (menu pattern).
    requestAnimationFrame(() => {
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
      items.find((el) => el.offsetParent !== null)?.focus()
    })
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Arrows / Home / End move between items; Esc closes and returns to the button (improvement 20).
  const onKeyDown = (e: React.KeyboardEvent) => {
    const all = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const items = all.filter((el) => el.offsetParent !== null || el === document.activeElement)
    const i = items.indexOf(document.activeElement as HTMLElement)
    const go = (n: number) => {
      e.preventDefault()
      items[(n + items.length) % items.length]?.focus()
    }
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(items.length - 1)
    else if (e.key === 'Escape') {
      e.preventDefault()
      close(true)
    } else if (e.key === 'Tab') setOpen(false)
  }

  const item = (key: string, icon: string, text: string, onSelect: () => void, color = 'var(--text)') => (
    <button key={key} type="button" role="menuitem" className="lt-menu-item" data-gesture={key} style={{ color }} onClick={onSelect}>
      <span className="lt-menu-ic">
        <Icon name={icon} size={16} />
      </span>
      {text}
    </button>
  )

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <SupportSheet open={supportOpen} onClose={() => setSupportOpen(false)} />
      <IconButton
        ref={trigger}
        name="user"
        label="Conta"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'user-menu' : undefined}
        onClick={() => setOpen((v) => !v)}
      />

      {open && (
        <div
          id="user-menu"
          ref={menuRef}
          role="menu"
          aria-label="Conta"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className="lt-user-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-md)',
            boxShadow: 'var(--shadow-lg)',
            padding: 6,
            minWidth: 190,
            zIndex: 200,
            outline: 'none',
          }}
        >
          {lender && (
            <>
              <div role="presentation" style={{ display: 'flex', alignItems: 'center', gap: 11, background: 'var(--surface-2)', borderRadius: 'var(--r-sm)', padding: '10px 12px', marginBottom: 4 }}>
                <Avatar name={lender.name ?? lender.email} size={36} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.875rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lender.name ?? '—'}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lender.email}</div>
                </div>
              </div>
              <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
            </>
          )}

          {item('calc', 'calc', 'Calculadora', () => {
            close(false)
            onCalc()
          })}
          <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />

          {item('payments', 'trend', t('Recebimentos'), () => {
            close(false)
            navigate('/payments')
          })}

          {item('settings', 'gear', 'Configurações', () => {
            close(false)
            navigate('/settings')
          })}

          {item('tickets', 'mail', newReplies ? `Fale comigo · ${newReplies} nova${newReplies > 1 ? 's' : ''}` : 'Fale comigo', () => {
            close(false)
            navigate('/fale-comigo')
          })}

          {plan?.isAdmin && item('admin', 'shield', 'Administração', () => {
            close(false)
            navigate('/admin')
          })}

          {item('theme', theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? 'Tema claro' : 'Tema escuro', () => {
            toggleTheme()
            close(true)
          })}

          {/* As in the mock: right before "Sair", with a warm highlight (improvement 51). */}
          {supportPix() && item('support', 'coffee', 'Apoie o projeto', () => {
            close(false)
            setSupportOpen(true)
          })}

          <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />

          {item('logout', 'logout', 'Sair', () => {
            close(false)
            logout()
          }, 'var(--overdue)')}

          <div role="none" style={{ padding: '6px 4px 2px', textAlign: 'center', fontSize: '0.6875rem', color: 'var(--text-faint)', letterSpacing: '0.02em' }}>
            v{__APP_VERSION__}
          </div>
        </div>
      )}
    </div>
  )
}

interface HeaderProps {
  onCalc: () => void
  onRegister: () => void
  searchOpen: boolean
  onSearchOpen: (open: boolean) => void
}

export function Header({ onCalc, onRegister, searchOpen, onSearchOpen }: HeaderProps) {
  const newDebt = useNewDebt()
  const location = useLocation()

  const activeRoute = NAV.find((n) => location.pathname.startsWith(n.path))?.path
  const { t } = useSide()

  // Phones: the bar hides while scrolling down and comes back on the way up (never with the search open).
  const [scrolledAway, setScrolledAway] = useState(false)
  const hidden = scrolledAway && !searchOpen
  useEffect(() => {
    const phone = window.matchMedia?.(`(max-width: ${DESKTOP_MIN - 1}px)`)
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (Math.abs(y - lastY) < SCROLL_SLACK) return
      setScrolledAway(!!phone?.matches && y > lastY && y > (headerRef.current?.offsetHeight ?? 60))
      lastY = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // A new screen starts with the bar in view.
  useEffect(() => setScrolledAway(false), [location.pathname])

  // Its height as --app-head-h, so sticky bars inside pages sit right below it (0 while hidden: they go up with it).
  const headerRef = useRef<HTMLElement>(null)
  const hiddenRef = useRef(hidden)
  hiddenRef.current = hidden
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const sync = () => document.documentElement.style.setProperty('--app-head-h', hiddenRef.current ? '0px' : `${el.offsetHeight}px`)
    sync()
    // Tabbing into a hidden bar brings it back.
    const show = () => setScrolledAway(false)
    el.addEventListener('focusin', show)
    if (typeof ResizeObserver === 'undefined') return () => el.removeEventListener('focusin', show)
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => {
      ro.disconnect()
      el.removeEventListener('focusin', show)
    }
  }, [hidden])

  return (
    <header
      ref={headerRef}
      data-hidden={hidden || undefined}
      className="lt-app-head"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 90,
        background: 'color-mix(in oklch, var(--bg) 86%, transparent)',
        backdropFilter: 'blur(14px)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          maxWidth: 1080,
          margin: '0 auto',
          padding: '11px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Link to="/dashboard" aria-label="Pague os 50 centavos — ir para o Painel" style={{ display: 'flex', alignItems: 'center' }}>
          <Logo size={26} />
        </Link>

        {/* Item 75: the side is global, so it sits with the global things (desktop; phones use the pill). */}
        <span className="lt-desktop-only lt-head-side">
          <SideTabs mini />
        </span>

        <nav aria-label="Principal" className="lt-desktop-nav" style={{ marginLeft: 18, gap: 4 }}>
          {NAV.map((n) => (
            <Link
              key={n.path}
              to={n.path}
              aria-current={activeRoute === n.path ? 'page' : undefined}
              onClick={scrollTopIfActive(activeRoute === n.path)}
              onMouseEnter={() => preloadRoute(n.path)}
              onFocus={() => preloadRoute(n.path)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 14px',
                borderRadius: 'var(--r-sm)',
                border: 'none',
                cursor: 'pointer',
                background: activeRoute === n.path ? 'var(--primary-weak)' : 'transparent',
                color: activeRoute === n.path ? 'var(--primary)' : 'var(--text-muted)',
                fontWeight: 700,
                fontSize: '0.90625rem',
                fontFamily: 'inherit',
                transition: 'background .15s, color .15s',
              }}
            >
              {t(n.label)}
            </Link>
          ))}
        </nav>

        <div style={{ flex: 1 }} />

        {/* Search and "Registrar pagamento" on phones too (on a phone the search opens over the whole bar). */}
        <HeaderSearch open={searchOpen} onOpenChange={onSearchOpen} />

        <IconButton name="wallet" onClick={onRegister} label="Registrar pagamento (Alt+R)" aria-keyshortcuts="Alt+R" />

        <span className="lt-desktop-only" style={{ marginRight: 2 }}>
          <Button size="sm" icon="plus" onClick={newDebt} title="Nova dívida (Alt+N)" shortcut="Alt+N">Nova dívida</Button>
        </span>

        {/* Phones reach the account through the "Conta" tab: no second person icon up here. */}
        <span className="lt-desktop-only">
          <UserMenu onCalc={onCalc} />
        </span>

        {/* notification bell — temporarily disabled
        <div style={{ position: 'relative' }}>
          <IconButton name="bell" label="Atrasados" onClick={() => navigate('/installments')} />
          ...
        </div>
        */}
      </div>
    </header>
  )
}
