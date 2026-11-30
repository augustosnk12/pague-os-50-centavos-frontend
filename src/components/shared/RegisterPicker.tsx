import { useMemo, useState } from 'react'
import { Modal } from '../ui/Modal'
import { Icon } from '../ui/Icon'
import { ListGroup } from '../ui/ListGroup'
import { InstallmentLine } from './InstallmentLine'
import { PaymentSheet } from './PaymentSheet'
import { useInstallmentsPeriod } from '../../hooks/installments/useInstallmentsPeriod'
import { localToday } from '../../lib/date'
import { remainingCents, daysUntil } from '../../lib/installmentTag'
import { paymentTarget, type PaymentTarget } from '../../lib/paymentTarget'
import type { InstallmentEnriched } from '../../types/installment'
import { matchesTerm } from '../../lib/searchMatch'
import { ListRow, RowText } from '../ui/ListRow'
import { Avatar } from '../ui/Avatar'
import { Money } from '../ui/Money'
import { OpenDebtSheet, type OpenDebtTarget } from './OpenDebtSheet'
import { useDashboardOverview } from '../../hooks/dashboard/useDashboardOverview'
import { fmtMoney } from '../../lib/format'
import type { Debtor } from '../../types/debtor'
import type { DebtType } from '../../types/debt'
import type { DebtWithInstallments } from '../../hooks/debts/useDebtsByDebtor'

/** A debt without a due date (item 76) from the Painel data, in the shape the Abater sheet takes. */
function openTarget(i: InstallmentEnriched): { target: OpenDebtTarget; creditor: Debtor } {
  const p = i.debt.debtor
  const debt = {
    id: i.debt.id,
    description: i.debt.description,
    type: i.debt.type as DebtType,
    totalAmount: i.amount,
    debtorId: i.debt.debtorId,
    createdAt: '',
    openEnded: true,
    adjustments: [],
    installments: [{ ...i, payments: i.payments ?? [] }],
  } as DebtWithInstallments
  const creditor = { id: i.debt.debtorId, name: p?.name ?? '', avatarHue: p?.avatarHue ?? null, avatarEmoji: p?.avatarEmoji ?? null } as Debtor
  return { target: { debt, mode: 'pay' }, creditor }
}


interface RegisterPickerProps {
  open: boolean
  onClose: () => void
}

/**
 * "Registrar pagamento" (improvements 28 and 29): every open installment of
 * this month and every overdue one, overdue first, with a filter by name or
 * debt; picking one opens the payment sheet. Debts without a due date
 * (item 76, "Eu devo") come after them, apart: picking one opens its Abater.
 */
export function RegisterPicker({ open, onClose }: RegisterPickerProps) {
  const today = localToday()
  const [q, setQ] = useState('')
  const [target, setTarget] = useState<PaymentTarget | null>(null)
  const query = useInstallmentsPeriod({ period: 'month', date: today, today })
  // Same data as the Painel (already cached there): its debts without a due date.
  const overview = useDashboardOverview(today)
  const [abate, setAbate] = useState<{ target: OpenDebtTarget | null; creditor: Debtor } | null>(null)

  const list = useMemo(() => {
    const open = (query.data ?? []).filter((i) => remainingCents(i) > 0)
    const match = (i: InstallmentEnriched) => matchesTerm(`${i.debt?.debtor?.name ?? ''} ${i.debt?.description ?? ''}`, q)
    const late = (i: InstallmentEnriched) => daysUntil(i.dueDate, today) < 0
    return open
      .filter(match)
      .sort((a, b) => Number(late(b)) - Number(late(a)) || (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
  }, [query.data, q, today])
  const openEnded = (overview.data?.openEnded?.items ?? []).filter(
    (i) => remainingCents(i) > 0 && matchesTerm(`${i.debt?.debtor?.name ?? ''} ${i.debt?.description ?? ''}`, q),
  )

  const close = () => {
    setQ('')
    onClose()
  }

  return (
    <>
      <Modal open={open} onClose={close} title="Registrar pagamento">
        <div className="lt-search-field">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou dívida…" aria-label="Buscar parcela por nome ou dívida" />
        </div>
        {query.isLoading ? (
          <div aria-busy="true">
            <span className="lt-sr-only">Carregando parcelas…</span>
            <div className="lt-skel" style={{ height: 160, borderRadius: 'var(--r-lg)' }} />
          </div>
        ) : list.length || openEnded.length ? (
          <div className="lt-pick-scroll">
            {list.length > 0 && <ListGroup label="Parcelas em aberto">
              {list.map((i) => (
                <InstallmentLine
                  key={i.id}
                  inst={i}
                  today={today}
                  onOpen={(inst) => {
                    setTarget(paymentTarget(inst))
                    close()
                  }}
                />
              ))}
            </ListGroup>}
            {openEnded.length > 0 && (
              <>
                <div className="lt-pick-h">∞ Sem vencimento</div>
                <ListGroup label="Dívidas sem vencimento">
                  {openEnded.map((i) => {
                    const left = remainingCents(i) / 100
                    const desc = i.debt.description || 'Dívida sem vencimento'
                    const name = i.debt.debtor?.name ?? ''
                    return (
                      <ListRow
                        key={i.id}
                        label={`Abater: ${name}, ${desc}, sem vencimento, restam ${fmtMoney(left)}`}
                        onClick={() => {
                          setAbate(openTarget(i))
                          close()
                        }}
                      >
                        <Avatar name={name} size={36} hue={i.debt.debtor?.avatarHue} emoji={i.debt.debtor?.avatarEmoji} />
                        <RowText title={name} sub={`${desc} · sem vencimento`} />
                        <span aria-hidden="true"><Money value={left} size={14.5} /></span>
                        <Icon name="chevronRight" size={16} style={{ color: "var(--text-faint)" }} />
                      </ListRow>
                    )
                  })}
                </ListGroup>
              </>
            )}
          </div>
        ) : (
          <p className="lt-pick-empty">{q.trim() ? 'Nenhuma parcela em aberto com esse nome.' : 'Nada em aberto neste mês. 🎉'}</p>
        )}
      </Modal>
      <PaymentSheet target={target} onClose={() => setTarget(null)} />
      {abate && <OpenDebtSheet target={abate.target} creditor={abate.creditor} onClose={() => setAbate((a) => (a ? { ...a, target: null } : a))} />}
    </>
  )
}
