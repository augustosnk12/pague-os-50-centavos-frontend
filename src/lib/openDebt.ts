/**
 * Debts without a due date (item 76, "Eu devo" side): a value paid down
 * whenever possible ("Abater") and raised when more is borrowed ("Somar").
 * The API keeps one technical installment (amount = total so far); its date
 * means nothing. Abater = a payment on it; Somar = an adjustment.
 */
import type { DebtType } from '../types/debt'
import type { DebtWithInstallments } from '../hooks/debts/useDebtsByDebtor'

const cents = (v: string | null | undefined) => Math.round(Number(v ?? '0') * 100)

export type OpenType = Extract<DebtType, 'PIX' | 'CASH' | 'CREDIT_CARD'>

/** How the money came, as the form asks ("Como você pegou o dinheiro?"); stored in Debt.type. */
export const OPEN_TYPES: { id: OpenType; label: string; sub: string; how: string }[] = [
  { id: 'PIX', label: 'Pix', sub: 'Na sua conta', how: 'por Pix' },
  { id: 'CASH', label: 'Dinheiro', sub: 'Na mão', how: 'em dinheiro' },
  { id: 'CREDIT_CARD', label: 'Cartão de crédito', sub: 'No cartão da pessoa', how: 'no cartão de crédito' },
]

/** "por Pix", "em dinheiro", "no cartão de crédito". */
export const openHow = (type: DebtType) => (OPEN_TYPES.find((t) => t.id === type) ?? OPEN_TYPES[0]).how

export interface OpenNumbers {
  /** Cents: total so far (with every "Somar"), paid so far, still owed. */
  total: number
  paid: number
  left: number
  /** The technical installment payments go to ("Abater"); null if the API sent none. */
  installmentId: string | null
}

export function openNumbers(d: DebtWithInstallments): OpenNumbers {
  const i = d.installments[0]
  const total = i ? cents(i.amount) : cents(d.totalAmount)
  const paid = i ? cents(i.paidAmount) : 0
  return { total, paid, left: Math.max(0, total - paid), installmentId: i?.id ?? null }
}

export interface OpenEntry {
  kind: 'pay' | 'add'
  id: string
  /** Cents. */
  amount: number
  /** YYYY-MM-DD. */
  on: string
  /** Full timestamp, to order entries of the same day. */
  at: string
}

/** Every "Abateu" (payment) and "Somou" (adjustment), newest first. */
export function openHistory(d: DebtWithInstallments): OpenEntry[] {
  const pays: OpenEntry[] = d.installments.flatMap((i) =>
    (i.payments ?? []).map((p) => ({ kind: 'pay' as const, id: p.id, amount: cents(p.amount), on: p.paidAt.slice(0, 10), at: p.paidAt })),
  )
  const adds: OpenEntry[] = (d.adjustments ?? []).map((a) => ({ kind: 'add' as const, id: a.id, amount: cents(a.amount), on: a.adjustedAt.slice(0, 10), at: a.adjustedAt }))
  return [...pays, ...adds].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

/** "hoje", "ontem", "há 3 dias", else the date as 05/11/2026. */
export function relDay(on: string, today: string): string {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${on}T00:00:00Z`)) / 86_400_000)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  if (days < 7) return `há ${days} dias`
  const [y, m, dd] = on.split('-')
  return `${dd}/${m}/${y}`
}
