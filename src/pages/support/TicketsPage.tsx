import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader'
import { ListGroup } from '../../components/ui/ListGroup'
import { ListRow } from '../../components/ui/ListRow'
import { Icon } from '../../components/ui/Icon'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Button } from '../../components/ui/Button'
import { NewTicketSheet } from '../../components/shared/NewTicketSheet'
import { TicketReply, TicketStatusBadge, TicketThread } from '../../components/shared/TicketThread'
import { useCloseTicket, useMyTicket, useMyTickets, useReplyTicket } from '../../hooks/tickets/useTickets'
import { useToast } from '../../contexts/ToastContext'
import { TICKET_LIMITS, kindOf, openedToday, subjectOf, userStatus, whenLabel } from '../../lib/tickets'
import { localToday } from '../../lib/date'
import { getApiError } from '../../lib/api'
import { translateApiError } from '../../lib/utils'

export const NEW_FULL = `Você já abriu ${TICKET_LIMITS.perDay} chamados hoje, o limite por dia. Amanhã você pode abrir outro; até lá, responda num chamado que já existe.`
export const REPLY_FULL = `Você já enviou ${TICKET_LIMITS.repliesPerDay} respostas hoje, o limite por dia. Amanhã você pode responder de novo.`

/**
 * Fale comigo (item 77): the person's tickets. "Novo chamado" stops at the
 * daily limit (3) and says why; the API enforces it too.
 */
export function TicketsPage() {
  const navigate = useNavigate()
  const today = localToday()
  const q = useMyTickets()
  const [newOpen, setNewOpen] = useState(false)
  const list = q.data ?? []
  const opened = openedToday(list)
  const full = opened >= TICKET_LIMITS.perDay

  return (
    <main className="lt-page lt-set">
      <PageHeader
        back={{ label: 'Configurações', onClick: () => navigate('/settings') }}
        title="Fale comigo"
        sub="Sugestões, erros e dúvidas. Quando eu responder, você recebe um aviso por e-mail e a conversa continua aqui."
        keepSub
        action={
          <Button icon="plus" size="sm" aria-disabled={full || undefined} onClick={() => (full ? undefined : setNewOpen(true))}>
            Novo chamado
          </Button>
        }
      />
      {full && (
        <div className="lt-tk-note" role="status" style={{ marginBottom: 14 }}>
          <Icon name="clock" size={16} /> <span>{NEW_FULL}</span>
        </div>
      )}

      {q.isError && !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} retrying={q.isFetching} />
      ) : q.isLoading ? (
        <div className="lt-skel" style={{ height: 140, borderRadius: 'var(--r-lg)' }} aria-busy="true" />
      ) : list.length ? (
        <ListGroup label="Seus chamados">
          {list.map((t) => {
            const k = kindOf(t.kind)
            const st = userStatus(t.status)
            const subject = subjectOf(t.preview ?? '')
            return (
              <ListRow
                key={t.number}
                label={`Chamado ${t.number}, ${k.label}: ${subject}. ${st[0]}${t.unread ? ', resposta nova' : ''}. ${whenLabel(t.lastMessageAt, today)}`}
                onClick={() => navigate(`/fale-comigo/${t.number}`)}
              >
                <span className="lt-set-ic" aria-hidden="true"><Icon name={k.icon} size={16} /></span>
                <div className="lt-lrow-main" aria-hidden="true">
                  <div className="lt-lrow-name lt-tk-subj">
                    {t.unread && <span className="lt-tk-dot" />}
                    <span>{subject}</span>
                  </div>
                  <div className="lt-tk-line2">
                    <span>#{t.number} · {k.label} · {whenLabel(t.lastMessageAt, today)}</span>
                    <TicketStatusBadge status={st} />
                  </div>
                </div>
                <Icon name="chevronRight" size={16} />
              </ListRow>
            )
          })}
        </ListGroup>
      ) : (
        <EmptyState
          icon="mail"
          title="Nenhum chamado ainda"
          sub="Encontrou um erro, tem uma ideia ou uma dúvida? Abra um chamado."
          action={<Button icon="plus" onClick={() => setNewOpen(true)}>Novo chamado</Button>}
        />
      )}

      <NewTicketSheet open={newOpen} onClose={() => setNewOpen(false)} openedToday={opened} />
    </main>
  )
}

/** One ticket as a conversation, with "Responder" and "Encerrar chamado". */
export function TicketPage() {
  const navigate = useNavigate()
  const { numero } = useParams()
  const n = Number(numero) || 0
  const today = localToday()
  const { showToast } = useToast()
  const q = useMyTicket(n)
  const reply = useReplyTicket()
  const close = useCloseTicket()
  const [full, setFull] = useState(false)
  const t = q.data
  const back = { label: 'Fale comigo', onClick: () => navigate('/fale-comigo') }

  if (q.isError && !t) {
    const missing = (q.error as { response?: { status?: number } } | null)?.response?.status === 404
    return (
      <main className="lt-page">
        <PageHeader back={back} title="Chamado" />
        {missing ? <EmptyState icon="search" title="Chamado não encontrado" sub="Ele pode ser de outra conta." /> : <ErrorState onRetry={() => void q.refetch()} retrying={q.isFetching} />}
      </main>
    )
  }
  if (!t) return <main className="lt-page" aria-busy="true"><div className="lt-skel" style={{ height: 200, borderRadius: 'var(--r-lg)' }} /></main>

  const k = kindOf(t.kind)
  const first = t.messages?.[0]?.body ?? ''
  const send = async (text: string) => {
    try {
      await reply.mutateAsync({ n, message: text })
      showToast('Resposta enviada · eu recebo um aviso', { icon: 'check' })
      return true
    } catch (e) {
      const msg = getApiError(e)
      if (msg === 'Too many replies today') setFull(true)
      else showToast(translateApiError(msg, 'Não foi possível enviar. Tente de novo.'), { icon: 'alert' })
      return false
    }
  }

  return (
    <main className="lt-page lt-set">
      <PageHeader back={back} title={subjectOf(first)} />
      <div className="lt-tk-head">
        <span>#{t.number} · {k.label}</span>
        <TicketStatusBadge status={userStatus(t.status)} />
      </div>
      <TicketThread number={t.number} messages={t.messages ?? []} side="user" today={today} />
      {t.status === 'CLOSED' && (
        <div className="lt-tk-note" style={{ marginTop: 14 }}><Icon name="check" size={16} /> <span>Chamado encerrado. Responder abre de novo.</span></div>
      )}
      <TicketReply
        id="tk-reply"
        hint="Eu recebo um aviso e respondo por aqui. Você recebe um e-mail quando eu responder."
        busy={reply.isPending}
        full={full ? REPLY_FULL : null}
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
          <Icon name="check" size={16} /> Encerrar chamado · já resolveu
        </button>
      )}
    </main>
  )
}
