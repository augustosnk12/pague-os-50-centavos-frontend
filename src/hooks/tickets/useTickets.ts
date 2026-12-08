import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ticketsApi, type TicketKind, type TicketStatus } from '../../api/tickets.api'

/** Item 77 (chamados). Everything under ['tickets'], so any change refreshes lists and badges. */
export function useMyTickets() {
  return useQuery({ queryKey: ['tickets', 'mine'], queryFn: () => ticketsApi.mine().then((r) => r.data) })
}

export function useMyTicket(n: number) {
  return useQuery({ queryKey: ['tickets', 'mine', n], queryFn: () => ticketsApi.get(n).then((r) => r.data), enabled: n > 0 })
}

function useRefresh() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['tickets'] })
}

export function useOpenTicket() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { kind: TicketKind; message: string; meta?: string | null }) => ticketsApi.open(body).then((r) => r.data),
    onSuccess: refresh,
  })
}

export function useReplyTicket() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: ({ n, message }: { n: number; message: string }) => ticketsApi.reply(n, message).then((r) => r.data), onSuccess: refresh })
}

export function useCloseTicket() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (n: number) => ticketsApi.close(n).then((r) => r.data), onSuccess: refresh })
}

export function useAdminTickets(status: TicketStatus | undefined, enabled: boolean) {
  return useQuery({ queryKey: ['tickets', 'admin', status ?? 'all'], queryFn: () => ticketsApi.adminList(status).then((r) => r.data), enabled })
}

export function useAdminTicket(n: number, enabled: boolean) {
  return useQuery({ queryKey: ['tickets', 'admin', 'one', n], queryFn: () => ticketsApi.adminGet(n).then((r) => r.data), enabled: enabled && n > 0 })
}

export function useAdminReply() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: ({ n, message }: { n: number; message: string }) => ticketsApi.adminReply(n, message).then((r) => r.data), onSuccess: refresh })
}

export function useAdminClose() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (n: number) => ticketsApi.adminClose(n).then((r) => r.data), onSuccess: refresh })
}

/** Replies the person has not opened yet (Configurações, account menu and sheet). */
export function useNewReplies(): number {
  const { data } = useMyTickets()
  return (data ?? []).filter((t) => t.unread).length
}
