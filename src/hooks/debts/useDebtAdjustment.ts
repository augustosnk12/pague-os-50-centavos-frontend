import { useMutation, useQueryClient } from '@tanstack/react-query'
import { debtsApi } from '../../api/debts.api'

/** Everything a change of what is owed touches. */
function useRefresh() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['debts'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    void qc.invalidateQueries({ queryKey: ['debtors'] })
  }
}

/** "Somar" on a debt without a due date (item 76). */
export function useAddAdjustment() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ debtId, amount, adjustedAt }: { debtId: string; amount: number; adjustedAt: string }) =>
      debtsApi.addAdjustment(debtId, { amount, adjustedAt }).then((r) => r.data),
    onSuccess: refresh,
  })
}

/** "Desfazer" of "Somar". */
export function useDeleteAdjustment() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ debtId, adjustmentId }: { debtId: string; adjustmentId: string }) => debtsApi.deleteAdjustment(debtId, adjustmentId).then((r) => r.data),
    onSuccess: refresh,
  })
}
