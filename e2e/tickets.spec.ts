/** Item 77: "Fale comigo" as tickets — the person opens and follows; the admin answers in Administração (real API). */
import { test, expect, adminSession, applySession } from './support/fixtures'

test('Chamados: abrir (Erro, com detalhes), responder pela Administração, ver a resposta nova, responder, encerrar; limite do dia', async ({ page, session, request, a11y }) => {
  const admin = await adminSession(request)

  // The person: Configurações → Fale comigo → Novo chamado.
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Fale comigo' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Fale comigo' })).toBeVisible()
  await expect(page.getByText('Nenhum chamado ainda')).toBeVisible()
  await a11y('tickets-empty')
  await page.getByRole('button', { name: /Novo chamado/ }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Novo chamado' })
  await sheet.getByRole('radio', { name: 'Erro' }).click()
  await expect(sheet.getByRole('switch', { name: /Enviar detalhes técnicos/ })).toHaveAttribute('aria-checked', 'true')
  await sheet.getByRole('textbox', { name: /Mensagem/ }).fill('O botão de WhatsApp não abre no meu celular.')
  await expect(sheet.getByText('44/2000')).toBeVisible()
  await a11y('ticket-new')
  await sheet.getByRole('button', { name: /Enviar/ }).click()
  const done = page.getByRole('dialog', { name: 'Chamado aberto' })
  await expect(done).toContainText(/Chamado #\d+ aberto\. Obrigado! Eu leio todas e respondo assim que possível\./)
  await done.getByRole('button', { name: 'Ver chamado' }).click()
  await expect(page).toHaveURL(/\/fale-comigo\/\d+$/)
  const number = Number(page.url().split('/').pop())
  await expect(page.getByRole('heading', { level: 1, name: 'O botão de WhatsApp não abre no meu celular' })).toBeVisible()
  await expect(page.getByText('Aguardando resposta')).toBeVisible()
  await a11y('ticket-thread')

  // The admin: Administração opens on Chamados; the technical details are there; reply.
  await page.context().clearCookies()
  await applySession(page, admin)
  await page.goto('/admin')
  await expect(page.getByRole('tab', { name: /Chamados/ })).toHaveAttribute('aria-selected', 'true')
  const row = page.getByRole('button', { name: new RegExp(`^Chamado ${number} de Augusto Silva, Erro: O botão de WhatsApp não abre no meu celular\\. Aguardando você, não lido$`) })
  await expect(row).toBeVisible()
  await a11y('admin-tickets')
  await row.click()
  await expect(page).toHaveURL(new RegExp(`/admin/chamados/${number}$`))
  // The screen opened before Fale comigo (Configurações), never "Fale comigo" itself.
  await expect(page.locator('.lt-tk-tech')).toContainText(/v[\d.]+ · .+ · \d+×\d+ · Configurações$/)
  await page.getByRole('textbox', { name: 'Responder' }).fill('Oi! Você tem o WhatsApp instalado nesse aparelho?')
  await a11y('admin-ticket')
  await page.getByRole('button', { name: /Enviar resposta/ }).click()
  await expect(page.getByText('Respondido')).toBeVisible()
  const seen = await admin.api('GET', `/admin/tickets/${number}`)
  expect(seen.messages.map((m: { author: string }) => m.author)).toEqual(['USER', 'ADMIN'])

  // The person again: "1 nova", the reply, answer back, close.
  await page.context().clearCookies()
  await applySession(page, session)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Fale comigo, 1 resposta nova' }).click()
  await page.getByRole('button', { name: new RegExp(`^Chamado ${number},.*Respondido, resposta nova`) }).click()
  await expect(page.getByText('Oi! Você tem o WhatsApp instalado nesse aparelho?')).toBeVisible()
  await page.getByRole('textbox', { name: 'Responder' }).fill('Tenho, sim: é o Business.')
  await page.getByRole('button', { name: /Enviar resposta/ }).click()
  await expect(page.getByText('Tenho, sim: é o Business.')).toBeVisible()
  await expect(page.getByText('Aguardando resposta')).toBeVisible()
  await page.getByRole('button', { name: /Encerrar chamado/ }).click()
  await expect(page.getByText('Chamado encerrado. Responder abre de novo.')).toBeVisible()

  // Daily limit: two more today = 3 → "Novo chamado" stops, and the API says 429 too.
  await session.api('POST', '/me/tickets', { kind: 'IDEA', message: 'Uma ideia para depois' })
  await session.api('POST', '/me/tickets', { kind: 'QUESTION', message: 'Uma dúvida qualquer aqui' })
  await page.goto('/fale-comigo')
  await expect(page.getByText(/^Você já abriu 3 chamados hoje, o limite por dia\./)).toBeVisible()
  await expect(page.getByRole('button', { name: /Novo chamado/ })).toHaveAttribute('aria-disabled', 'true')
  const r = await request.fetch(`${process.env.API_URL ?? 'http://localhost:3100'}/me/tickets`, {
    method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, data: { kind: 'OTHER', message: 'A quarta do dia, recusada' },
  })
  expect(r.status()).toBe(429)
})
