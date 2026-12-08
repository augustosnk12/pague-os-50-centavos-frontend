import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from './renderApp'
import { fakeGet, fixtures } from './fakeApi'
import { api } from '../lib/axios'
import { subjectOf, whenLabel, openedToday } from '../lib/tickets'

vi.mock('../lib/axios', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const msg = (id: string, author: 'USER' | 'ADMIN', body: string, at: string, meta: string | null = null) => ({ id, author, body, meta, createdAt: at })
const T14 = { number: 14, kind: 'IDEA', status: 'ANSWERED', unread: true, createdAt: '2026-11-13T12:00:00.000Z', lastMessageAt: '2026-11-15T18:40:00.000Z', preview: 'Seria ótimo poder anexar o comprovante do Pix na parcela', messageCount: 2 }
const T9 = { number: 9, kind: 'BUG', status: 'CLOSED', unread: false, createdAt: '2026-10-12T12:00:00.000Z', lastMessageAt: '2026-10-13T12:30:00.000Z', preview: 'O Painel ficou em branco depois de trocar o tema.', messageCount: 3 }
const T14_FULL = { ...T14, messages: [msg('m1', 'USER', 'Seria ótimo poder anexar o comprovante do Pix na parcela.', '2026-11-13T12:00:00.000Z'), msg('m2', 'ADMIN', 'Boa ideia! Anotei.', '2026-11-15T18:40:00.000Z')] }

let mine: unknown[]
let plan = fixtures.plan
beforeEach(() => {
  vi.setSystemTime(new Date('2026-11-16T12:00:00-03:00'))
  mine = [T14, T9]
  plan = fixtures.plan
  get.mockReset().mockImplementation((url: string) =>
    Promise.resolve({ data: url === '/me/plan' ? plan : url === '/me/tickets' ? mine : url === '/me/tickets/14' ? T14_FULL : fakeGet(url) }))
  post.mockReset()
})

describe('Chamados (item 77) · lógica', () => {
  it('assunto, data só com o dia e chamados abertos nas últimas 24 h', () => {
    expect(subjectOf('O app é gratuito mesmo? Tem limite?')).toBe('O app é gratuito mesmo')
    expect(subjectOf('x'.repeat(80))).toHaveLength(58)
    expect([whenLabel('2026-11-16T10:00:00-03:00', '2026-11-16'), whenLabel('2026-11-15T23:00:00-03:00', '2026-11-16'), whenLabel('2026-10-13T12:00:00-03:00', '2026-11-16')]).toEqual(['hoje', 'ontem', '13 out'])
    const now = Date.parse('2026-11-16T12:00:00-03:00')
    expect(openedToday([{ createdAt: '2026-11-16T09:00:00-03:00' }, { createdAt: '2026-11-15T13:00:00-03:00' }, { createdAt: '2026-11-15T11:00:00-03:00' }], now)).toBe(2)
  })
})

describe('Chamados (item 77) · a pessoa', () => {
  it('Configurações mostra "Fale comigo · 1 nova"; a lista tem situação, ponto de nova e só a data', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    await user.click(await screen.findByRole('button', { name: 'Fale comigo, 1 resposta nova' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fale comigo' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Seus chamados' })
    expect(within(list).getByRole('button', { name: /^Chamado 14, Sugestão: Seria ótimo poder anexar o comprovante do Pix na parcela\. Respondido, resposta nova\. ontem$/ })).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: /^Chamado 9, Erro: O Painel ficou em branco depois de trocar o tema\. Encerrado\. 13 out$/ })).toBeInTheDocument()
  })

  it('novo chamado: contador, mínimo de 10, detalhes técnicos só em Erro; abre e oferece "Ver chamado"', async () => {
    post.mockResolvedValue({ data: { number: 16, kind: 'BUG', status: 'WAITING', unread: false, createdAt: '2026-11-16T15:00:00.000Z', lastMessageAt: '2026-11-16T15:00:00.000Z', messages: [] } })
    const user = userEvent.setup()
    renderApp('/fale-comigo')
    await user.click(await screen.findByRole('button', { name: /Novo chamado/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Novo chamado' })
    expect(sheet).toHaveTextContent('Pelo menos 10 caracteres · até 3 chamados por dia')
    expect(within(sheet).queryByRole('switch', { name: /Enviar detalhes técnicos/ })).toBeNull()
    await user.click(within(sheet).getByRole('radio', { name: 'Erro' }))
    expect(within(sheet).getByRole('switch', { name: /Enviar detalhes técnicos/ })).toHaveAttribute('aria-checked', 'true')
    const text = within(sheet).getByRole('textbox', { name: /Mensagem/ })
    await user.type(text, 'curto')
    await user.click(within(sheet).getByRole('button', { name: /Enviar/ }))
    expect(post).not.toHaveBeenCalled()
    await user.type(text, ' demais, agora não')
    expect(sheet).toHaveTextContent('Até 3 chamados por dia · hoje: 0 de 3')
    expect(sheet).toHaveTextContent('23/2000')
    await user.click(within(sheet).getByRole('button', { name: /Enviar/ }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/me/tickets', { kind: 'BUG', message: 'curto demais, agora não', meta: expect.stringMatching(/^v[\d.]+ · .+ · \d+×\d+/) }))
    const done = await screen.findByRole('dialog', { name: 'Chamado aberto' })
    expect(done).toHaveTextContent('Chamado #16 aberto. Obrigado! Eu leio todas e respondo assim que possível.')
    expect(done).not.toHaveTextContent('@')
  })

  it('no limite do dia: "Novo chamado" fica desativado e o aviso explica', async () => {
    const today = (n: number) => ({ ...T9, number: n, status: 'WAITING', createdAt: '2026-11-16T10:00:00-03:00' })
    mine = [today(1), today(2), today(3)]
    renderApp('/fale-comigo')
    expect(await screen.findByText(/^Você já abriu 3 chamados hoje, o limite por dia\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Novo chamado/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('o chamado: conversa, resposta com contador; o 429 vira o aviso do limite de respostas', async () => {
    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 429, data: { error: 'Too many replies today' } } })
    const user = userEvent.setup()
    renderApp('/fale-comigo/14')
    expect(await screen.findByRole('heading', { level: 1, name: 'Seria ótimo poder anexar o comprovante do Pix na parcela' })).toBeInTheDocument()
    const thread = screen.getByRole('list', { name: 'Mensagens do chamado #14' })
    expect(within(thread).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Vocêsex, 13 nov|^Você13 nov/),
      expect.stringMatching(/^Pague os 50 centavosontemBoa ideia! Anotei\.$/),
    ])
    const box = screen.getByRole('textbox', { name: 'Responder' })
    await user.type(box, 'Valeu!')
    expect(screen.getByText('6/2000')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Enviar resposta/ }))
    expect(await screen.findByText(/^Você já enviou 20 respostas hoje/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Responder' })).toBeNull()
  })
})

describe('Chamados (item 77) · o admin', () => {
  const adminList = {
    items: [
      { ...T14, number: 13, status: 'WAITING', unread: true, preview: 'O app é gratuito mesmo? Tem limite?', origin: 'LANDING', name: 'Pedro', email: 'pedro@email.com', hasAccount: false },
      { ...T14, number: 15, status: 'WAITING', unread: false, kind: 'QUESTION', preview: 'Como mudo o vencimento', origin: 'APP', name: 'Carla', email: 'carla@email.com', hasAccount: true },
    ],
    counts: { WAITING: 2, ANSWERED: 1, CLOSED: 0 },
  }
  const T13 = { ...adminList.items[0], messages: [msg('l1', 'USER', 'O app é gratuito mesmo? Tem limite?', '2026-11-15T22:47:00.000Z')] }
  beforeEach(() => {
    plan = { ...fixtures.plan, isAdmin: true }
    get.mockImplementation((url: string, cfg?: { params?: { status?: string } }) =>
      Promise.resolve({ data: url === '/me/plan' ? plan : url === '/admin/tickets' ? (cfg?.params?.status === 'ANSWERED' ? { ...adminList, items: [] } : adminList) : url === '/admin/tickets/13' ? T13 : fakeGet(url) }))
  })

  it('Administração abre em Chamados: filtros com contagem, origem Landing; filtro pede à API', async () => {
    const user = userEvent.setup()
    renderApp('/admin')
    const tabs = await screen.findByRole('tablist', { name: 'Administração' })
    expect(await within(tabs).findByRole('tab', { name: /Chamados/ })).toHaveTextContent('2')
    const chips = within(await screen.findByRole('group', { name: 'Filtrar chamados' })).getAllByRole('button').map((b) => b.textContent)
    expect(chips).toEqual(['Aguardando você · 2', 'Respondidos · 1', 'Encerrados · 0', 'Todos · 3'])
    expect(screen.getByRole('button', { name: /^Chamado 13 de Pedro, pela landing, Sugestão: O app é gratuito mesmo\. Aguardando você, não lido$/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Respondidos/ }))
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/tickets', { params: { status: 'ANSWERED' } }))
    expect(await screen.findByText('Nada por aqui')).toBeInTheDocument()
  })

  it('o chamado da landing: aviso, resposta só por e-mail', async () => {
    post.mockResolvedValue({ data: { ...T13, status: 'ANSWERED' } })
    const user = userEvent.setup()
    renderApp('/admin/chamados/13')
    expect(await screen.findByText(/^Veio pela landing: a pessoa não tem conta\./)).toBeInTheDocument()
    expect(screen.getByText('Sai por e-mail para pedro@email.com (remetente do app).')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Responder' }), 'É gratuito, sim.')
    await user.click(screen.getByRole('button', { name: /Enviar resposta/ }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/admin/tickets/13/messages', { message: 'É gratuito, sim.' }))
  })

  it('quem não é admin vê "Página não encontrada" no chamado', async () => {
    plan = fixtures.plan
    renderApp('/admin/chamados/13')
    expect(await screen.findByText('Página não encontrada')).toBeInTheDocument()
    expect(get).not.toHaveBeenCalledWith('/admin/tickets/13')
  })
})
