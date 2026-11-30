export type DebtType = 'CASH' | 'CREDIT_CARD' | 'PIX' | 'PIX_INSTALLMENT'

export interface Debt {
  id: string
  description: string | null
  type: DebtType
  totalAmount: string
  debtorId: string
  createdAt: string
  /** UI v2: monthly recurrence (API B6). */
  recurrence?: 'MONTHLY' | null
  recurrenceDay?: number | null
  recurrenceActive?: boolean
  /** How it ends (API B6): after N charges in total, or on a date; both null = no end. */
  recurrenceOccurrences?: number | null
  recurrenceEndsAt?: string | null
  /** UI v3 (API V3/V5): split group (66); no due date (76) with its additions ("Somar"). */
  splitId?: string | null
  openEnded?: boolean
  adjustments?: DebtAdjustment[]
}

/** "Somar" on a debt without a due date (item 76). Money as "0.00". */
export interface DebtAdjustment {
  id: string
  amount: string
  adjustedAt: string
}
