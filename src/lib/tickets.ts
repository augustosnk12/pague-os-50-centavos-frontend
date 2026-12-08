/**
 * Item 77 (chamados): kinds, status words for each side, limits (the same the
 * API enforces) and the technical details a bug report may carry.
 */
import { fmtList } from './format'
import type { Ticket, TicketKind, TicketStatus } from '../api/tickets.api'

export const TICKET_LIMITS = { perDay: 3, repliesPerDay: 20, newMin: 10, replyMin: 2, max: 2000 } as const

export const KINDS: { id: TicketKind; label: string; icon: string; placeholder: string }[] = [
  { id: 'IDEA', label: 'Sugestão', icon: 'bulb', placeholder: 'O que você gostaria que o app fizesse?' },
  { id: 'BUG', label: 'Erro', icon: 'alert', placeholder: 'O que aconteceu? O que você esperava que acontecesse?' },
  { id: 'QUESTION', label: 'Dúvida', icon: 'info', placeholder: 'Qual é a sua dúvida?' },
  { id: 'OTHER', label: 'Outro', icon: 'mail', placeholder: 'Escreva sua mensagem' },
]
export const kindOf = (k: TicketKind) => KINDS.find((x) => x.id === k) ?? KINDS[3]

export type StatusTone = 'wait' | 'ans' | 'closed'
/** The person's words: they wait for an answer. */
export const userStatus = (s: TicketStatus): [string, StatusTone] =>
  s === 'CLOSED' ? ['Encerrado', 'closed'] : s === 'ANSWERED' ? ['Respondido', 'ans'] : ['Aguardando resposta', 'wait']
/** The admin's words: they owe the answer. */
export const adminStatus = (s: TicketStatus): [string, StatusTone] =>
  s === 'CLOSED' ? ['Encerrado', 'closed'] : s === 'ANSWERED' ? ['Respondido', 'ans'] : ['Aguardando você', 'wait']

/** A title from the first message: its first sentence, cut at 60 characters. */
export function subjectOf(text: string): string {
  const first = (text.split(/[.?!\n]/)[0] ?? '').trim() || text.trim()
  return first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Only the day: "hoje", "ontem" or "13 out" (decided 30/11/2026: no time). */
export function whenLabel(iso: string, today: string): string {
  const local = new Date(iso)
  const d = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`
  if (d === today) return 'hoje'
  if (d === addDays(today, -1)) return 'ontem'
  return fmtList(d)
}

/** Tickets the account opened in the last 24 h (the API counts the same window). */
export const openedToday = (tickets: Pick<Ticket, 'createdAt'>[], now = Date.now()) =>
  tickets.filter((t) => now - Date.parse(t.createdAt) < 86_400_000).length

/** "v3.1.0 · Chrome 131 · 390×844 · Painel › Perfil": what helps reproduce a bug, never names or amounts. */
export function techMeta(screen: string, version: string): string {
  const ua = navigator.userAgent
  const browser =
    /Edg\/(\d+)/.exec(ua)?.[0].replace('Edg/', 'Edge ') ??
    /SamsungBrowser\/(\d+)/.exec(ua)?.[0].replace('SamsungBrowser/', 'Samsung Internet ') ??
    /Firefox\/(\d+)/.exec(ua)?.[0].replace('/', ' ') ??
    /Chrome\/(\d+)/.exec(ua)?.[0].replace('/', ' ') ??
    (/Version\/(\d+).*Safari/.exec(ua) ? `Safari ${/Version\/(\d+)/.exec(ua)![1]}` : 'navegador desconhecido')
  return [`v${version}`, browser, `${window.innerWidth}×${window.innerHeight}`, screen].filter(Boolean).join(' · ').slice(0, 300)
}

