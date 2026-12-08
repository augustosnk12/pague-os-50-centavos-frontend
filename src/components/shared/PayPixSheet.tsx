import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { PixQr } from './PixQr'
import { useToast } from '../../contexts/ToastContext'
import { batchCandidates } from '../../lib/batch'
import { brCode } from '../../lib/pix'
import { maskPixKey, PIX_TYPES } from '../../lib/pixKey'
import { pixOptions, type PixOption, type PixPick } from '../../lib/payPix'
import { openNumbers } from '../../lib/openDebt'
import { amountWidth, formatCents, parseCurrencyDigits } from '../../lib/currency'
import { localToday } from '../../lib/date'
import { fmtMoney } from '../../lib/format'
import type { Debtor } from '../../types/debtor'
import type { DebtWithInstallments } from '../../hooks/debts/useDebtsByDebtor'

interface PayPixSheetProps {
  open: boolean
  creditor: Debtor
  debts: DebtWithInstallments[]
  onClose: () => void
  /** No key yet: "Adicionar chave Pix" opens the creditor's form. */
  onAddKey: () => void
  /** "Já paguei · registrar": the installments the chosen amount pays. */
  onPaid: (option: PixOption) => void
  /** "Já paguei" on a debt without a due date (item 76): its "Abater", with this amount (cents). */
  onPaidOpen: (debt: DebtWithInstallments, cents: number) => void
}

type Pick = PixPick | 'open'

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

/**
 * "Pagar com Pix" (item 75), on a creditor's profile in place of "Cobrar":
 * Atrasado · Próxima · Tudo, then the creditor's key, the QR Code and the
 * copia e cola with that amount. With a debt without a due date (item 76,
 * decision D3) there is also "Abater", any amount. The app does not pay: it
 * prepares the Pix, and "Já paguei · registrar" records it once paid.
 */
export function PayPixSheet({ open, creditor, debts, onClose, onAddKey, onPaid, onPaidOpen }: PayPixSheetProps) {
  const { showToast } = useToast()
  const options = pixOptions(batchCandidates(debts, localToday()))
  const openDebts = debts.filter((d) => d.openEnded && openNumbers(d).left > 0)
  const [pick, setPick] = useState<Pick>('late')
  const [openId, setOpenId] = useState('')
  const [openCents, setOpenCents] = useState('')

  const isOpen = (pick === 'open' || !options.length) && openDebts.length > 0
  const chosen = isOpen ? undefined : (options.find((o) => o.id === pick) ?? options[0])
  const openDebt = openDebts.find((d) => d.id === openId) ?? openDebts[0]
  const openLeft = openDebt ? openNumbers(openDebt).left : 0
  const typed = parseInt(openCents || '0', 10)
  const over = isOpen && typed > openLeft
  const cents = isOpen ? (over ? 0 : typed) : (chosen?.cents ?? 0)

  const first = firstName(creditor.name)
  const key = creditor.pixKey && creditor.pixKeyType ? creditor.pixKey : ''
  const type = PIX_TYPES.find((x) => x.id === creditor.pixKeyType)
  const code = key && cents > 0 ? brCode({ key, name: creditor.name, amount: cents / 100 }) : ''

  const copy = (text: string, done: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => showToast(done, { icon: 'check' }),
      () => showToast('Não foi possível copiar. Selecione e copie.', { icon: 'alert' }),
    )

  const choices: { value: Pick; label: string; value2: string }[] = [
    ...options.map((o) => ({ value: o.id as Pick, label: o.label, value2: fmtMoney(o.cents / 100) })),
    ...(openDebts.length && options.length ? [{ value: 'open' as Pick, label: 'Abater', value2: 'valor livre' }] : []),
  ]

  const paid = () => {
    if (isOpen && openDebt && cents > 0) return onPaidOpen(openDebt, cents)
    if (chosen) onPaid(chosen)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Pagar ${first}`}
      footer={
        (chosen || isOpen) && (
          <button type="button" className="lt-btn-lg" data-variant="primary" onClick={paid} disabled={cents <= 0}>
            <Icon name="check" size={16} /> Já paguei · registrar{cents > 0 ? ` ${fmtMoney(cents / 100)}` : ''}
          </button>
        )
      }
    >
      <div className="lt-df">
        {choices.length > 1 && (
          <Segmented
            label="Quanto pagar"
            className="lt-ppx-seg"
            value={isOpen ? 'open' : (chosen?.id ?? 'all')}
            onChange={setPick}
            options={choices.map((c) => ({
              value: c.value,
              ariaLabel: `${c.label}, ${c.value2}`,
              label: (
                <>
                  <span>{c.label}</span>
                  <span className="lt-ppx-v">{c.value2}</span>
                </>
              ),
            }))}
          />
        )}

        {isOpen && (
          <div className="lt-amt-box">
            {openDebts.length > 1 && (
              <div className="lt-df-chips" role="group" aria-label="De qual dívida">
                {openDebts.map((d) => (
                  <button key={d.id} type="button" className="lt-chip" aria-pressed={d.id === openDebt?.id} onClick={() => setOpenId(d.id)}>
                    {d.description || 'Sem descrição'}
                  </button>
                ))}
              </div>
            )}
            <label className="lt-amt-input">
              <span className="lt-amt-cur" aria-hidden="true">R$</span>
              <input
                value={formatCents(openCents)}
                onChange={(e) => setOpenCents(parseCurrencyDigits(e.target.value))}
                inputMode="numeric"
                placeholder="0,00"
                aria-label="Quanto vai abater"
                aria-describedby="lt-ppx-open"
                style={{ width: amountWidth(formatCents(openCents)) }}
              />
            </label>
            <div className="lt-amt-chips">
              <button type="button" className="lt-chip" aria-pressed={typed > 0 && typed === openLeft} onClick={() => setOpenCents(String(openLeft))}>
                Tudo · {fmtMoney(openLeft / 100)}
              </button>
            </div>
            <div id="lt-ppx-open" className="lt-bt-sum" role="status" style={{ color: over ? 'var(--overdue)' : 'var(--text-muted)' }}>
              {over
                ? `Passa do que falta (${fmtMoney(openLeft / 100)}).`
                : `${openDebt?.description || 'Dívida sem vencimento'} · sem vencimento · restam ${fmtMoney(openLeft / 100)}`}
            </div>
          </div>
        )}

        {key ? (
          <>
            <div className="lt-ppx-key">
              <Icon name="zap" size={16} />
              <span className="lt-ppx-key-t">
                <span className="lt-ppx-key-l">Chave {type?.label ?? 'Pix'}</span>
                <span className="lt-ppx-key-v">{creditor.pixKeyType ? maskPixKey(creditor.pixKeyType, key) : key}</span>
              </span>
              <button type="button" className="lt-chip" onClick={() => copy(key, 'Chave Pix copiada')}>
                Copiar chave
              </button>
            </div>
            {code ? (
              <>
                <div className="lt-coffee-qr">
                  <PixQr code={code} label={`QR Code Pix de ${fmtMoney(cents / 100)} para ${creditor.name}`} />
                  <div className="lt-set-t" style={{ marginTop: 8 }}>Pix · {fmtMoney(cents / 100)} · para {creditor.name}</div>
                  <div className="lt-set-s">No app do banco: Pix → Ler QR Code</div>
                </div>
                <button type="button" className="lt-btn-lg" data-variant="secondary" onClick={() => copy(code, 'Código Pix copiado · cole no app do banco')}>
                  <Icon name="copy" size={16} /> Copiar código Pix
                </button>
              </>
            ) : (
              isOpen && (
                <div className="lt-coffee-qr" data-empty>
                  <div className="lt-set-s">Digite quanto vai abater para gerar o código Pix</div>
                </div>
              )
            )}
          </>
        ) : (
          <div className="lt-ppx-none" role="note">
            <span>{first} ainda não tem chave Pix cadastrada.</span>
            <button type="button" className="lt-more-link" style={{ padding: 0 }} onClick={onAddKey}>
              Adicionar chave Pix
            </button>
          </div>
        )}

        <p className="lt-set-note" style={{ margin: 0 }}>
          O app não faz o pagamento: ele só prepara o Pix. Depois de pagar no banco, registre aqui para {isOpen ? 'o valor sair da dívida' : 'a parcela sair da lista'}.
        </p>
      </div>
    </Modal>
  )
}
