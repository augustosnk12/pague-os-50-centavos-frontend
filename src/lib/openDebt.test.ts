import { describe, it, expect } from 'vitest'
import { openHistory, openHow, openNumbers, relDay } from './openDebt'
import { profileNumbers, debtLate, paymentTimeline } from './debtorProfile'
import { batchCandidates } from './batch'
import type { DebtWithInstallments } from '../hooks/debts/useDebtsByDebtor'

const pay = (id: string, amount: string, at: string) => ({ id, amount, paidAt: at })
// "Ajuda com o aluguel": R$ 3.000 + R$ 200 somados, R$ 950 abatidos; its technical installment is "due" long ago.
const aluguel = {
  id: 'oe', description: 'Ajuda com o aluguel', type: 'CASH', totalAmount: '3200.00', debtorId: 'mae', createdAt: '2026-09-01T00:00:00.000Z', openEnded: true,
  adjustments: [{ id: 'a1', amount: '200.00', adjustedAt: '2026-11-20T00:00:00.000Z' }],
  installments: [{
    id: 'oe-i', number: 1, amount: '3200.00', paidAmount: '950.00', dueDate: '2026-09-01T00:00:00.000Z', paidAt: null, status: 'PARTIALLY_PAID', debtId: 'oe',
    payments: [pay('p1', '500.00', '2026-09-10T12:00:00.000Z'), pay('p2', '250.00', '2026-11-25T12:00:00.000Z'), pay('p3', '200.00', '2026-11-27T12:00:00.000Z')],
  }],
} as unknown as DebtWithInstallments
const carro = {
  id: 'car', description: 'Carro', type: 'PIX_INSTALLMENT', totalAmount: '400.00', debtorId: 'mae', createdAt: '2026-10-01T00:00:00.000Z',
  installments: [
    { id: 'c1', number: 1, amount: '200.00', paidAmount: '0.00', dueDate: '2026-11-10T00:00:00.000Z', paidAt: null, status: 'PENDING', debtId: 'car', payments: [] },
    { id: 'c2', number: 2, amount: '200.00', paidAmount: '0.00', dueDate: '2026-12-10T00:00:00.000Z', paidAt: null, status: 'PENDING', debtId: 'car', payments: [] },
  ],
} as unknown as DebtWithInstallments
const TODAY = '2026-11-27'

describe('Dívida sem vencimento (item 76)', () => {
  it('numbers from its technical installment: total with every "Somar", paid, left', () => {
    expect(openNumbers(aluguel)).toEqual({ total: 320000, paid: 95000, left: 225000, installmentId: 'oe-i' })
    expect(openHow('CASH')).toBe('em dinheiro')
    expect(openHow('CREDIT_CARD')).toBe('no cartão de crédito')
  })

  it('history: "Abateu" and "Somou", newest first', () => {
    expect(openHistory(aluguel).map((e) => [e.kind, e.amount, e.on])).toEqual([
      ['pay', 20000, '2026-11-27'],
      ['pay', 25000, '2026-11-25'],
      ['add', 20000, '2026-11-20'],
      ['pay', 50000, '2026-09-10'],
    ])
    expect([relDay('2026-11-27', TODAY), relDay('2026-11-26', TODAY), relDay('2026-11-24', TODAY), relDay('2026-09-10', TODAY)]).toEqual(['hoje', 'ontem', 'há 3 dias', '10/09/2026'])
  })

  it('counts in what is owed, never in dates: not late, not in "várias de uma vez", no days late', () => {
    expect(debtLate(aluguel, TODAY)).toBe(false)
    const n = profileNumbers([aluguel, carro], TODAY)
    expect(n.owed).toBe(225000 + 40000)
    expect(n.late).toBe(20000)
    expect(n.next).toBe('2026-12-10')
    expect(n.count).toBe(2)
    expect(batchCandidates([aluguel, carro], TODAY).map((c) => c.inst.id)).toEqual(['c1', 'c2'])
    expect(paymentTimeline([aluguel]).every((e) => e.daysLate === 0)).toBe(true)
  })
})

describe('Dívida sem vencimento nos comprovantes e na planilha (item 76)', () => {
  it('a payment is an "abatimento": no "parcela 1/1" and no "Parcela" line', async () => {
    const { buildReceipt, receiptText } = await import('./receipt')
    const r = buildReceipt([aluguel], { debtorId: 'mae', paymentId: 'p2' }, { from: 'Mãe', to: 'Augusto' })!
    expect(r.ref).toBe('Ajuda com o aluguel · abatimento · sem vencimento')
    expect(r.installment).toBeUndefined()
    expect(r.balance).toMatch(/R\$\s2\.250,00/)
    expect(receiptText(r)).not.toContain('Parcela')
    // Paid off: the receipt lists abatimentos.
    const done = { ...aluguel, installments: [{ ...aluguel.installments[0], paidAmount: '3200.00' }] } as typeof aluguel
    const q = buildReceipt([done], { debtorId: 'mae', payoffDebtId: 'oe' }, { from: 'Mãe', to: 'Augusto' })!
    expect(q.ref).toBe('Ajuda com o aluguel · sem vencimento')
    expect(q.items?.map((i) => i.ref)).toEqual(['10 set · abatimento', '25 nov · abatimento', '27 nov · abatimento'])
  })

  it('spreadsheet column "Parcela": "abatimento"', async () => {
    const { paymentPosition } = await import('./receivables')
    expect(paymentPosition({ installmentNumber: 1, installmentsCount: 1, debtRecurrence: null, debtOpenEnded: true })).toBe('abatimento')
    expect(paymentPosition({ installmentNumber: 2, installmentsCount: 6, debtRecurrence: null })).toBe('2/6')
  })
})
