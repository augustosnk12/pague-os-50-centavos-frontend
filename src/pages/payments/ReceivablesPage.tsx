import { useState } from 'react'
import { useSide } from '../../contexts/SideContext'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon'
import { Amount } from '../../components/ui/Amount'
import { Segmented } from '../../components/ui/Segmented'
import { PageHeader } from '../../components/ui/PageHeader'
import { useBack } from '../../hooks/useBack'
import { ListGroup, SectionHeader } from '../../components/ui/ListGroup'
import { LinkRow, RowText } from '../../components/ui/ListRow'
import { Avatar } from '../../components/ui/Avatar'
import { useForecast } from '../../hooks/payments/useForecast'
import { useValuesHidden } from '../../contexts/PreferencesContext'
import { PaymentRow } from '../../components/shared/PaymentRow'
import { Money } from '../../components/ui/Money'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { DateInput } from '../../components/ui/DateInput'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { ReceiptSheet } from '../../components/shared/ReceiptSheet'
import { useToast } from '../../contexts/ToastContext'
import { fetchAllPayments, usePaymentsSummary, useRecentPayments } from '../../hooks/payments/usePaymentsReport'
import type { ReceiptRequest } from '../../lib/receipt'
import { localToday } from '../../lib/date'
import { fmtList, fmtMoney } from '../../lib/format'
import {
  initialPeriod,
  monthLabel,
  periodBounds,
  periodInvalid,
  periodLabel,
  PERIODS,
  receivablesCsv,
  receivablesFileName,
  type PeriodChoice,
} from '../../lib/receivables'

const SHOWN = 8
const parcelas = (n: number) => `${n} parcela${n === 1 ? '' : 's'}`
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Recebido · A receber (improvement 69), kept in the URL (?ver=a-receber). */
type View = 'paid' | 'open'

/**
 * "A receber" (improvement 69): the next 6 months, one bar per month (monthly
 * recurring debts included, also the months not created yet), the overdue total
 * on a line of its own and who else is going to pay.
 */
function ForecastView({ today }: { today: string }) {
  const f = useForecast(today)
  const { t } = useSide()
  const hidden = useValuesHidden()
  const year = Number(today.slice(0, 4))
  if (f.failed) return <ErrorState onRetry={f.retry} retrying={f.retrying} />
  const d = f.data
  if (!d) return <div className="lt-skel" style={{ height: 260, borderRadius: 'var(--r-lg)' }} aria-busy="true" />
  const max = Math.max(1, ...d.months.map((m) => m.cents))
  const spoken = (c: number) => (hidden ? 'valor oculto' : fmtMoney(c / 100))
  const until = (due: string) => `até ${MES[Number(due.slice(5, 7)) - 1]}${Number(due.slice(0, 4)) !== year ? ` ${due.slice(2, 4)}` : ''}`
  return (
    <>
      <section className="lt-set-card lt-rep-card" aria-label="Previsto nos próximos 6 meses">
        <div className="lt-rep-k">Previsto</div>
        <div style={{ margin: '2px 0' }}><Money value={d.totalCents / 100} size={26} /></div>
        <div className="lt-rep-n">
          {parcelas(d.count)} · média de <Amount value={d.totalCents / 100 / d.months.length} /> por mês
        </div>
        <ul className="lt-rep-bars" aria-label="Previsto por mês">
          {d.months.map((m) => (
            <li key={m.month} className="lt-rep-row">
              <span className="lt-rep-m">{monthLabel(m.month, year)}</span>
              <span className="lt-rep-bar" aria-hidden="true"><span style={{ width: `${(m.cents / max) * 100}%` }} /></span>
              <Amount className="lt-rep-v" value={m.cents / 100} />
            </li>
          ))}
        </ul>
        {d.recurringCents > 0 && (
          <p className="lt-rep-note">Inclui <Amount value={d.recurringCents / 100} /> de mensalidades, contando as que ainda vão ser geradas.</p>
        )}
        {f.overdue && f.overdue.cents > 0 && (
          <div className="lt-fc-late">
            <Icon name="alert" size={16} />
            <span>Fora da conta: <b><Amount value={f.overdue.cents / 100} /></b> em atraso · {parcelas(f.overdue.count)}</span>
            <Link to="/installments?aba=atrasadas" aria-label={`Ver as ${parcelas(f.overdue.count)} em atraso`}>Ver</Link>
          </div>
        )}
      </section>

      <SectionHeader variant="plain">{t('Quem mais vai te pagar')}</SectionHeader>
      {d.people.length ? (
        <ListGroup label={t('Quem mais vai te pagar')}>
          {d.people.slice(0, 6).map((p) => (
            <LinkRow key={p.id} to={`/debtors/${p.id}`} label={`${p.name}, ${parcelas(p.count)} ${until(p.last)}, ${spoken(p.cents)}`}>
              <span aria-hidden="true"><Avatar name={p.name} size={36} hue={p.avatarHue} emoji={p.avatarEmoji} /></span>
              <RowText title={p.name} sub={`${parcelas(p.count)} · ${until(p.last)}`} />
              <span aria-hidden="true"><Money value={p.cents / 100} size={14.5} /></span>
              <Icon name="chevronRight" size={16} />
            </LinkRow>
          ))}
        </ListGroup>
      ) : (
        <EmptyState icon="check" title="Nada previsto" sub="Nenhuma parcela em aberto nos próximos 6 meses." />
      )}
    </>
  )
}
const plural = (n: number) => `${n} pagamento${n === 1 ? '' : 's'}`

/** The four period buttons + the two dates of "Período" (screen and export sheet). */
function PeriodPicker({ value, onChange, today, idPrefix }: { value: PeriodChoice; onChange: (p: PeriodChoice) => void; today: string; idPrefix: string }) {
  const bad = periodInvalid(value)
  return (
    <>
      <Segmented label="Período" value={value.kind} options={PERIODS.map((p) => ({ value: p.id, label: p.label }))} onChange={(kind) => onChange({ ...value, kind })} />
      {value.kind === 'range' && (
        <>
          <div className="lt-rep-range" id={`${idPrefix}-range`}>
            <DateInput label="De" value={value.from} max={today} onChange={(from) => onChange({ ...value, from })} />
            <DateInput label="Até" value={value.to} max={today} onChange={(to) => onChange({ ...value, to })} />
          </div>
          {bad && <div className="lt-rep-bad" role="alert">⚠ A data inicial é depois da final</div>}
        </>
      )}
    </>
  )
}

/** "Exportar planilha": its own period (starts as the screen's) and a CSV of every payment in it. */
function ExportSheet({ open, start, onClose }: { open: boolean; start: PeriodChoice; onClose: () => void }) {
  const today = localToday()
  const { showToast } = useToast()
  const { t } = useSide()
  const [p, setP] = useState(start)
  const [busy, setBusy] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setP(start)
  }
  const bounds = periodBounds(p, today)
  const summary = usePaymentsSummary(bounds, today, { enabled: open })
  const s = bounds ? summary.data : undefined
  const bad = periodInvalid(p)

  const go = async () => {
    if (!bounds || busy) return
    setBusy(true)
    try {
      const rows = await fetchAllPayments(bounds)
      if (!rows.length) return
      const name = receivablesFileName(p, rows)
      const url = URL.createObjectURL(new Blob([receivablesCsv(rows)], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      onClose()
      showToast(`${name} · ${plural(rows.length)}`, { icon: 'check' })
    } catch {
      showToast('Não foi possível exportar agora. Tente de novo.', { icon: 'alert' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Exportar planilha"
      footer={
        <button type="button" className="lt-btn-lg" data-variant="primary" onClick={() => void go()} disabled={busy || !s || s.count === 0}>
          <Icon name="export" size={16} /> {busy ? 'Preparando…' : 'Exportar CSV'}
        </button>
      }
    >
      <div className="lt-df" style={{ gap: 12 }}>
        <PeriodPicker value={p} onChange={setP} today={today} idPrefix="csv" />
        {!bad && (
          <div className="lt-rep-sum" aria-live="polite">
            {!bounds ? 'Escolha as datas' : s ? `${plural(s.count)} · ${fmtMoney(s.total)}` : 'Contando…'}
          </div>
        )}
        <p className="lt-set-note" style={{ margin: 0, textAlign: 'center' }}>{t('Data, devedor, dívida, parcela e valor.')} Abre no Excel e no Google Planilhas.</p>
      </div>
    </Modal>
  )
}

/**
 * Recebimentos (S12, improvement 38): how much came in over a period, one bar
 * per month, the latest payments (each opens its receipt) and the CSV export.
 */
export function ReceivablesPage() {
  const today = localToday()
  const back = useBack({ path: '/settings', label: 'Configurações' })
  const [period, setPeriod] = useState(() => initialPeriod(today))
  const [exportOpen, setExportOpen] = useState(false)
  const { t } = useSide()
  const [receipt, setReceipt] = useState<ReceiptRequest | null>(null)

  const [params, setParams] = useSearchParams()
  const view: View = params.get('ver') === 'a-receber' ? 'open' : 'paid'
  const setView = (v: View) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (v === 'open') next.set('ver', 'a-receber')
        else next.delete('ver')
        return next
      },
      { replace: true },
    )

  const bounds = view === 'paid' ? periodBounds(period, today) : null
  const summary = usePaymentsSummary(bounds, today)
  const recent = useRecentPayments(bounds, SHOWN)
  const s = bounds ? summary.data : undefined
  const rows = bounds ? recent.data : undefined

  const year = Number(today.slice(0, 4))
  const months = s?.months ?? []
  const max = Math.max(1, ...months.map((m) => Number(m.total)))
  const failed = (summary.isError && !summary.data) || (recent.isError && !recent.data)

  return (
    <main className="lt-page lt-rep">
      <PageHeader
        back={{ label: back.label, onClick: back.go }}
        title={t('Recebimentos')}
        sub={view === 'open' ? t('Próximos 6 meses · o que ainda vai entrar') : periodLabel(period, period.kind === 'all' ? (s?.months[0]?.month ?? null) : null)}
        keepSub
        action={
          view === 'paid' ? (
            <Button variant="secondary" size="sm" icon="export" onClick={() => setExportOpen(true)}>
              <span aria-hidden="true">Exportar</span>
              <span className="lt-sr-only">Exportar planilha (CSV) do período</span>
            </Button>
          ) : undefined
        }
      />

      <Segmented label="O que ver" value={view} options={[{ value: 'paid', label: t('Recebido') }, { value: 'open', label: t('A receber') }]} onChange={setView} />

      {view === 'open' && <ForecastView today={today} />}
      {view === 'paid' && <PeriodPicker value={period} onChange={setPeriod} today={today} idPrefix="rep" />}

      {!bounds ? null : failed ? (
        <ErrorState
          onRetry={() => {
            void summary.refetch()
            void recent.refetch()
          }}
          retrying={summary.isFetching || recent.isFetching}
        />
      ) : !s || !rows ? (
        <>
          <div className="lt-skel" style={{ height: 180, borderRadius: 'var(--r-lg)' }} aria-busy="true" />
          <div className="lt-skel" style={{ height: 200, borderRadius: 'var(--r-lg)', marginTop: 18 }} aria-hidden="true" />
        </>
      ) : (
        <>
          <section className="lt-set-card lt-rep-card" aria-label="Resumo do período">
            <div className="lt-rep-k">{t('Total recebido')}</div>
            <div style={{ margin: '2px 0' }}><Money value={s.total} size={26} /></div>
            <div className="lt-rep-n">
              {plural(s.count)}
              {months.length > 1 ? <> · média de <Amount value={s.averagePerMonth} /> por mês</> : ''}
            </div>
            {months.length > 1 && (
              <ul className="lt-rep-bars" aria-label={t('Recebido por mês')}>
                {months.map((m) => (
                  <li key={m.month} className="lt-rep-row">
                    <span className="lt-rep-m">{monthLabel(m.month, year)}</span>
                    <span className="lt-rep-bar" aria-hidden="true"><span style={{ width: `${(Number(m.total) / max) * 100}%` }} /></span>
                    <Amount className="lt-rep-v" value={m.total} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <SectionHeader variant="plain">{s.count > SHOWN ? 'Últimos pagamentos do período' : 'Pagamentos do período'}</SectionHeader>
          {rows.length ? (
            <>
              <ListGroup label="Pagamentos do período">
                {rows.map((p) => {
                  const debt = p.debtDescription || 'Dívida'
                  return (
                    <PaymentRow
                      key={p.id}
                      label={`Comprovante: ${p.debtorName}, ${debt}, ${fmtMoney(p.amount)} em ${fmtList(p.paidAt)}`}
                      title={p.debtorName}
                      sub={`${debt}${p.debtOpenEnded ? ' · abatimento' : ''} · ${fmtList(p.paidAt)}`}
                      amount={p.amount}
                      onClick={() => setReceipt({ debtorId: p.debtorId, paymentId: p.id })}
                    />
                  )
                })}
              </ListGroup>
              {s.count > SHOWN && <p className="lt-rep-more">e mais {s.count - SHOWN} no período · todos vão na exportação</p>}
            </>
          ) : (
            <EmptyState icon="history" title="Nenhum pagamento no período" sub="Escolha outro período acima." />
          )}
        </>
      )}

      <ExportSheet open={exportOpen} start={period} onClose={() => setExportOpen(false)} />
      <ReceiptSheet request={receipt} onClose={() => setReceipt(null)} />
    </main>
  )
}
