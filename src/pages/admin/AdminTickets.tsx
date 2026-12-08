import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader'
import { ListGroup } from '../../components/ui/ListGroup'
import { ListRow } from '../../components/ui/ListRow'
import { Icon } from '../../components/ui/Icon'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { TicketReply, TicketStatusBadge, TicketThread } from '../../components/shared/TicketThread'
import { useAdminClose, useAdminReply, useAdminTicket, useAdminTickets } from '../../hooks/tickets/useTickets'
import { usePlan } from '../../hooks/plan/usePlan'
import { useToast } from '../../contexts/ToastContext'
import { adminStatus, kindOf, subjectOf, whenLabel } from '../../lib/tickets'
import { localToday } from '../../lib/date'
import { getApiError } from '../../lib/api'
import { translateApiError } from '../../lib/utils'
import type { TicketStatus } from '../../api/tickets.api'

const FILTERS: { id: TicketStatus | 'all'; label: string }[] = [
  { id: 'WAITING', label: 'Aguardando você' },
  { id: 'ANSWERED', label: 'Respondidos' },
  { id: 'CLOSED', label: 'Encerrados' },
  { id: 'all', label: 'Todos' },
]

/** Administração → Chamados (item 77): filters with counts, newest activity first. */
export function AdminTicketsTab() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = localToday()
  const f = (FILTERS.find((x) => x.id === params.get('situacao'))?.id ?? 'WAITING') as TicketStatus | 'all'
  const q = useAdminTickets(f === 'all' ? undefined : f, true)
  const counts = q.data?.counts
  const total = counts ? counts.WAITING + counts.ANSWERED + counts.CLOSED : null
  const setF = (id: TicketStatus | 'all') => {
    const next = new URLSearchParams(params)
    if (id === 'WAITING') next.delete('situacao')
    else next.set('situacao', id)
    setParams(next, { replace: true })
  }

  return (
    <>
      <div className="lt-df-chips" role="group" aria-label="Filtrar chamados" style={{ marginBottom: 12 }}>
        {FILTERS.map((x) => (
          <button key={x.id} type="button" className="lt-chip" aria-pressed={f === x.id} onClick={() => setF(x.id)}>
            {x.label}{counts ? ` · ${x.id === 'all' ? total : counts[x.id]}` : ''}
          </button>
        ))}
      </div>
      {q.isError && !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} retrying={q.isFetching} />
      ) : !q.data ? (
        <div className="lt-skel" style={{ height: 140, borderRadius: 'var(--r-lg)' }} aria-busy="true" />
      ) : q.data.items.length ? (
        <ListGroup label="Chamados">
          {q.data.items.map((t) => {
            const k = kindOf(t.kind)
            const st = adminStatus(t.status)
            const who = t.name || t.email
            const subject = subjectOf(t.preview ?? '')
            return (
              <ListRow
                key={t.number}
                label={`Chamado ${t.number} de ${who}, ${t.origin === 'LANDING' ? 'pela landing, ' : ''}${k.label}: ${subject}. ${st[0]}${t.unread ? ', não lido' : ''}`}
                onClick={() => navigate(`/admin/chamados/${t.number}`)}
              >
                <span className="lt-set-ic" aria-hidden="true"><Icon name={k.icon} size={16} /></span>
                <div className="lt-lrow-main" aria-hidden="true">
                  <div className="lt-lrow-name lt-tk-subj">
                    {t.unread && <span className="lt-tk-dot" />}
                    <span>{subject}</span>
                  </div>
                  <div className="lt-tk-line2">
                    <span>#{t.number} · {who} · {k.label} · {whenLabel(t.lastMessageAt, today)}</span>
                    <TicketStatusBadge status={st} />
                    {t.origin === 'LANDING' && <StatusBadge tone="muted" small>Landing</StatusBadge>}
                  </div>
                </div>
                <Icon name="chevronRight" size={16} />
              </ListRow>
            )
          })}
        </ListGroup>
      ) : (
        <EmptyState icon="check" title="Nada por aqui" sub="Nenhum chamado nesta situação." />
      )}
      <p className="lt-set-note" style={{ margin: '8px 4px 0' }}>
        Chamado novo e resposta da pessoa chegam no seu e-mail (só o aviso, com o link). Você responde sempre por aqui; a resposta sai pelo mesmo remetente dos códigos de acesso, nunca do seu e-mail.
      </p>
    </>
  )
}

/** One ticket for the admin: who sent it, the conversation (with technical details), Responder and Encerrar. */
export function AdminTicketPage() {
  const navigate = useNavigate()
  const { numero } = useParams()
  const n = Number(numero) || 0
  const today = localToday()
  const { showToast } = useToast()
  const me = usePlan()
  const isAdmin = !!me.data?.isAdmin
  const q = useAdminTicket(n, isAdmin)
  const reply = useAdminReply()
  const close = useAdminClose()
  const back = { label: 'Administração', onClick: () => navigate('/admin') }

  if (me.isLoading) return <main className="lt-page" aria-busy="true" />
  if (!isAdmin) {
    return (
      <main className="lt-page">
        <EmptyState icon="search" title="Página não encontrada" sub="O endereço pode estar errado ou a página não existe mais." />
      </main>
    )
  }
  const t = q.data
  if (q.isError && !t) {
    const missing = (q.error as { response?: { status?: number } } | null)?.response?.status === 404
    return (
      <main className="lt-page">
        <PageHeader back={back} title="Chamado" />
        {missing ? <EmptyState icon="search" title="Chamado não encontrado" sub="Confira o número." /> : <ErrorState onRetry={() => void q.refetch()} retrying={q.isFetching} />}
      </main>
    )
  }
  if (!t) return <main className="lt-page" aria-busy="true"><div className="lt-skel" style={{ height: 200, borderRadius: 'var(--r-lg)' }} /></main>

  const k = kindOf(t.kind)
  const landing = t.origin === 'LANDING'
  const send = async (text: string) => {
    try {
      await reply.mutateAsync({ n, message: text })
      showToast(`Resposta enviada por e-mail para ${t.email}`, { icon: 'check' })
      return true
    } catch (e) {
      showToast(translateApiError(getApiError(e), 'Não foi possível enviar. Tente de novo.'), { icon: 'alert' })
      return false
    }
  }

  return (
    <main className="lt-page lt-set">
      <PageHeader back={back} title={subjectOf(t.messages?.[0]?.body ?? '')} />
      <div className="lt-tk-head">
        <span>#{t.number} · {k.label} · {t.name || 'Sem nome'} · {t.email}</span>
        <TicketStatusBadge status={adminStatus(t.status)} />
        {landing && <StatusBadge tone="muted" small>Landing</StatusBadge>}
      </div>
      {landing && (
        <div className="lt-tk-note" style={{ marginBottom: 14 }}>
          <Icon name="mail" size={16} /> <span>Veio pela landing: a pessoa não tem conta. Sua resposta vai só por e-mail; para continuar, ela manda outra mensagem pelo site.</span>
        </div>
      )}
      <TicketThread number={t.number} messages={t.messages ?? []} side="admin" otherName={t.name ?? t.email} today={today} />
      <TicketReply
        id="adm-tk-reply"
        hint={`Sai por e-mail para ${t.email} (remetente do app)${landing ? '.' : ' e fica no chamado, no app da pessoa.'}`}
        busy={reply.isPending}
        onSend={send}
      />
      {t.status !== 'CLOSED' && (
        <button
          type="button"
          className="lt-btn-lg lt-tk-close"
          onClick={() =>
            close.mutate(n, {
              onSuccess: () => showToast(`Chamado #${n} encerrado`, { icon: 'check' }),
              onError: (e) => showToast(translateApiError(getApiError(e), 'Não foi possível encerrar.'), { icon: 'alert' }),
            })
          }
        >
          <Icon name="check" size={16} /> Encerrar sem responder
        </button>
      )}
    </main>
  )
}
