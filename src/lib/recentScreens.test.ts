import { describe, it, expect, beforeEach } from 'vitest'
import { noteScreen, recentScreens, resetRecentScreens } from './recentScreens'

describe('últimas telas para os detalhes técnicos (item 77)', () => {
  beforeEach(resetRecentScreens)

  it('as 3 últimas, sem repetir em seguida; Fale comigo não conta; nunca o nome de quem está no perfil', () => {
    expect(recentScreens()).toBe('')
    for (const p of ['/dashboard', '/dashboard', '/debtors', '/debtors/ckx123abc', '/settings', '/fale-comigo', '/fale-comigo/14']) noteScreen(p)
    expect(recentScreens()).toBe('Devedores › Perfil › Configurações')
    noteScreen('/admin/chamados/3')
    expect(recentScreens()).toBe('Perfil › Configurações › Administração')
    noteScreen('/rota-que-nao-existe')
    expect(recentScreens()).toBe('Perfil › Configurações › Administração')
  })
})
