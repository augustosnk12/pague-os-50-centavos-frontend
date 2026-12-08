/**
 * Item 77: the screens opened before "Fale comigo", for the technical details
 * of a bug report ("Painel › Perfil › Configurações"). Built from the address,
 * never from the page title (a profile's title has the person's name), and kept
 * only in memory.
 */
const NAMES: [RegExp, string][] = [
  [/^\/dashboard$/, 'Painel'],
  [/^\/debtors$/, 'Devedores'],
  [/^\/debtors\/[^/]+$/, 'Perfil'],
  [/^\/debts\/new$/, 'Nova dívida'],
  [/^\/installments$/, 'Parcelas'],
  [/^\/settings$/, 'Configurações'],
  [/^\/payments$/, 'Recebimentos'],
  [/^\/admin(\/.*)?$/, 'Administração'],
]

/** Screens that are part of "Fale comigo" itself: not what the person was reporting. */
const SKIP = /^\/fale-comigo(\/|$)/

const KEEP = 3
let recent: string[] = []

/** Called on every route change of the logged-in app. */
export function noteScreen(pathname: string): void {
  if (SKIP.test(pathname)) return
  const name = NAMES.find(([re]) => re.test(pathname))?.[1]
  if (!name || recent[recent.length - 1] === name) return
  recent = [...recent, name].slice(-KEEP)
}

/** "Painel › Perfil › Configurações" (oldest first), or '' when nothing was opened yet. */
export const recentScreens = (): string => recent.join(' › ')

/** Tests only. */
export const resetRecentScreens = () => {
  recent = []
}
