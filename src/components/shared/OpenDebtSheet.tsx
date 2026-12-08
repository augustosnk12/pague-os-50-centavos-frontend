import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { PaidOnField } from './PaidOnField'
import { useToast } from '../../contexts/ToastContext'
import { useRegisterPayment } from '../../hooks/installments/useRegisterPayment'
import { useDeletePayment } from '../../hooks/installments/useDeletePayment'
import { useAddAdjustment, useDeleteAdjustment } from '../../hooks/debts/useDebtAdjustment'
import { amountWidth, formatCents, parseCurrencyDigits } from '../../lib/currency'
import { localToday } from '../../lib/date'
import { fmtMoney } from '../../lib/format'
import { getApiError } from '../../lib/api'
import { translateApiError } from '../../lib/utils'
import { failedSave } from '../../lib/saveError'
import { openNumbers } from '../../lib/openDebt'
import type { Debtor } from '../../types/debtor'
import type { DebtWithInstallments } from '../../hooks/debts/useDebtsByDebtor'

export type OpenDebtMode = 'pay' | 'add'

export interface OpenDebtTarget {
  debt: DebtWithInstallments
  mode: OpenDebtMode
  /** Starts with this amount (cents), e.g. from "Pagar com Pix". */
  cents?: number
}

interface OpenDebtSheetProps {
  target: OpenDebtTarget | null
  creditor: Debtor
  onClose: () => void
}

/**
 * "Abater" and "Somar" on a debt without a due date (item 76). Abater takes
 * any amount up to what is left ("Tudo" fills it) and is a normal payment;
 * reaching zero pays it off. Somar is for when more was borrowed. Both say
 * how it will be after, and the toast offers "Desfazer".
 */
export function OpenDebtSheet({ target, creditor, onClose }: OpenDebtSheetProps) {
  const today = localToday()
  const { showToast } = useToast()
  const pay = useRegisterPayment()
  const unpay = useDeletePayment()
  const add = useAddAdjustment()
  const unadd = useDeleteAdjustment()

  // Keep the last target while the sheet plays its closing animation; fresh fields each time it opens.
  const [last, setLast] = useState(target)
  const [cents, setCents] = useState('')
  const [date, setDate] = useState(today)
  if (target && target !== last) {
    setLast(target)
    setCents(target.cents ? String(target.cents) : '')
    setDate(today)
  }
  const t = target ?? last
  if (!t) return null

  const isAdd = t.mode === 'add'
  const n = openNumbers(t.debt)
  const amount = parseInt(cents || '0', 10)
  const over = !isAdd && amount > n.left
  const after = isAdd ? n.left + amount : Math.max(0, n.left - amount)
  const paysOff = !isAdd && amount > 0 && amount === n.left
  const desc = t.debt.description || 'Dívida sem vencimento'
  const busy = pay.isPending || add.isPending
  const ok = amount > 0 && !over && !!date && !busy && (isAdd || !!n.installmentId)
  const fail = (fallback: string) => (e: unknown) => showToast(translateApiError(getApiError(e), fallback), { icon: 'alert' })

  const confirm = () => {
    if (!ok) return
    const value = amount / 100
    if (isAdd) {
      add.mutate({ debtId: t.debt.id, amount: value, adjustedAt: date }, {
        onSuccess: (a) => {
          onClose()
          showToast(`Somado ${fmtMoney(value)} · ${fmtMoney(after / 100)} em aberto`, {
            icon: 'check',
            action: { label: 'Desfazer', onClick: () => unadd.mutate({ debtId: t.debt.id, adjustmentId: a.id }, { onError: fail('Não foi possível desfazer.') }) },
          })
        },
        onError: failedSave(showToast, `somar ${fmtMoney(value)}`, confirm),
      })
      return
    }
    const installmentId = n.installmentId!
    pay.mutate({ id: installmentId, body: { amount: value, paidAt: date } }, {
      onSuccess: ({ payment }) => {
        onClose()
        showToast(paysOff ? `${desc} quitada` : `Abatido ${fmtMoney(value)} · restam ${fmtMoney(after / 100)}`, {
          icon: 'check',
          status: paysOff ? 'PAID' : undefined,
          action: { label: 'Desfazer', onClick: () => unpay.mutate({ installmentId, paymentId: payment.id }, { onError: fail('Não foi possível desfazer.') }) },
        })
      },
      onError: failedSave(showToast, `abater ${fmtMoney(value)}`, confirm),
    })
  }

  const title = isAdd ? 'Somar à dívida' : 'Abater'
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={`${title} · ${desc}`}
      head={(titleId, close) => (
        <div className="lt-pay-head">
          <Avatar name={creditor.name} size={36} hue={creditor.avatarHue} emoji={creditor.avatarEmoji} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} className="lt-pay-name">
              {title}
              <span className="lt-sr-only"> · {desc}</span>
            </h2>
            <div className="lt-pay-sub">
              <span className="lt-pay-desc">{creditor.name} · {desc}</span>
              <span className="lt-pay-rest"> · restam {fmtMoney(n.left / 100)}</span>
            </div>
          </div>
          <IconButton name="x" onClick={close} label="Fechar" />
        </div>
      )}
      footer={
        <button type="button" className="lt-btn-lg" data-variant="primary" onClick={confirm} disabled={!ok}>
          <Icon name={isAdd ? 'plus' : 'check'} size={16} />
          {busy ? 'Salvando…' : `${isAdd ? 'Somar' : paysOff ? 'Abater e quitar' : 'Abater'}${amount > 0 ? ` · ${fmtMoney(amount / 100)}` : ''}`}
        </button>
      }
    >
      <div className="lt-pay-body">
        <div className="lt-amt-box">
          <label className="lt-amt-input">
            <span className="lt-amt-cur" aria-hidden="true">R$</span>
            <input
              value={formatCents(cents)}
              onChange={(e) => setCents(parseCurrencyDigits(e.target.value))}
              inputMode="numeric"
              placeholder="0,00"
              aria-label={isAdd ? 'Valor a somar' : 'Valor pago'}
              aria-describedby="lt-od-after"
              style={{ width: amountWidth(formatCents(cents)) }}
            />
          </label>
          {!isAdd && (
            <div className="lt-amt-chips">
              <button type="button" className="lt-chip" aria-pressed={paysOff} onClick={() => setCents(String(n.left))}>
                Tudo · {fmtMoney(n.left / 100)}
              </button>
            </div>
          )}
          <div id="lt-od-after" className="lt-bt-sum" role="status" style={{ color: over ? 'var(--overdue)' : paysOff ? 'var(--paid)' : 'var(--text-muted)' }}>
            {amount <= 0
              ? isAdd
                ? 'Pegou mais emprestado? O saldo aumenta e fica no histórico.'
                : 'Qualquer valor, sem parcela nem data certa.'
              : over
                ? `Passa do que falta (${fmtMoney(n.left / 100)}). Use “Tudo” ou um valor menor.`
                : isAdd
                  ? `Depois: ${fmtMoney(after / 100)} em aberto`
                  : paysOff
                    ? 'Quita a dívida'
                    : `Depois: restam ${fmtMoney(after / 100)}`}
          </div>
        </div>
        {/* A new key each time it opens: back to "Hoje". */}
        <PaidOnField key={`${t.debt.id}-${t.mode}-${!!target}`} today={today} onChange={setDate} label={isAdd ? 'Quando' : 'Pago em'} />
      </div>
    </Modal>
  )
}
