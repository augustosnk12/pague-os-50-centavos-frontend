import { api } from '../lib/axios'

/** Item 77 (API 61c1158): "Fale comigo" as tickets. */
export type TicketKind = 'IDEA' | 'BUG' | 'QUESTION' | 'OTHER'
/** WAITING: the last message is the person's. ANSWERED: the admin's. */
export type TicketStatus = 'WAITING' | 'ANSWERED' | 'CLOSED'

export interface TicketMessage {
  id: string
  author: 'USER' | 'ADMIN'
  body: string
  meta: string | null
  createdAt: string
}

export interface Ticket {
  number: number
  kind: TicketKind
  status: TicketStatus
  /** A reply not opened yet (the person's view) / not opened by the admin (admin view). */
  unread: boolean
  createdAt: string
  lastMessageAt: string
  /** Lists only. */
  preview?: string
  messageCount?: number
  /** One ticket only. */
  messages?: TicketMessage[]
}

export interface AdminTicket extends Ticket {
  origin: 'APP' | 'LANDING'
  name: string | null
  email: string
  hasAccount: boolean
}

export interface AdminTicketList {
  items: AdminTicket[]
  counts: Record<TicketStatus, number>
}

export const ticketsApi = {
  mine: () => api.get<Ticket[]>('/me/tickets'),
  get: (n: number) => api.get<Ticket>(`/me/tickets/${n}`),
  open: (body: { kind: TicketKind; message: string; meta?: string | null }) => api.post<Ticket>('/me/tickets', body),
  reply: (n: number, message: string) => api.post<Ticket>(`/me/tickets/${n}/messages`, { message }),
  close: (n: number) => api.post<Ticket>(`/me/tickets/${n}/close`),

  adminList: (status?: TicketStatus) => api.get<AdminTicketList>('/admin/tickets', { params: status ? { status } : undefined }),
  adminGet: (n: number) => api.get<AdminTicket>(`/admin/tickets/${n}`),
  adminReply: (n: number, message: string) => api.post<AdminTicket>(`/admin/tickets/${n}/messages`, { message }),
  adminClose: (n: number) => api.post<AdminTicket>(`/admin/tickets/${n}/close`),
}
