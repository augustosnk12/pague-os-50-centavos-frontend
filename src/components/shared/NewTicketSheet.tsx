import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Modal } from '../ui/Modal'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { useOpenTicket } from '../../hooks/tickets/useTickets'
import { KINDS, TICKET_LIMITS, kindOf, techMeta } from '../../lib/tickets'
import { recentScreens } from '../../lib/recentScreens'
import { getApiError } from '../../lib/api'
import { translateApiError } from '../../lib/utils'
import type { TicketKind } from '../../api/tickets.api'

/**
 * "Novo chamado" (item 77): Sobre o quê? · Mensagem (10 to 2,000 characters,
 * with a counter) · on "Erro", "Enviar detalhes técnicos" (on by default:
 * version, browser, screen size and the last screens opened, never names or amounts). It says
 * how many tickets were opened today (3 per day). After sending: "Chamado #N
 * aberto" with "Ver chamado".
 */
export function NewTicketSheet({ open, onClose, openedToday }: { open: boolean; onClose: () => void; openedToday: number }) {
  const navigate = useNavigate()
  const send = useOpenTicket()
  const [kind, setKind] = useState<TicketKind>('IDEA')
  const [text, setText] = useState('')
  const [tech, setTech] = useState(true)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  // Fresh each time it opens.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setKind('IDEA')
      setText('')
      setTech(true)
      setErr('')
      setSent(null)
    }
  }

  const ok = text.trim().length >= TICKET_LIMITS.newMin
  const submit = () => {
    if (!ok || send.isPending) return document.getElementById('tk-new-text')?.focus()
    setErr('')
    // The screens opened before Fale comigo (never the page title: it can carry a person's name).
    const screen = recentScreens()
    send.mutate(
      { kind, message: text.trim(), meta: kind === 'BUG' && tech ? techMeta(screen, __APP_VERSION__) : null },
      {
        onSuccess: (t) => setSent(t.number),
        onError: (e) => setErr(translateApiError(getApiError(e), 'Não foi possível enviar. Tente de novo.')),
      },
    )
  }

  if (sent !== null) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Chamado aberto"
        footer={
          <>
            <button type="button" className="lt-btn-lg" data-variant="secondary" onClick={onClose}>Fechar</button>
            <button type="button" className="lt-btn-lg" data-variant="primary" onClick={() => { onClose(); navigate(`/fale-comigo/${sent}`) }}>Ver chamado</button>
          </>
        }
      >
        <div className="lt-tk-done" role="status">
          <span className="lt-tk-done-ic" aria-hidden="true"><Icon name="check" size={24} strokeWidth={2.6} /></span>
          <p>
            Chamado <b>#{sent}</b> aberto. Obrigado! Eu leio todas e respondo assim que possível. Você recebe um aviso por e-mail e acompanha em Fale comigo.
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo chamado"
      footer={
        <button type="button" className="lt-btn-lg" data-variant="primary" aria-disabled={!ok || send.isPending || undefined} onClick={submit}>
          <Icon name="send" size={16} /> {send.isPending ? 'Enviando…' : 'Enviar'}
        </button>
      }
    >
      <div className="lt-df">
        <p className="lt-del-p" style={{ padding: 0 }}>Encontrou um erro, tem uma ideia ou ficou com dúvida? Quem lê é quem desenvolve o app.</p>
        <div>
          <div className="lt-flabel" id="tk-kind-l">Sobre o quê?</div>
          <Segmented labelledBy="tk-kind-l" value={kind} options={KINDS.map((k) => ({ value: k.id, label: k.label }))} onChange={setKind} />
        </div>
        <div>
          <label className="lt-flabel" htmlFor="tk-new-text">Mensagem <span aria-hidden="true" style={{ color: 'var(--overdue)' }}>*</span></label>
          <textarea
            id="tk-new-text"
            className="lt-tk-text"
            rows={5}
            value={text}
            maxLength={TICKET_LIMITS.max}
            onChange={(e) => setText(e.target.value.slice(0, TICKET_LIMITS.max))}
            placeholder={kindOf(kind).placeholder}
            aria-describedby="tk-new-help tk-new-count"
            aria-required="true"
          />
          <div className="lt-tk-cmeta">
            <span id="tk-new-help">
              {ok
                ? `Até ${TICKET_LIMITS.perDay} chamados por dia · hoje: ${openedToday} de ${TICKET_LIMITS.perDay}`
                : `Pelo menos ${TICKET_LIMITS.newMin} caracteres · até ${TICKET_LIMITS.perDay} chamados por dia`}
            </span>
            <span id="tk-new-count" className="lt-tk-count">{text.length}/{TICKET_LIMITS.max}</span>
          </div>
        </div>
        {kind === 'BUG' && (
          <button type="button" role="switch" aria-checked={tech} className="lt-switch-row" onClick={() => setTech((v) => !v)}>
            <Icon name="info" size={20} />
            <span style={{ flex: 1, textAlign: 'left' }}>
              <span className="lt-switch-t">Enviar detalhes técnicos</span>
              <span className="lt-switch-s">Versão {__APP_VERSION__}, navegador, tamanho da tela e as últimas telas que você abriu. Nunca nomes ou valores.</span>
            </span>
            <span className="lt-switch" aria-hidden="true"><span /></span>
          </button>
        )}
        {err && <div className="lt-field-error" role="alert">{err}</div>}
      </div>
    </Modal>
  )
}
