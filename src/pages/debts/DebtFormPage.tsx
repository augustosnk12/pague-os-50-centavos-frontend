import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useDebtors } from '../../hooks/debtors/useDebtors'
import { useCreateDebt } from '../../hooks/debts/useCreateDebt'
import { useCreateDebtor } from '../../hooks/debtors/useCreateDebtor'
import { useSettings } from '../../hooks/settings/useSettings'
import { useToast } from '../../contexts/ToastContext'
import { Detail, usePreferences } from '../../contexts/PreferencesContext'
import { Input } from '../../components/ui/Input'
import { DateInput } from '../../components/ui/DateInput'
import { Segmented } from '../../components/ui/Segmented'
import { PageHeader } from '../../components/ui/PageHeader'
import { useBack } from '../../hooks/useBack'
import { Icon } from '../../components/ui/Icon'
import { DebtorForm, type DebtorFormPayload } from '../../components/shared/DebtorForm'
import { DebtorPicker } from '../../components/shared/DebtorPicker'
import { rememberDebtor } from '../../lib/recentDebtors'
import { DEBT_TYPE_META, genInstallments, translateApiError } from '../../lib/utils'
import { OPEN_TYPES, openHow, type OpenType } from '../../lib/openDebt'
import { formatCents, parseCurrencyDigits } from '../../lib/currency'
import { getApiError } from '../../lib/api'
import { localToday } from '../../lib/date'
import { scrollBehavior } from '../../lib/scroll'
import { fmtList, fmtMoney } from '../../lib/format'
import { defaultDue, isInstallmentType, recurringPreview, type RecurrenceEnd } from '../../lib/newDebt'
import type { DebtType } from '../../types/debt'
import { usePlanLimits } from '../../contexts/PlanLimitsContext'
import { LimitBanner } from '../../components/shared/LimitBanner'
import { SplitShares, SplitWho } from '../../components/shared/SplitPeople'
import { useDeleteSplit, useSplitDebt } from '../../hooks/debts/useSplitDebt'
import { useAuth } from '../../contexts/AuthContext'
import { checkSplit, equalShares, type SplitMode } from '../../lib/split'
import { useSide } from '../../contexts/SideContext'
import { SideTabs } from '../../components/layout/SideSwitch'
import { useLeaveGuard } from '../../hooks/useLeaveGuard'
import { setNewDebtAgain } from '../../hooks/useNewDebt'
import { Modal } from '../../components/ui/Modal'

const TYPES: { type: DebtType; label: string; sub: string; icon: string }[] = [
  { type: 'CASH', label: 'Dinheiro', sub: 'À vista', icon: 'banknote' },
  { type: 'PIX', label: 'Pix', sub: 'À vista', icon: 'zap' },
  { type: 'CREDIT_CARD', label: 'Cartão de crédito', sub: 'Parcelado', icon: 'card' },
  { type: 'PIX_INSTALLMENT', label: 'Pix parcelado', sub: 'Parcelado', icon: 'layers' },
]
const ENDS: { id: RecurrenceEnd; label: string }[] = [
  { id: 'never', label: 'Sem fim' },
  { id: 'count', label: 'Após' },
  { id: 'date', label: 'Em uma data' },
]
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

/** Which field is missing (its id, to focus it) and how to say it. */
type Missing = { field: string; text: string } | null

/**
 * Nova dívida (S8, improvements 16, 18, 23 and 39): debtor picker with search,
 * À vista / Parcelado on each type, first due date from the type's default
 * day, "Repetir todo mês" for Dinheiro and Pix, a preview, and the footer says
 * what is still missing instead of a disabled button with no reason.
 */
export function DebtFormPage() {
  const navigate = useNavigate()
  // "‹ Parcelas", "‹ Maria Rocha"…; opened directly: the Painel (improvement 24).
  const back = useBack({ path: '/dashboard', label: 'Painel' })
  const [searchParams] = useSearchParams()
  const { showToast } = useToast()
  const { detail } = usePreferences()
  const today = localToday()

  const { data: debtors = [] } = useDebtors()
  const { data: settings } = useSettings()
  const createDebt = useCreateDebt()
  const limits = usePlanLimits()
  const createDebtor = useCreateDebtor()
  const splitDebt = useSplitDebt()
  const deleteSplit = useDeleteSplit()
  const { lender } = useAuth()

  const [debtorId, setDebtorId] = useState(searchParams.get('debtorId') ?? '')
  const [startDebtor, setStartDebtor] = useState(debtorId)
  // "Nova dívida" tapped again while here, with something typed: "Começar outra dívida?".
  const [askNew, setAskNew] = useState(false)
  const [type, setType] = useState<DebtType>('PIX')
  const [cents, setCents] = useState('')
  const [count, setCount] = useState('')
  const [dueEdited, setDueEdited] = useState<string | null>(null)
  const [desc, setDesc] = useState('')
  const [descOpen, setDescOpen] = useState(false)
  const [rec, setRec] = useState(false)
  const [recEnd, setRecEnd] = useState<RecurrenceEnd>('never')
  const [recN, setRecN] = useState('')
  const [recUntil, setRecUntil] = useState('')
  const [tried, setTried] = useState(false)
  const [newDebtor, setNewDebtor] = useState<string | null>(null)
  // Item 66: split with more people. "Cadastrar" there adds the new person to the split.
  const [split, setSplit] = useState(false)
  const [withIds, setWithIds] = useState<string[]>([])
  const [withMe, setWithMe] = useState(true)
  const [mode, setMode] = useState<SplitMode>('equal')
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [newFor, setNewFor] = useState<'main' | 'split'>('main')
  // Item 76 ("Eu devo"): "Sem data para pagar" — a value paid down whenever possible.
  const [oe, setOe] = useState(false)
  const [oeType, setOeType] = useState<OpenType>('PIX')
  const [paidC, setPaidC] = useState('')
  // Item 75: here the side is a field (tabs). The people are of one side, so switching starts over;
  // splitting a bill is only for who owes you.
  const { side, t } = useSide()
  const sideRef = useRef(side)
  useEffect(() => {
    if (sideRef.current === side) return
    sideRef.current = side
    setDebtorId('')
    setSplit(false)
    setWithIds([])
    setCustom({})
  }, [side])
  const [err, setErr] = useState('')

  const debtor = debtors.find((d) => d.id === debtorId) ?? null
  const isOe = side === 'out' && oe
  const paid = parseInt(paidC || '0', 10)
  const inst = !isOe && isInstallmentType(type)
  const isRec = rec && !inst && !isOe
  // The date follows the type's default until the user changes it (improvement 23).
  const due = dueEdited ?? defaultDue(type, settings, today)
  const amount = parseInt(cents || '0', 10)
  const n = inst ? Math.max(1, parseInt(count, 10) || 1) : 1
  const months = parseInt(recN, 10) || 0
  const ids = debtor ? [debtor.id, ...withIds.filter((id) => id !== debtor.id)] : []
  const splitting = side === 'in' && split && ids.length > 1
  const check = checkSplit({ totalCents: amount, ids, withMe, mode, custom, installments: isRec ? 1 : n })
  const preview = amount > 0 && due && !isRec && !splitting && !isOe ? genInstallments(amount / 100, n, `${due}T00:00:00.000Z`) : []
  const recDates = isRec && due ? recurringPreview(due, recEnd, months, recUntil) : []
  const dueDay = due ? Number(due.slice(8, 10)) : 0
  const defaultDay = type === 'CREDIT_CARD' ? settings?.defaultCardDueDay : type === 'PIX_INSTALLMENT' ? settings?.defaultPixInstallmentDueDay : null

  const missing: Missing = isOe
    ? !debtor
      ? { field: 'nd-debtor', text: 'Escolha para quem você deve' }
      : !(amount > 0)
        ? { field: 'nd-amount', text: 'Informe o valor' }
        : paid >= amount
          ? { field: 'nd-paid', text: 'O já pago precisa ser menor que o total' }
          : null
    : !debtor
    ? { field: 'nd-debtor', text: 'Escolha para quem é a dívida' }
    : split && !splitting
      ? { field: 'nd-split', text: 'Escolha com quem dividir' }
      : !(amount > 0)
        ? { field: 'nd-amount', text: isRec ? 'Informe o valor por mês' : 'Informe o valor' }
        : isRec && recEnd === 'count' && !(months > 0)
          ? { field: 'nd-recn', text: 'Informe por quantos meses' }
          : isRec && recEnd === 'date' && !(recUntil && recUntil >= due)
            ? { field: 'nd-recu', text: recUntil ? 'A última cobrança deve ser depois do primeiro vencimento' : 'Informe a data da última cobrança' }
            : !due
              ? { field: 'nd-due', text: 'Informe o vencimento' }
              : splitting && check.problem
                ? { field: 'nd-shares', text: 'Confira a parte de cada pessoa' }
                : null

  // Something typed or chosen: leaving asks first (the person preset by the profile does not count).
  const dirty = !!cents || !!count || !!desc.trim() || dueEdited !== null || type !== 'PIX' || rec || split || debtorId !== startDebtor || oe || !!paidC || oeType !== 'PIX'
  const guard = useLeaveGuard(dirty)

  /** "Começar do zero": every field as when the page opens, no person (the address too). */
  const startOver = () => {
    setAskNew(false)
    setDebtorId('')
    setStartDebtor('')
    setType('PIX')
    setCents('')
    setCount('')
    setDueEdited(null)
    setDesc('')
    setDescOpen(false)
    setRec(false)
    setRecEnd('never')
    setRecN('')
    setRecUntil('')
    setTried(false)
    setErr('')
    setSplit(false)
    setWithIds([])
    setWithMe(true)
    setMode('equal')
    setCustom({})
    setOe(false)
    setOeType('PIX')
    setPaidC('')
    if (window.location.search) navigate('/debts/new', { replace: true })
    window.scrollTo({ top: 0, behavior: scrollBehavior() })
  }
  // "+", the top button or Alt+N while already here: no navigation.
  const dirtyNow = useRef(dirty)
  dirtyNow.current = dirty
  useEffect(() => {
    setNewDebtAgain(() => (dirtyNow.current ? setAskNew(true) : window.scrollTo({ top: 0, behavior: scrollBehavior() })))
    return () => setNewDebtAgain(null)
  }, [])

  const focusField = (field: string) => {
    const box = document.getElementById(field)
    const el = box?.matches('input, button') ? box : box?.querySelector<HTMLElement>('input, button')
    el?.focus()
    box?.scrollIntoView({ block: 'center', behavior: scrollBehavior() })
  }


  const recurrence = isRec
    ? { type: 'MONTHLY' as const, occurrences: recEnd === 'count' ? months : null, endsAt: recEnd === 'date' ? `${recUntil}T00:00:00.000Z` : null }
    : null

  const submit = () => {
    setErr('')
    if (missing) {
      setTried(true)
      focusField(missing.field)
      return
    }
    if (createDebt.isPending || splitDebt.isPending || !debtor) return
    // Melhoria 62: no limite de dívidas, abre a folha do limite.
    if (limits.blocked('debts')) return
    if (splitting) return submitSplit()
    if (isOe) return submitOpen()
    createDebt.mutate(
      {
        debtorId: debtor.id,
        type,
        totalAmount: (amount / 100).toFixed(2),
        numberOfInstallments: n,
        firstDueDate: `${due}T00:00:00.000Z`,
        description: desc.trim() || null,
        ...(recurrence ? { recurrence, today } : {}),
      },
      {
        onSuccess: (data) => {
          rememberDebtor(debtor.id)
          showToast(
            isRec ? `Dívida recorrente criada · ${firstName(debtor.name)}` : `Dívida criada · ${data.installments.length} ${data.installments.length === 1 ? 'parcela' : 'parcelas'}`,
            { status: 'PENDING', icon: 'check' },
          )
          // The profile opens with the new debt expanded and in view.
          guard.leave(() => navigate(`/debtors/${debtor.id}?divida=${data.debt.id}`, { replace: true }))
        },
        onError: (e: unknown) => {
          if (!limits.handleLimitError(e)) setErr(translateApiError(getApiError(e), 'Erro ao criar dívida.'))
        },
      },
    )
  }

  /** Item 76: no installments nor due date; what was already paid becomes a payment. */
  const submitOpen = () => {
    if (!debtor) return
    createDebt.mutate(
      {
        debtorId: debtor.id,
        type: oeType,
        totalAmount: (amount / 100).toFixed(2),
        numberOfInstallments: 1,
        firstDueDate: `${today}T00:00:00.000Z`,
        description: desc.trim() || null,
        openEnded: true,
        ...(paid > 0 ? { paidAmount: paid / 100 } : {}),
        today,
      },
      {
        onSuccess: (data) => {
          rememberDebtor(debtor.id)
          showToast(`Dívida sem vencimento criada · ${fmtMoney((amount - paid) / 100)} em aberto`, { status: 'PENDING', icon: 'check' })
          guard.leave(() => navigate(`/debtors/${debtor.id}?divida=${data.debt.id}`, { replace: true }))
        },
        onError: (e: unknown) => {
          if (!limits.handleLimitError(e)) setErr(translateApiError(getApiError(e), 'Erro ao criar dívida.'))
        },
      },
    )
  }

  /** Item 66: one debt per person, all or nothing; "Desfazer" removes them all. */
  const submitSplit = () => {
    const names = (list: { debtorId: string }[]) => list.map((x) => firstName(debtors.find((d) => d.id === x.debtorId)?.name ?? '')).join(', ')
    splitDebt.mutate(
      {
        type,
        description: desc.trim() || undefined,
        numberOfInstallments: n,
        firstDueDate: `${due}T00:00:00.000Z`,
        recurrence,
        shares: check.shares.map((x) => ({ debtorId: x.id, amount: x.cents / 100 })),
        today,
      },
      {
        onSuccess: (data) => {
          const made = data.debts.map((x) => x.debt)
          made.forEach((d) => rememberDebtor(d.debtorId))
          showToast(`${made.length} dívidas${isRec ? ' recorrentes' : ''} criadas · ${names(made)}`, {
            status: 'PENDING',
            icon: 'check',
            action: {
              label: 'Desfazer',
              // The form is gone by then: a promise (mutate's callbacks do not run after unmount).
              onClick: () =>
                deleteSplit
                  .mutateAsync(data.splitId)
                  .then(() => showToast('Divisão desfeita', { icon: 'check' }))
                  .catch((e: unknown) => showToast(translateApiError(getApiError(e), 'Não foi possível desfazer a divisão.'), { icon: 'alert' })),
            },
          })
          guard.leave(back.go)
        },
        onError: (e: unknown) => {
          if (!limits.handleLimitError(e)) setErr(translateApiError(getApiError(e), 'Erro ao criar as dívidas.'))
        },
      },
    )
  }

  const pickMode = (m: SplitMode) => {
    // "Valores diferentes" starts from the equal parts.
    if (m === 'custom') setCustom(Object.fromEntries(equalShares(amount, ids, withMe).map((x) => [x.id, custom[x.id] || String(x.cents || '')])))
    setMode(m)
  }

  const saveDebtor = (data: DebtorFormPayload) => {
    createDebtor.mutate(data, {
      onSuccess: (d) => {
        if (newFor === 'split') setWithIds((w) => (w.includes(d.id) ? w : [...w, d.id]))
        else setDebtorId(d.id)
        setNewDebtor(null)
        showToast(`${firstName(d.name)} cadastrado`, { icon: 'check' })
      },
      onError: (e: unknown) => {
        if (limits.handleLimitError(e)) {
          setNewDebtor(null)
          return
        }
        showToast(translateApiError(getApiError(e), t('Erro ao cadastrar devedor.')), { icon: 'alert' })
      },
    })
  }

  const showMissing = tried && missing
  return (
    <main className="lt-page lt-nd">
      <PageHeader back={{ label: back.label, onClick: () => guard.confirm(back.go) }} title="Nova dívida" sub={isOe ? 'Um valor em aberto, sem parcelas nem vencimento.' : t('Registre quanto a pessoa deve e gere as parcelas.')} />
      <SideTabs className="lt-nd-side" />
      <LimitBanner kinds={['debts']} />

      <div className="lt-nd-form">
        <DebtorPicker
          debtors={debtors}
          value={debtor}
          onChange={(d) => {
            setDebtorId(d.id)
            setWithIds((w) => w.filter((id) => id !== d.id))
          }}
          onCreate={(name) => {
            if (limits.blocked('debtors')) return
            setNewFor('main')
            setNewDebtor(name)
          }}
          invalid={!!showMissing && missing.field === 'nd-debtor'}
        />

        {debtor && side === 'in' && (
          <SplitWho
            debtors={debtors}
            main={debtor}
            withIds={ids.slice(1)}
            withMe={withMe}
            meName={lender?.name ?? ''}
            on={split}
            invalid={!!showMissing && missing.field === 'nd-split'}
            onToggle={() => setSplit((v) => !v)}
            onAdd={(id) => setWithIds((w) => (w.includes(id) ? w : [...w, id]))}
            onRemove={(id) => setWithIds((w) => w.filter((x) => x !== id))}
            onToggleMe={() => setWithMe((v) => !v)}
            onCreate={(name) => {
              if (limits.blocked('debtors')) return
              setNewFor('split')
              setNewDebtor(name)
            }}
          />
        )}

        {side === 'out' && (
          <div className="lt-field">
            <button type="button" role="switch" aria-checked={isOe} className="lt-switch-row" onClick={() => setOe((v) => !v)}>
              <Icon name="history" size={20} />
              <span style={{ flex: 1, textAlign: 'left' }}>
                <span className="lt-switch-t">Sem data para pagar</span>
                <span className="lt-switch-s">Um valor em aberto que você vai abatendo quando der</span>
              </span>
              <span className="lt-switch" aria-hidden="true"><span /></span>
            </button>
          </div>
        )}

        {!isOe && <div className="lt-field">
          <div className="lt-flabel" id="nd-type-l">Tipo</div>
          <div className="lt-nd-types" role="group" aria-labelledby="nd-type-l">
            {TYPES.map((t) => (
              <button key={t.type} type="button" className="lt-nd-type" aria-pressed={type === t.type} onClick={() => setType(t.type)}>
                <Icon name={t.icon} size={20} />
                <span>
                  <span className="lt-nd-type-t">{t.label}</span>
                  <span className="lt-nd-type-s">{t.sub}</span>
                </span>
              </button>
            ))}
          </div>
          {!inst && !isRec && (
            <Detail>
              <p className="lt-nd-tip">
                <Icon name="bulb" size={16} /> {type === 'CASH' ? 'Dinheiro' : 'Pix'} é cobrança à vista (1 parcela). Para parcelar, use Cartão ou Pix parcelado.
              </p>
            </Detail>
          )}
        </div>}

        <div className="lt-nd-row" data-two={inst || undefined}>
          <div id="nd-amount">
            <Input
              label={splitting ? (isRec ? 'Valor total por mês' : 'Valor total da conta') : isRec ? 'Valor por mês' : 'Valor total'}
              value={formatCents(cents)}
              onChange={(v) => setCents(parseCurrencyDigits(v))}
              placeholder="0,00"
              prefix="R$"
              inputMode="numeric"
              required
              error={showMissing && missing.field === 'nd-amount' ? missing.text : ''}
            />
          </div>
          {inst && (
            <Input label="Parcelas" value={count} onChange={(v) => setCount(v.replace(/\D/g, '').slice(0, 3))} placeholder="1" inputMode="numeric" maxLength={3} />
          )}
        </div>

        {isOe && (
          <>
            <div className="lt-field">
              <div className="lt-flabel" id="nd-how-l">Como você pegou o dinheiro?</div>
              <div className="lt-nd-types" role="group" aria-labelledby="nd-how-l">
                {OPEN_TYPES.map((o) => (
                  <button key={o.id} type="button" className="lt-nd-type" aria-pressed={oeType === o.id} onClick={() => setOeType(o.id)}>
                    <Icon name={DEBT_TYPE_META[o.id]?.icon ?? 'wallet'} size={20} />
                    <span>
                      <span className="lt-nd-type-t">{o.label}</span>
                      <span className="lt-nd-type-s">{o.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div id="nd-paid">
              <Input
                label="Já pagou uma parte?"
                value={formatCents(paidC)}
                onChange={(v) => setPaidC(parseCurrencyDigits(v))}
                placeholder="0,00"
                prefix="R$"
                inputMode="numeric"
                hint="Opcional"
                error={showMissing && missing.field === 'nd-paid' ? missing.text : amount > 0 && paid >= amount ? 'O já pago precisa ser menor que o total' : ''}
              />
            </div>
          </>
        )}

        {!inst && !isOe && (
          <div className="lt-field">
            <button type="button" role="switch" aria-checked={isRec} className="lt-switch-row" onClick={() => setRec((v) => !v)}>
              <Icon name="history" size={20} />
              <span style={{ flex: 1, textAlign: 'left' }}>
                <span className="lt-switch-t">Repetir todo mês</span>
                <span className="lt-switch-s">Mensalidade, aluguel, assinatura dividida</span>
              </span>
              <span className="lt-switch" aria-hidden="true"><span /></span>
            </button>
            {isRec && (
              <div className="lt-nd-ends">
                <div className="lt-flabel" id="nd-end-l">Termina</div>
                <Segmented labelledBy="nd-end-l" value={recEnd} options={ENDS.map((e) => ({ value: e.id, label: e.label }))} onChange={setRecEnd} />
                {recEnd === 'count' && (
                  <div id="nd-recn" className="lt-nd-months">
                    <Input
                      value={recN}
                      onChange={(v) => setRecN(v.replace(/\D/g, '').slice(0, 3))}
                      placeholder="Qtd."
                      inputMode="numeric"
                      maxLength={3}
                      error={showMissing && missing.field === 'nd-recn' ? missing.text : ''}
                    />
                    <span className="lt-nd-months-k">meses</span>
                  </div>
                )}
                {recEnd === 'date' && (
                  <div id="nd-recu" className="lt-nd-until">
                    <DateInput label="Última cobrança em" value={recUntil} onChange={setRecUntil} min={due} />
                    {showMissing && missing.field === 'nd-recu' && <div className="lt-field-error">{missing.text}</div>}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!isOe && <div className="lt-field" id="nd-due">
          <DateInput label={inst || isRec ? 'Primeiro vencimento' : 'Vencimento'} value={due} onChange={(v) => setDueEdited(v)} required />
          {isRec && dueDay > 0 && (
            <div className="lt-nd-hint">Depois, todo dia {dueDay}{dueDay > 28 ? ' (ou o último dia, nos meses mais curtos)' : ''}</div>
          )}
          {inst && (
            <Detail>
              <div className="lt-nd-hint">
                {defaultDay
                  ? `Padrão ${type === 'CREDIT_CARD' ? 'do cartão' : 'do Pix parcelado'}: dia ${defaultDay}${dueEdited ? ' · data alterada' : ''}`
                  : 'Sem dia padrão para este tipo'}
              </div>
            </Detail>
          )}
        </div>}

        <div className="lt-field">
          {detail === 'lean' && !descOpen && !desc ? (
            <button type="button" className="lt-more-link" style={{ padding: 0 }} onClick={() => setDescOpen(true)}>
              <Icon name="plus" size={16} /> Descrição
            </button>
          ) : (
            <Input label="Descrição" value={desc} onChange={setDesc} placeholder="Empréstimo de junho" hint="Opcional" maxLength={120} />
          )}
        </div>

        {isOe && debtor && amount > 0 && paid < amount && (
          <p className="lt-nd-oe-pv" role="status">
            Fica assim: <b>{debtor.name}</b> · {desc.trim() || 'Sem descrição'} · veio {openHow(oeType)} · <b>{fmtMoney((amount - paid) / 100)}</b> em aberto
            {paid > 0 ? ` (de ${fmtMoney(amount / 100)})` : ''}. Sem parcelas e sem vencimento: não entra em Parcelas, nos atrasos nem no “A pagar” do mês. Você abate qualquer valor, quando pagar.
          </p>
        )}

        {isRec && amount > 0 && !splitting && (
          <Detail>
            <section className="lt-nd-pv" aria-label="Prévia das cobranças">
              <div className="lt-nd-pv-h">
                <span><Icon name="history" size={16} /> {fmtMoney(amount / 100)} todo dia {dueDay}</span>
              </div>
              {recDates.map((d) => (
                <div key={d} className="lt-nd-pv-row">
                  <span className="lt-nd-pv-d">{fmtList(d)}</span>
                  <b>{fmtMoney(amount / 100)}</b>
                </div>
              ))}
              <div className="lt-nd-pv-end">
                ⋯ {recEnd === 'never' ? 'sem data para terminar' : recEnd === 'count' ? `${months} ${months === 1 ? 'cobrança' : 'cobranças'} no total` : recUntil ? `última em ${fmtList(recUntil)}` : 'escolha a data final'}
              </div>
            </section>
          </Detail>
        )}

        {preview.length > 0 && (
          <Detail>
            <section className="lt-nd-pv" aria-label="Prévia das parcelas">
              <div className="lt-nd-pv-h">
                <span><Icon name="layers" size={16} /> Prévia das parcelas</span>
                <span className="lt-nd-pv-k">{preview.length}× de até {fmtMoney(Math.max(...preview.map((p) => Number(p.amount))))}</span>
              </div>
              <div className="lt-nd-pv-list">
                {preview.slice(0, 12).map((p) => (
                  <div key={p.number} className="lt-nd-pv-row">
                    <span className="lt-nd-pv-n">{p.number}</span>
                    <span className="lt-nd-pv-d">{fmtList(p.dueDate)}</span>
                    <b>{fmtMoney(p.amount)}</b>
                  </div>
                ))}
                {preview.length > 12 && <div className="lt-nd-pv-end">+ {preview.length - 12} parcelas</div>}
              </div>
            </section>
          </Detail>
        )}

        {splitting && (
          <SplitShares
            debtors={debtors}
            ids={ids}
            withMe={withMe}
            meName={lender?.name ?? ''}
            mode={mode}
            onMode={pickMode}
            custom={custom}
            onCustom={(id, c) => setCustom((m) => ({ ...m, [id]: c }))}
            totalCents={amount}
            installments={isRec ? 1 : n}
            monthly={isRec}
            check={check}
            invalid={!!showMissing && missing.field === 'nd-shares'}
          />
        )}

        {err && <div className="lt-field-error" role="alert">{err}</div>}

        <div className="lt-nd-foot">
          <div className="lt-nd-need" role="status">
            {missing && (
              <>
                <Icon name="info" size={16} /> {missing.text}
              </>
            )}
          </div>
          <div className="lt-nd-btns">
            <button type="button" className="lt-btn-lg" data-variant="secondary" onClick={() => guard.confirm(back.go)}>Cancelar</button>
            <button type="button" className="lt-btn-lg" data-variant="primary" aria-disabled={!!missing || createDebt.isPending || splitDebt.isPending || undefined} onClick={submit}>
              <Icon name="check" size={16} />
              {createDebt.isPending || splitDebt.isPending ? 'Criando…' : isOe ? 'Criar dívida sem vencimento' : splitting ? `Criar ${ids.length} dívidas${isRec ? ' recorrentes' : ''}` : `Criar dívida${isRec ? ' recorrente' : ''}${debtor ? ` p/ ${firstName(debtor.name)}` : ''}`}
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={guard.asking}
        onClose={guard.stay}
        title="Sair sem criar a dívida?"
        footer={
          <>
            <button type="button" className="lt-btn-lg" data-variant="secondary" onClick={guard.stay}>Continuar editando</button>
            <button type="button" className="lt-btn-lg" data-variant="danger" onClick={guard.go}>Sair e descartar</button>
          </>
        }
      >
        <p className="lt-del-p">O que você preencheu nesta dívida vai ser perdido.</p>
      </Modal>

      <Modal
        open={askNew}
        onClose={() => setAskNew(false)}
        title="Começar outra dívida?"
        footer={
          <>
            <button type="button" className="lt-btn-lg" data-variant="secondary" onClick={() => setAskNew(false)}>Continuar esta</button>
            <button type="button" className="lt-btn-lg" data-variant="danger" onClick={startOver}>Começar do zero</button>
          </>
        }
      >
        <p className="lt-del-p">O que você preencheu nesta dívida vai ser perdido.</p>
      </Modal>

      <DebtorForm open={newDebtor !== null} initialName={newDebtor ?? ''} onClose={() => setNewDebtor(null)} onSave={saveDebtor} loading={createDebtor.isPending} />
    </main>
  )
}
