import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ErrorState } from '../../components/ui/ErrorState'
import { EmptyState } from '../../components/ui/EmptyState'
import { Avatar } from '../../components/ui/Avatar'
import { Icon } from '../../components/ui/Icon'
import { Amount } from '../../components/ui/Amount'
import { Modal } from '../../components/ui/Modal'
import { IconButton } from '../../components/ui/IconButton'
import { Money } from '../../components/ui/Money'
import { Button } from '../../components/ui/Button'
import { Tabs } from '../../components/ui/Tabs'
import { ListGroup } from '../../components/ui/ListGroup'
import { ListRow, RowText } from '../../components/ui/ListRow'
import { BackButton } from '../../components/ui/PageHeader'
import { useBack } from '../../hooks/useBack'
import { PaymentRow } from '../../components/shared/PaymentRow'
import { InstallmentLine } from '../../components/shared/InstallmentLine'
import { DebtorForm, type DebtorFormPayload } from '../../components/shared/DebtorForm'
import { DebtForm } from '../../components/shared/DebtForm'
import { PaymentSheet } from '../../components/shared/PaymentSheet'
import { RemindSheet } from '../../components/shared/RemindSheet'
import { ReceiptSheet } from '../../components/shared/ReceiptSheet'
import { StatementSheet } from '../../components/shared/StatementSheet'
import { BatchSheet } from '../../components/shared/BatchSheet'
import { PayPixSheet } from '../../components/shared/PayPixSheet'
import type { PixOption } from '../../lib/payPix'
import { useDebtor } from '../../hooks/debtors/useDebtor'
import { useUpdateDebtor } from '../../hooks/debtors/useUpdateDebtor'
import { useDeleteDebtor } from '../../hooks/debtors/useDeleteDebtor'
import { useArchiveDebtor, usePaymentBatch, useSetRecurrence, useSetRecurrenceEnd, useUndoBatch } from '../../hooks/debtors/useDebtorActions'
import { useDebtsByDebtor, type DebtWithInstallments } from '../../hooks/debts/useDebtsByDebtor'
import { useUpdateDebt } from '../../hooks/debts/useUpdateDebt'
import { useDeleteDebt } from '../../hooks/debts/useDeleteDebt'
import { useToast } from '../../contexts/ToastContext'
import { usePreferences } from '../../contexts/PreferencesContext'
import { getReliabilityOption } from '../../constants/reliability'
import { translateApiError, DEBT_TYPE_META } from '../../lib/utils'
import { getApiError } from '../../lib/api'
import { localToday } from '../../lib/date'
import { failedSave } from '../../lib/saveError'
import { fmtList, fmtMoney } from '../../lib/format'
import { installmentPosition } from '../../lib/installmentTag'
import { whatsappLink } from '../../lib/whatsapp'
import { debtLeft, enrich, openInstallments, paidOffOn, paymentTimeline, profileNumbers, splitDebts, leftOf } from '../../lib/debtorProfile'
import { paymentTarget, type PaymentTarget } from '../../lib/paymentTarget'
import type { ReceiptRequest } from '../../lib/receipt'
import type { DebtType } from '../../types/debt'
import { DebtSection } from './profile/DebtSection'
import { OpenDebtSection } from './profile/OpenDebtSection'
import { OpenDebtSheet, type OpenDebtTarget } from '../../components/shared/OpenDebtSheet'
import { useSide } from '../../contexts/SideContext'
import { DebtActionsSheet, DebtorActionsSheet, DebtorInfoSheet, DeleteDebtorSheet, DeleteDebtSheet, PayoffSheet, RecurrenceEndSheet } from './profile/ProfileSheets'

type Tab = 'open' | 'paid' | 'pays'
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
/** Same rule as the rest of the app ("Maria cadastrada"). */
const gendered = (first: string, word: string) => `${word}${/a$/i.test(first) ? 'a' : 'o'}`

/**
 * Debtor profile (S4, improvements 9, 11, 12, 34 and 41): a 2-line header
 * (tap for contact and notes), "Cobrar" and "Nova dívida", ⋯ with the rest;
 * tabs Em aberto / Quitadas / Pagamentos; each open debt as its own card with
 * its next installments, "Quitar" and its own ⋯; archive and reactivate.
 */
/** How long the card reached through ?divida= stays highlighted. */
const FLASH_MS = 2400

export function DebtorDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  // Another debtor picked in the search: start fresh (tab, expanded cards, open sheets).
  return <DebtorProfile key={id} id={id} />
}

function DebtorProfile({ id }: { id: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const back = useBack({ path: '/debtors', label: 'Devedores' })
  const [searchParams] = useSearchParams()
  const { showToast } = useToast()
  const { detail } = usePreferences()
  const today = localToday()
  const { side, t } = useSide()
  const debtorSide = side === 'in'

  const { data: debtor, isLoading, isError, error, refetch, isFetching } = useDebtor(id)
  const debtsQuery = useDebtsByDebtor(id)
  const debts = debtsQuery.data ?? []
  const updateDebtor = useUpdateDebtor(id)
  const deleteDebtor = useDeleteDebtor()
  const updateDebt = useUpdateDebt(id)
  const deleteDebt = useDeleteDebt(id)
  const archiveM = useArchiveDebtor()
  const batchM = usePaymentBatch()
  const undoM = useUndoBatch()
  const recurrenceM = useSetRecurrence()
  const recurrenceEndM = useSetRecurrenceEnd()

  const [tab, setTab] = useState<Tab>('open')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [actionsOpen, setActionsOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [debtActions, setDebtActions] = useState<DebtWithInstallments | null>(null)
  const [payoff, setPayoff] = useState<DebtWithInstallments | null>(null)
  const [debtForm, setDebtForm] = useState<{ open: boolean; editing: DebtWithInstallments | null }>({ open: false, editing: null })
  const [confirmDelDebt, setConfirmDelDebt] = useState<DebtWithInstallments | null>(null)
  const [payTarget, setPayTarget] = useState<PaymentTarget | null>(null)
  const [remindId, setRemindId] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<ReceiptRequest | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)
  // "Pagar com Pix" (creditors) and the installments its "Já paguei" registers.
  const [pixOpen, setPixOpen] = useState(false)
  const [batchSelect, setBatchSelect] = useState<string[] | null>(null)
  // Abater / Somar on a debt without a due date (item 76).
  const [openAct, setOpenAct] = useState<OpenDebtTarget | null>(null)
  const [endFor, setEndFor] = useState<DebtWithInstallments | null>(null)
  const [paysOpen, setPaysOpen] = useState(false)
  const [statementOpen, setStatementOpen] = useState(false)

  // A debt picked in the search opens expanded, in the right tab, and in view (improvement 21).
  const focusDebt = searchParams.get('divida')
  const focused = debts.find((d) => d.id === focusDebt)
  // The card it lands on blinks for a moment, so the eye finds it.
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (!focused) return
    setTab(debtLeft(focused) > 0 ? 'open' : 'paid')
    setExpanded((s) => new Set(s).add(focused.id))
    setFlash(focused.id)
    const off = setTimeout(() => setFlash(null), FLASH_MS)
    requestAnimationFrame(() => document.getElementById(`divida-${focused.id}`)?.scrollIntoView({ block: 'start' }))
    return () => clearTimeout(off)
    // location.key: picking the same debt again (after changing tab or collapsing it) still works.
  }, [focused?.id, location.key]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return (
      <main className="lt-page" aria-busy="true">
        <span className="lt-sr-only">Carregando…</span>
        <div className="lt-skel" style={{ height: 18, width: 70, borderRadius: 'var(--r-sm)' }} />
        <div className="lt-skel-item" style={{ padding: '16px 0 12px' }}>
          <div className="lt-skel" style={{ width: 58, height: 58, borderRadius: 'var(--r-lg)' }} />
          <div style={{ flex: 1 }}>
            <div className="lt-skel" style={{ height: 20, width: '50%' }} />
            <div className="lt-skel" style={{ height: 12, width: '65%', marginTop: 8 }} />
          </div>
        </div>
        <div className="lt-skel-row">
          <div className="lt-skel" style={{ flex: 1, height: 46, borderRadius: 'var(--r-md)' }} />
          <div className="lt-skel" style={{ flex: 1, height: 46, borderRadius: 'var(--r-md)' }} />
        </div>
        <div className="lt-skel" style={{ height: 40, borderRadius: 'var(--r-sm)', marginTop: 14 }} />
        <div className="lt-skel" style={{ height: 210, borderRadius: 'var(--r-lg)', marginTop: 14 }} />
      </main>
    )
  }

  // Network/server failure ≠ "Devedor não encontrado" (only a 404 is).
  const notFound = (error as { response?: { status?: number } } | null)?.response?.status === 404
  if (isError && !debtor && !notFound) {
    return (
      <main className="lt-page">
        <h1 className="lt-h1" style={{ marginBottom: 16 }}>{t('Devedor')}</h1>
        <ErrorState onRetry={() => void refetch()} retrying={isFetching} />
      </main>
    )
  }
  if (!debtor) {
    return (
      <main className="lt-page">
        <EmptyState title={t('Devedor não encontrado')} sub="Ele pode ter sido excluído." icon="users" action={<Button variant="secondary" onClick={() => navigate('/debtors')}>{t('Ver devedores')}</Button>} />
      </main>
    )
  }

  const first = firstName(debtor.name)
  const numbers = profileNumbers(debts, today)
  const { open, paid } = splitDebts(debts, today)
  const timeline = paymentTimeline(debts)
  const archived = !!debtor.archivedAt
  const activeMonthly = debts.find((d) => d.recurrence === 'MONTHLY' && d.recurrenceActive !== false)
  const blockedBy =
    numbers.owed > 0
      ? `Quite os ${fmtMoney(numbers.owed / 100)} em aberto para arquivar`
      : activeMonthly
        ? `Encerre a recorrência de ${activeMonthly.description || 'dívida mensal'} para arquivar`
        : null
  // One line in the ⋯ menu; the tap (toast) and the delete sheet keep the full reason.
  const blockedShort = numbers.owed > 0 ? `Quite os ${fmtMoney(numbers.owed / 100)} antes` : blockedBy
  const rel = debtorSide ? getReliabilityOption(debtor.reliability) : undefined
  // "Cobrar" only stops when there is nothing to charge. Without a phone (or with
  // one WhatsApp can't use) it still opens the sheet, which asks for the number
  // and saves it. The button stays tappable (aria-disabled, not disabled): a
  // disabled button swallows the tap and its title never shows on phones.
  const remindBlock = numbers.owed <= 0 ? { msg: `${first} não deve nada agora: não há o que cobrar.`, fix: null } : null
  const noPhone = !whatsappLink(debtor.phone)
  // Debts without a due date (item 76) are paid down on their own: not in "várias de uma vez".
  const openTotal = open.reduce((n, d) => n + (d.openEnded ? 0 : openInstallments(d).length), 0)

  const fail = (fallback: string) => (e: unknown) => showToast(translateApiError(getApiError(e), fallback), { icon: 'alert' })
  const openPayment = (inst: Parameters<typeof paymentTarget>[0]) => setPayTarget(paymentTarget(inst))
  const toggle = (debtId: string) =>
    setExpanded((s) => {
      const n = new Set(s)
      if (n.has(debtId)) n.delete(debtId)
      else n.add(debtId)
      return n
    })

  /** "Já paguei · registrar": one installment = its payment sheet; more = "várias de uma vez" with exactly those. */
  const paidByPix = (o: PixOption) => {
    setPixOpen(false)
    if (o.ids.length === 1) {
      for (const d of debts) {
        const i = d.installments.find((x) => x.id === o.ids[0])
        if (i) return openPayment(enrich(i, d, debtor))
      }
      return
    }
    setBatchSelect(o.ids)
    setBatchOpen(true)
  }

  const handleUpdate = (data: DebtorFormPayload) =>
    updateDebtor.mutate(data, {
      onSuccess: () => {
        setEditOpen(false)
        showToast('Cadastro atualizado')
      },
      onError: fail('Erro ao atualizar.'),
    })

  const handleDelete = () =>
    deleteDebtor.mutate(id, {
      onSuccess: () => {
        showToast(`${first} ${gendered(first, 'excluíd')}`)
        navigate('/debtors')
      },
      onError: fail(t('Erro ao excluir devedor.')),
    })

  const handleSaveDebt = (data: { id: string; description: string | null; type: DebtType }) =>
    updateDebt.mutate(
      { id: data.id, data: { description: data.description, type: data.type } },
      {
        onSuccess: () => {
          setDebtForm({ open: false, editing: null })
          showToast('Dívida atualizada')
        },
        onError: fail('Erro ao atualizar.'),
      },
    )

  const handleDeleteDebt = (d: DebtWithInstallments) => {
    deleteDebt.mutate(d.id, {
      onSuccess: () => {
        setConfirmDelDebt(null)
        showToast('Dívida excluída')
      },
      onError: (e) => {
        setConfirmDelDebt(null)
        fail('Erro ao excluir.')(e)
      },
    })
  }

  const setArchived = (value: boolean, undoable = true) =>
    archiveM.mutate(
      { id: debtor.id, archived: value },
      {
        onSuccess: () =>
          showToast(value ? `${first} ${gendered(first, 'arquivad')}` : `${first} ${gendered(first, 'reativad')}`, {
            icon: 'archive',
            action: undoable ? { label: 'Desfazer', onClick: () => setArchived(!value, false) } : undefined,
          }),
        onError: fail(value ? 'Não foi possível arquivar.' : 'Não foi possível reativar.'),
      },
    )

  // "Quitar": one batch for every open installment, each for what is left (improvement 34).
  const confirmPayoff = (d: DebtWithInstallments, paidAt: string) => {
    const monthly = d.recurrence === 'MONTHLY'
    batchM.mutate(
      {
        debtorId: debtor.id,
        kind: monthly ? 'BATCH' : 'PAYOFF',
        paidAt,
        allocations: openInstallments(d).map((i) => ({ installmentId: i.id, amount: leftOf(i) / 100 })),
      },
      {
        onSuccess: (r) => {
          setPayoff(null)
          const title = d.description || 'Dívida'
          showToast(monthly ? `Pagamento de ${title} registrado` : `${title} quitada`, {
            icon: 'check',
            status: 'PAID',
            action: { label: 'Desfazer', onClick: () => undoM.mutate(r.batchId, { onSuccess: () => showToast(monthly ? 'Pagamento desfeito' : 'Quitação desfeita'), onError: fail('Não foi possível desfazer.') }) },
            secondary: {
              label: 'Comprovante',
              onClick: () => setReceipt(monthly ? { debtorId: debtor.id, paymentId: r.payments[0].id } : { debtorId: debtor.id, payoffDebtId: d.id }),
            },
          })
        },
        onError: failedSave(showToast, `${monthly ? 'registrar' : 'quitar'} ${fmtMoney(openInstallments(d).reduce((s, i) => s + leftOf(i), 0) / 100)}`, () => confirmPayoff(d, paidAt)),
      },
    )
  }

  const setRecurrence = (d: DebtWithInstallments, active: boolean, undoable = true): void =>
    recurrenceM.mutate(
      { debtId: d.id, active },
      {
        onSuccess: () =>
          showToast(`Recorrência de ${d.description || 'dívida'} ${active ? 'retomada' : 'encerrada'}`, {
            icon: 'history',
            action: undoable ? { label: 'Desfazer', onClick: () => setRecurrence(d, !active, false) } : undefined,
          }),
        onError: fail('Não foi possível alterar a recorrência.'),
      },
    )

  const saveRecurrenceEnd = (d: DebtWithInstallments, end: { occurrences: number | null; endsAt: string | null }) =>
    recurrenceEndM.mutate(
      { debtId: d.id, ...end, today },
      {
        onSuccess: () => {
          setEndFor(null)
          showToast(end.occurrences || end.endsAt ? 'Término alterado' : 'Agora sem data para terminar', { icon: 'check' })
        },
        onError: fail('Não foi possível alterar o término.'),
      },
    )

  // The payment timeline: a tab in "Detalhada", a sheet from the ⋯ in "Enxuta" (improvement 32).
  const shownTab: Tab = detail === 'lean' && tab === 'pays' ? 'open' : tab
  const paymentsList = timeline.length ? (
          <ListGroup label="Pagamentos" style={{ marginTop: 12 }}>
            {timeline.map(({ payment, installment, debt, daysLate }) => {
              // Item 76: a debt without a due date has no installment to name, nor a due day to be late against.
              const pos = debt.openEnded ? 'abatimento' : installmentPosition(installment.number, debt.installments.length, debt.recurrence)
              const spoken = pos.startsWith('↻') ? 'mensalidade' : pos.includes('/') ? `parcela ${pos.replace('/', ' de ')}` : pos
              return (
                <PaymentRow
                  key={payment.id}
                  label={`Comprovante: ${debt.description || 'Dívida'}, ${spoken}, ${fmtMoney(payment.amount)} em ${fmtList(payment.paidAt)}`}
                  title={`${debt.description || 'Dívida'} · ${pos}`}
                  sub={<>{fmtList(payment.paidAt)} · {debt.openEnded ? 'sem vencimento' : daysLate > 0 ? <span style={{ color: 'var(--pending)' }}>{daysLate}d após o vencimento</span> : 'em dia'}</>}
                  amount={payment.amount}
                  onClick={() => setReceipt({ debtorId: debtor.id, paymentId: payment.id })}
                />
              )
            })}
          </ListGroup>
        ) : (
          <EmptyState icon="history" title="Nenhum pagamento ainda" sub="Os pagamentos registrados aparecem aqui." />
        )

  const summary =
    numbers.owed === 0 ? (
      <span style={{ color: 'var(--paid)' }}>
        <Icon name="check" size={16} strokeWidth={3} /> {debts.length ? <>Tudo quitado · <Amount value={numbers.received / 100} /> {t('recebidos')}</> : 'Sem dívidas'}
      </span>
    ) : (
      <>
        {t('Deve ')}<b><Amount value={numbers.owed / 100} /></b>
        {numbers.late > 0 ? (
          <span style={{ color: 'var(--overdue)' }}> · {numbers.late >= numbers.owed ? 'tudo em atraso' : <><Amount value={numbers.late / 100} /> em atraso</>}</span>
        ) : numbers.next ? (
          <> · próxima {fmtList(numbers.next)}</>
        ) : null}
      </>
    )

  return (
    <main className="lt-page lt-anim-fade">
      <div className="lt-prof-top lt-backbar">
        <BackButton label={back.label} onClick={back.go} />
        <IconButton name="dots" label="Mais ações" onClick={() => setActionsOpen(true)} />
      </div>

      <div className="lt-prof">
        <button type="button" className="lt-prof-hit" onClick={() => setInfoOpen(true)} aria-label={`Ver contato e anotações de ${debtor.name}`} />
        <span className="lt-prof-av">
          <Avatar name={debtor.name} size={48} hue={debtor.avatarHue} emoji={debtor.avatarEmoji} />
          {rel && (
            <span className="lt-prof-rel" style={{ background: rel.color }} title={rel.label}>
              <Icon name={rel.icon} size={12} strokeWidth={3.2} color="var(--surface)" />
            </span>
          )}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 className="lt-h1 lt-prof-name">
            <span>{debtor.name}</span> <Icon name="chevronRight" size={20} />
          </h1>
          <div className="lt-prof-sum">{debtsQuery.isLoading ? <span className="lt-skel" style={{ display: 'inline-block', height: 12, width: 170, verticalAlign: 'middle' }} /> : summary}</div>
        </div>
      </div>

      {archived && (
        <div className="lt-arch-banner" role="status">
          <Icon name="archive" size={16} />
          <span style={{ flex: 1 }}>Arquivado · fora das listas e dos totais</span>
          <button type="button" className="lt-chip" onClick={() => setArchived(false)}>Reativar</button>
        </div>
      )}

      <div className="lt-prof-acts">
        {debtorSide && <button
          type="button"
          className="lt-btn-lg"
          data-variant="wa"
          aria-disabled={!!remindBlock || undefined}
          title={remindBlock?.msg ?? (noPhone ? 'Cobrar no WhatsApp (informe o telefone)' : 'Cobrar no WhatsApp')}
          onClick={() => {
            if (!remindBlock) return setRemindId(debtor.id)
            showToast(remindBlock.msg, { icon: 'alert' })
          }}
        >
          <Icon name="whatsapp" size={16} /> Cobrar
        </button>}
        {!debtorSide && <button
          type="button"
          className="lt-btn-lg"
          data-variant="primary"
          aria-disabled={numbers.owed <= 0 || undefined}
          title={numbers.owed <= 0 ? `Você não deve nada para ${first} agora.` : undefined}
          onClick={() => {
            if (numbers.owed > 0) return setPixOpen(true)
            showToast(`Você não deve nada para ${first} agora.`, { icon: 'alert' })
          }}
        >
          <Icon name="zap" size={16} /> Pagar com Pix
        </button>}
        <button
          type="button"
          className="lt-btn-lg"
          data-variant="secondary"
          aria-disabled={archived || undefined}
          title={archived ? 'Reative para criar uma dívida' : undefined}
          onClick={() => {
            if (!archived) return navigate(`/debts/new?debtorId=${debtor.id}`)
            showToast(`${first} está ${gendered(first, 'arquivad')}. Reative para criar uma dívida.`, {
              icon: 'alert',
              action: { label: 'Reativar', onClick: () => setArchived(false) },
            })
          }}
        >
          <Icon name="plus" size={16} /> Nova dívida
        </button>
      </div>

      <Tabs
        items={[
          { id: 'open' as const, label: 'Em aberto', count: debtsQuery.isLoading ? null : open.length },
          { id: 'paid' as const, label: 'Quitadas', count: debtsQuery.isLoading ? null : paid.length },
          ...(detail === 'lean' ? [] : [{ id: 'pays' as const, label: 'Pagamentos', count: debtsQuery.isLoading ? null : timeline.length }]),
        ]}
        value={shownTab}
        onChange={setTab}
        label="Dívidas"
        panelId="devedor-painel"
        idPrefix="dtab"
      />

      <div role="tabpanel" id="devedor-painel" aria-labelledby={`dtab-${shownTab}`}>
        {debtsQuery.isError && !debtsQuery.data ? (
          <ErrorState title="Não foi possível carregar as dívidas" onRetry={() => void debtsQuery.refetch()} retrying={debtsQuery.isFetching} />
        ) : debtsQuery.isLoading ? (
          <div className="lt-skel" style={{ height: 200, borderRadius: 'var(--r-lg)', marginTop: 12 }} />
        ) : shownTab === 'open' ? (
          open.length ? (
            <div className="lt-dsecs">
              {openTotal > 1 && !archived && (
                <button type="button" className="lt-batch-link" onClick={() => setBatchOpen(true)} aria-label={`${t('Receber várias de uma vez')}, ${openTotal} parcelas em aberto`}>
                  <Icon name="layers" size={16} />
                  <span className="lt-batch-link-t">{t('Receber várias de uma vez')}</span>
                  <span className="lt-batch-link-n" title={`${openTotal} parcelas em aberto`}>{openTotal}</span>
                  <Icon name="chevronRight" size={16} />
                </button>
              )}
              {open.map((d) => d.openEnded ? (
                <OpenDebtSection
                  key={d.id}
                  debt={d}
                  today={today}
                  readOnly={archived}
                  onAct={(mode) => setOpenAct({ debt: d, mode })}
                  onActions={() => setDebtActions(d)}
                  highlight={flash === d.id}
                />
              ) : (
                <DebtSection
                  key={d.id}
                  debt={d}
                  debtor={debtor}
                  today={today}
                  lean={detail === 'lean'}
                  expanded={expanded.has(d.id)}
                  onToggle={() => toggle(d.id)}
                  onOpen={openPayment}
                  onActions={() => setDebtActions(d)}
                  onReceipt={(paymentId) => setReceipt({ debtorId: debtor.id, paymentId })}
                  highlight={flash === d.id}
                />
              ))}
              {openTotal > 1 && <p className="lt-prof-note">{openTotal} parcelas em aberto</p>}
            </div>
          ) : debts.length ? (
            <div className="lt-allpaid">
              <span className="lt-allpaid-ic" aria-hidden="true"><Icon name="check" size={20} strokeWidth={3} /></span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800 }}>Nada em aberto</div>
                <div className="lt-act-s">{first} quitou {paid.length} {paid.length === 1 ? 'dívida' : 'dívidas'}.</div>
              </div>
              <button type="button" className="lt-chip" onClick={() => setTab('paid')}>Ver quitadas</button>
            </div>
          ) : (
            <EmptyState
              icon="wallet"
              title="Sem dívidas"
              sub={t('Registre o que essa pessoa te deve.')}
              action={!archived && <Button icon="plus" onClick={() => navigate(`/debts/new?debtorId=${debtor.id}`)}>Nova dívida</Button>}
            />
          )
        ) : shownTab === 'paid' ? (
          paid.length ? (
            <ListGroup label="Dívidas quitadas" style={{ marginTop: 12 }}>
              {paid.map((d) => {
                const isOpen = expanded.has(d.id)
                const total = d.installments.reduce((s, i) => s + Number(i.amount), 0)
                const on = paidOffOn(d)
                return (
                  <ListRow
                    key={d.id}
                    id={`divida-${d.id}`}
                    className="lt-paid-debt"
                    expanded={d.openEnded ? undefined : isOpen}
                    // Without a due date (item 76) there are no installments to show: the tap opens its actions.
                    onClick={() => (d.openEnded ? setDebtActions(d) : toggle(d.id))}
                    label={`${d.description || 'Dívida'}, ${d.openEnded ? 'sem vencimento, ' : ''}quitada${on ? ` em ${fmtList(on)}` : ''}, ${fmtMoney(total)}. ${d.openEnded ? 'Ações' : isOpen ? 'Recolher' : 'Ver parcelas'}`}
                    after={
                      isOpen && !d.openEnded && (
                        <ListGroup label={`Parcelas de ${d.description || 'Dívida'}`}>
                          {[...d.installments].sort((a, b) => a.number - b.number).map((i) => (
                            <InstallmentLine key={i.id} inst={enrich(i, d, debtor)} today={today} onOpen={openPayment} inDebt showDate={false} onReceipt={(paymentId) => setReceipt({ debtorId: debtor.id, paymentId })} />
                          ))}
                        </ListGroup>
                      )
                    }
                  >
                    <span className="lt-sr-debt" data-paid aria-hidden="true"><Icon name={DEBT_TYPE_META[d.type]?.icon ?? 'wallet'} size={16} /></span>
                    <RowText title={d.description || 'Dívida'} sub={`${d.openEnded ? 'Sem vencimento' : `${DEBT_TYPE_META[d.type]?.label} · ${d.installments.length}×`}${on ? ` · quitada em ${fmtList(on)}` : ''}`} />
                    <span aria-hidden="true"><Money value={total} size={14.5} color="var(--paid)" /></span>
                    <IconButton name="dots" size={16} label={`Ações da dívida ${d.description || 'Dívida'}`} onClick={() => setDebtActions(d)} style={{ position: 'relative', zIndex: 2, pointerEvents: 'auto' }} />
                  </ListRow>
                )
              })}
            </ListGroup>
          ) : (
            <EmptyState icon="check" title="Nenhuma dívida quitada ainda" sub="As dívidas totalmente pagas aparecem aqui." />
          )
        ) : (
          paymentsList
        )}
      </div>

      <DebtorActionsSheet
        open={actionsOpen}
        onClose={() => setActionsOpen(false)}
        debtor={debtor}
        archive={{ archived, blockedBy, blockedShort }}
        onInfo={() => setInfoOpen(true)}
        onStatement={() => setStatementOpen(true)}
        onPayments={detail === 'lean' ? () => setPaysOpen(true) : undefined}
        paymentsCount={timeline.length}
        onEdit={() => setEditOpen(true)}
        onArchive={(v) => setArchived(v)}
        onDelete={() => setConfirmDelete(true)}
        onCopied={() => showToast('Telefone copiado', { icon: 'check' })}
        onBlocked={(why) => showToast(why, { icon: 'alert' })}
      />
      <DebtorInfoSheet
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        debtor={debtor}
        numbers={numbers}
        onEdit={() => {
          setInfoOpen(false)
          setEditOpen(true)
        }}
        onCopied={() => showToast('Telefone copiado', { icon: 'check' })}
      />
      <DebtActionsSheet
        debt={debtActions}
        debtorName={debtor.name}
        onClose={() => setDebtActions(null)}
        onPayoff={setPayoff}
        onPayoffReceipt={(d) => setReceipt({ debtorId: debtor.id, payoffDebtId: d.id })}
        onRecurrence={setRecurrence}
        onRecurrenceEnd={setEndFor}
        onEdit={(d) => setDebtForm({ open: true, editing: d })}
      />
      <RecurrenceEndSheet debt={endFor} busy={recurrenceEndM.isPending} onClose={() => setEndFor(null)} onSave={saveRecurrenceEnd} />
      <PayoffSheet debt={payoff} debtorName={debtor.name} today={today} busy={batchM.isPending} onClose={() => setPayoff(null)} onConfirm={confirmPayoff} />

      <DebtorForm
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSave={handleUpdate}
        editing={debtor}
        loading={updateDebtor.isPending}
      />

      <DeleteDebtorSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        debtor={debtor}
        debts={debts}
        archive={{ archived, blockedBy, blockedShort }}
        received={numbers.received}
        busy={deleteDebtor.isPending}
        onArchive={() => {
          setConfirmDelete(false)
          setArchived(true)
        }}
        onDelete={handleDelete}
      />

      <DebtForm
        open={debtForm.open}
        onClose={() => setDebtForm({ open: false, editing: null })}
        editing={debtForm.editing}
        onSave={handleSaveDebt}
        onDelete={(d) => {
          setDebtForm({ open: false, editing: null })
          setConfirmDelDebt(d)
        }}
        loading={updateDebt.isPending}
      />

      <DeleteDebtSheet debt={confirmDelDebt} busy={deleteDebt.isPending} onClose={() => setConfirmDelDebt(null)} onConfirm={handleDeleteDebt} />

      <Modal open={paysOpen} onClose={() => setPaysOpen(false)} title="Pagamentos">
        {paymentsList}
      </Modal>

      <PaymentSheet target={payTarget} onClose={() => setPayTarget(null)} />
      <OpenDebtSheet target={openAct} creditor={debtor} onClose={() => setOpenAct(null)} />
      <BatchSheet
        debtorId={batchOpen ? debtor.id : null}
        select={batchSelect}
        onClose={() => {
          setBatchOpen(false)
          setBatchSelect(null)
        }}
      />
      {!debtorSide && (
        <PayPixSheet
          open={pixOpen}
          creditor={debtor}
          debts={debts}
          onClose={() => setPixOpen(false)}
          onAddKey={() => {
            setPixOpen(false)
            setEditOpen(true)
          }}
          onPaid={paidByPix}
          onPaidOpen={(d, cents) => {
            setPixOpen(false)
            setOpenAct({ debt: d, mode: 'pay', cents })
          }}
        />
      )}
      <RemindSheet debtorId={remindId} onClose={() => setRemindId(null)} />
      <ReceiptSheet request={receipt} onClose={() => setReceipt(null)} />
      <StatementSheet debtorId={statementOpen ? debtor.id : null} onClose={() => setStatementOpen(false)} />
    </main>
  )
}
