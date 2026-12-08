import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { StatusBadge, type BadgeTone } from '../ui/StatusBadge'
import { TICKET_LIMITS, whenLabel, type StatusTone } from '../../lib/tickets'
import type { TicketMessage } from '../../api/tickets.api'

const TONE: Record<StatusTone, BadgeTone> = { wait: 'pending', ans: 'paid', closed: 'muted' }

/** "Aguardando resposta" / "Respondido" / "Encerrado" as a pill. */
export function TicketStatusBadge({ status }: { status: [string, StatusTone] }) {
  return <StatusBadge tone={TONE[status[1]]} small>{status[0]}</StatusBadge>
}

/**
 * A ticket as a conversation (item 77). `side` decides whose messages are
 * "mine" (right) and how the other side is named; the admin also sees the
 * technical details of a bug report.
 */
export function TicketThread({ number, messages, side, otherName, today }: {
  number: number
  messages: TicketMessage[]
  side: 'user' | 'admin'
  /** The person's name (admin side). */
  otherName?: string
  today: string
}) {
  return (
    <ol className="lt-tk-thread" aria-label={`Mensagens do chamado #${number}`}>
      {messages.map((m) => {
        const fromAdmin = m.author === 'ADMIN'
        const mine = side === 'admin' ? fromAdmin : !fromAdmin
        const who = fromAdmin ? (side === 'admin' ? 'Você' : 'Pague os 50 centavos') : side === 'admin' ? otherName || 'Pessoa' : 'Você'
        return (
          <li key={m.id} className="lt-tk-msg" data-mine={mine || undefined}>
            <div className="lt-tk-meta">
              <span>{who}</span>
              <span className="lt-tk-when">{whenLabel(m.createdAt, today)}</span>
            </div>
            <div className="lt-tk-bub">{m.body}</div>
            {side === 'admin' && m.meta && (
              <div className="lt-tk-tech">
                <Icon name="info" size={12} /> {m.meta}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * "Responder": 2 to 2,000 characters with a counter. `full` replaces it with
 * the daily-limit notice (the person's side, after the API said 429).
 */
export function TicketReply({ id, hint, busy, full, onSend }: {
  id: string
  hint: string
  busy: boolean
  full?: string | null
  onSend: (text: string) => Promise<boolean>
}) {
  const [text, setText] = useState('')
  if (full) {
    return (
      <div className="lt-tk-reply">
        <div className="lt-tk-note" role="status"><Icon name="clock" size={16} /> <span>{full}</span></div>
      </div>
    )
  }
  const ok = text.trim().length >= TICKET_LIMITS.replyMin && !busy
  const send = async () => {
    if (!ok) return document.getElementById(id)?.focus()
    if (await onSend(text.trim())) setText('')
  }
  return (
    <div className="lt-tk-reply">
      <label className="lt-flabel" htmlFor={id}>Responder</label>
      <textarea
        id={id}
        className="lt-tk-text"
        value={text}
        maxLength={TICKET_LIMITS.max}
        onChange={(e) => setText(e.target.value.slice(0, TICKET_LIMITS.max))}
        placeholder="Escreva sua resposta"
        aria-describedby={`${id}-count ${id}-hint`}
        rows={4}
      />
      <div className="lt-tk-cmeta">
        <span id={`${id}-hint`}>{hint}</span>
        <span id={`${id}-count`} className="lt-tk-count">{text.length}/{TICKET_LIMITS.max}</span>
      </div>
      <button type="button" className="lt-btn-lg" data-variant="primary" aria-disabled={!ok || undefined} onClick={() => void send()}>
        <Icon name="send" size={16} /> {busy ? 'Enviando…' : 'Enviar resposta'}
      </button>
    </div>
  )
}
