/** Item 76 (W6): a debt without a due date on the "Eu devo" side — create, Somar (and undo), Abater from "Pagar com Pix", pay off (real API). */
import { test, expect } from './support/fixtures'

test('Sem vencimento: created with what was paid; Somar and Desfazer; Abater via Pix; Painel; paid off goes to Quitadas', async ({ page, session, a11y }) => {
  await page.addInitScript(() => localStorage.setItem('pague50_side', 'out'))
  const mae = await session.api('POST', '/debtors', { name: 'Mãe Aberta', kind: 'CREDITOR', pixKey: 'mae@email.com', pixKeyType: 'EMAIL' })

  // Nova dívida → "Sem data para pagar".
  await page.goto(`/debts/new?debtorId=${mae.id}`)
  await expect(page.getByRole('button', { name: 'Trocar credor (Mãe Aberta)' })).toBeVisible()
  await page.getByRole('switch', { name: /Sem data para pagar/ }).click()
  await expect(page.getByText('Um valor em aberto, sem parcelas nem vencimento.')).toBeVisible()
  await page.getByRole('textbox', { name: /Valor total/ }).fill('3000,00')
  await page.getByRole('button', { name: /Dinheiro/ }).click()
  await page.getByRole('textbox', { name: /Já pagou uma parte/ }).fill('950,00')
  await page.getByRole('textbox', { name: /Descrição/ }).fill('Aluguel')
  await expect(page.locator('.lt-nd-oe-pv')).toContainText(/veio em dinheiro · R\$\s2\.050,00 em aberto/)
  await a11y('open-ended-new')
  await page.getByRole('button', { name: 'Criar dívida sem vencimento' }).click()

  const sec = page.getByRole('region', { name: 'Aluguel' })
  await expect(sec).toContainText('∞ Sem vencimento · veio em dinheiro')
  await expect(sec).toContainText(/R\$\s2\.050,00\s*restam/)
  await expect(sec).toContainText(/Abateu · hoje\s*−\s*R\$\s950,00/)
  await a11y('open-ended-profile')

  // Somar R$ 200, then Desfazer.
  await sec.getByRole('button', { name: 'Somar à dívida Aluguel' }).click()
  const add = page.getByRole('dialog', { name: /^Somar à dívida · Aluguel/ })
  await add.getByRole('textbox', { name: 'Valor a somar' }).fill('200,00')
  await add.getByRole('button', { name: /^Somar · R\$\s200,00$/ }).click()
  await expect(sec).toContainText(/R\$\s2\.250,00\s*restam/)
  await expect(sec).toContainText(/Somou · hoje\s*\+\s*R\$\s200,00/)
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(sec).toContainText(/R\$\s2\.050,00\s*restam/)
  await expect(sec).not.toContainText('Somou')

  // "Pagar com Pix" → Abater R$ 50 → "Já paguei" opens its Abater with the amount.
  await page.getByRole('button', { name: /Pagar com Pix/ }).click()
  const pix = page.getByRole('dialog', { name: 'Pagar Mãe' })
  await pix.getByRole('textbox', { name: 'Quanto vai abater' }).fill('50,00')
  await expect(pix.getByRole('img', { name: /^QR Code Pix de R\$\s50,00 para Mãe Aberta$/ })).toBeVisible()
  await pix.getByRole('button', { name: /^Já paguei · registrar R\$\s50,00$/ }).click()
  const ab = page.getByRole('dialog', { name: /^Abater · Aluguel/ })
  await expect(ab.getByRole('textbox', { name: 'Valor pago' })).toHaveValue('50,00')
  await ab.getByRole('button', { name: /^Abater · R\$\s50,00$/ }).click()
  await expect(sec).toContainText(/R\$\s2\.000,00\s*restam/)

  // Painel: its own block; never late nor in the month.
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { level: 2, name: /^Sem vencimento/ })).toContainText(/R\$\s2\.000,00/)
  await a11y('open-ended-dashboard')
  const o = await session.api('GET', '/dashboard/overview?kind=CREDITOR')
  expect([o.counts.overdue, o.month.expected, o.openEnded.amount]).toEqual([0, '0.00', '2000.00'])
  // "Registrar pagamento" lists it apart ("Sem vencimento"): it opens its Abater.
  await page.keyboard.press('Alt+r')
  const picker = page.getByRole('dialog', { name: 'Registrar pagamento' })
  const row = picker.getByRole('list', { name: 'Dívidas sem vencimento' }).getByRole('button', { name: /^Abater: Mãe Aberta, Aluguel, sem vencimento, restam R\$\s2\.000,00$/ })
  await expect(row).toBeVisible()
  await a11y('register-picker-open-ended')
  await picker.getByRole('textbox', { name: 'Buscar parcela por nome ou dívida' }).fill('alug')
  await row.click()
  await expect(ab.getByRole('textbox', { name: 'Valor pago' })).toBeVisible()
  await expect(ab).toContainText(/restam R\$\s2\.000,00/)
  await page.keyboard.press('Escape')
  await expect(ab).toHaveCount(0)

  await page.getByRole('button', { name: /^Abrir Mãe Aberta: Aluguel/ }).click()
  await expect(sec).toBeInViewport()

  // Profile › Pagamentos: "abatimento", never "parcela 1/1" nor "após o vencimento"; its receipt has no "Parcela" line.
  await page.getByRole('tab', { name: /Pagamentos/ }).click()
  const pays = page.getByRole('list', { name: 'Pagamentos' })
  const fifty = pays.getByRole('button', { name: /^Comprovante: Aluguel, abatimento, R\$\s50,00/ })
  await expect(fifty).toBeVisible()
  await expect(pays).toContainText('Aluguel · abatimento')
  await expect(pays).toContainText('sem vencimento')
  await expect(pays).not.toContainText('1/1')
  await fifty.click()
  const card = page.getByRole('dialog', { name: 'Comprovante' }).getByRole('article', { name: /^Comprovante de pagamento P50-/ })
  await expect(card).toContainText('Aluguel · abatimento · sem vencimento')
  await expect(card).not.toContainText('Parcela')
  await expect(card).toContainText(/R\$\s2\.000,00/)
  await page.keyboard.press('Escape')

  // Pagamentos (the screen): "Aluguel · abatimento".
  await page.goto('/payments')
  await expect(page.getByRole('list', { name: 'Pagamentos do período' })).toContainText('Aluguel · abatimento')

  // The search finds it by its description and opens it on the profile.
  if ((page.viewportSize()?.width ?? 0) >= 880) {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: /Buscar (devedor|credor) ou dívida/ }).fill('alug')
    const list = page.getByRole('listbox', { name: 'Resultados da busca' })
    await expect(list.getByRole('option', { name: /Aluguel/ })).toContainText(/Mãe Aberta · restam R\$\s2\.000,00/)
    await list.getByRole('option', { name: /Aluguel/ }).click()
  } else {
    await page.goto('/debtors')
    await page.getByRole('searchbox', { name: /Buscar (devedor|credor) ou dívida/ }).fill('alug')
    const found = page.getByRole('list', { name: 'Dívidas encontradas' })
    await expect(found).toContainText(/Aluguel/)
    await found.getByRole('link').click()
  }
  await expect(page).toHaveURL(new RegExp(`/debtors/${mae.id}\\?divida=`))
  await expect(sec).toBeInViewport()

  // Abater "Tudo" pays it off → Quitadas.
  await sec.getByRole('button', { name: 'Abater da dívida Aluguel' }).click()
  await ab.getByRole('button', { name: /^Tudo · R\$\s2\.000,00$/ }).click()
  await ab.getByRole('button', { name: /^Abater e quitar · R\$\s2\.000,00$/ }).click()
  await expect(sec).toHaveCount(0)
  await page.getByRole('tab', { name: /Quitadas/ }).click()
  await expect(page.getByText(/^Sem vencimento · quitada em /)).toBeVisible()
})
