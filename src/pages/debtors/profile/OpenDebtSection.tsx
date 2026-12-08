import { useState } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { Amount } from '../../../components/ui/Amount'
import { IconButton } from '../../../components/ui/IconButton'
import { fmtMoney } from '../../../lib/format'
import { openHistory, openHow, openNumbers, relDay } from '../../../lib/openDebt'
import type { DebtWithInstallments } from '../../../hooks/debts/useDebtsByDebtor'
import type { OpenDebtMode } from '../../../components/shared/OpenDebtSheet'

interface OpenDebtSectionProps {
  debt: DebtWithInstallments
  today: string
  /** Archived person: no Abater / Somar. */
  readOnly?: boolean
  onAct: (mode: OpenDebtMode) => void
  /** The ⋯ sheet (Quitar, Editar…). */
  onActions: () => void
  highlight?: boolean
}

const SHOWN = 3

/**
 * A debt without a due date on a creditor's profile (item 76): "∞ Sem
 * vencimento · veio por Pix", what is left, a bar of what was paid, the last
 * records (Abateu / Somou) and the two actions.
 */
export function OpenDebtSection({ debt, today, readOnly, onAct, onActions, highlight = false }: OpenDebtSectionProps) {
  const [all, setAll] = useState(false)
  const n = openNumbers(debt)
  const hist = openHistory(debt)
  const shown = all ? hist : hist.slice(0, SHOWN)
  const title = debt.description || 'Dívida sem vencimento'

  return (
    <section id={`divida-${debt.id}`} className="lt-dsec lt-osec" data-highlight={highlight || undefined} aria-labelledby={`divida-h-${debt.id}`}>
      <div className="lt-dsec-h">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 id={`divida-h-${debt.id}`} className="lt-dsec-t">
            <button type="button" className="lt-dsec-tbtn" aria-haspopup="dialog" onClick={onActions}>{title}</button>
          </h3>
          <div className="lt-dsec-s lt-osec-s">∞ Sem vencimento · veio {openHow(debt.type)}</div>
        </div>
        <div className="lt-dsec-left">
          <div className="lt-dsec-v"><Amount value={n.left / 100} /></div>
          <div className="lt-dsec-k">restam</div>
        </div>
        <IconButton name="dots" size={16} label={`Ações da dívida ${title}`} onClick={onActions} />
      </div>
      <div className="lt-dsec-bar" aria-hidden="true"><span style={{ width: `${n.total ? (n.paid / n.total) * 100 : 0}%` }} /></div>
      <div className="lt-osec-paid">
        Já pagou {fmtMoney(n.paid / 100)} de {fmtMoney(n.total / 100)}
        {hist.length ? '' : ' · nenhum abatimento ainda'}
      </div>
      {shown.length > 0 && (
        <ul className="lt-osec-list" aria-label={`Registros de ${title}`}>
          {shown.map((e) => (
            <li key={`${e.kind}-${e.id}`} className="lt-osec-row" data-kind={e.kind}>
              <span className="lt-osec-ic" aria-hidden="true"><Icon name={e.kind === 'pay' ? 'check' : 'plus'} size={12} strokeWidth={3} /></span>
              <span className="lt-osec-t">{e.kind === 'pay' ? 'Abateu' : 'Somou'} · {relDay(e.on, today)}</span>
              <span className="lt-osec-v">{e.kind === 'pay' ? '−' : '+'} {fmtMoney(e.amount / 100)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="lt-dsec-foot lt-osec-foot">
        {hist.length > SHOWN ? (
          <button type="button" className="lt-more-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'Mostrar menos' : `Ver os ${hist.length} registros`}
            <Icon name="chevronDown" size={16} style={all ? { transform: 'rotate(180deg)' } : undefined} />
          </button>
        ) : (
          <span />
        )}
        {!readOnly && (
          <span className="lt-osec-acts">
            <button type="button" className="lt-chip" onClick={() => onAct('add')} aria-label={`Somar à dívida ${title}`}>
              <Icon name="plus" size={16} /> Somar
            </button>
            <button type="button" className="lt-chip lt-osec-pay" onClick={() => onAct('pay')} aria-label={`Abater da dívida ${title}`}>
              <Icon name="wallet" size={16} /> Abater
            </button>
          </span>
        )}
      </div>
    </section>
  )
}
