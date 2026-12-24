import { describe, expect, test } from 'bun:test';
import { atualizarFrasesDePrazo, excluirDesqualificadas } from '../cron/scrape-sources.js';
import { descartarOportunidade } from '../../src/lib/discard.js';

// Cliente Supabase de mentira: guarda o que foi pedido e responde o combinado.
function fakeSupabase(respostas = {}) {
  const chamadas = [];
  const from = (tabela) => {
    const chamada = { tabela, acao: 'select', valores: null, filtros: [] };
    const consulta = new Proxy({}, {
      get(_, metodo) {
        if (metodo === 'then') {
          const resposta = respostas[`${tabela}.${chamada.acao}`] || { data: [], error: null };
          chamadas.push(chamada);
          return (resolve) => resolve(resposta);
        }
        return (...args) => {
          if (['insert', 'update', 'delete'].includes(metodo)) Object.assign(chamada, { acao: metodo, valores: args[0] ?? null });
          else if (metodo !== 'select') chamada.filtros.push([metodo, ...args]);
          return consulta;
        };
      },
    });
    return consulta;
  };
  return { from, chamadas, feitas: (tabela, acao) => chamadas.filter((c) => c.tabela === tabela && c.acao === acao) };
}
const semTabela = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.discarded_opportunities' in the schema cache" } };

describe('rejeitar', () => {
  const pedido = { opportunity: { id: 7, title: 'Global Youth Summit', link: 'https://x.org' }, reason: 'Só para quem mora em Gana', source: 'painel' };

  test('sem a tabela no banco, não apaga nada e diz qual arquivo rodar (caso real: dezembro/2026)', async () => {
    const supabase = fakeSupabase({ 'discarded_opportunities.insert': semTabela });
    await expect(descartarOportunidade(supabase, pedido)).rejects.toThrow('20261128130000_discarded_opportunities.sql');
    expect(supabase.feitas('opportunities', 'delete')).toHaveLength(0);
    expect(supabase.feitas('sentinel_posts', 'update')).toHaveLength(0);
  });

  test('guarda título e link, avisa o post e só então apaga', async () => {
    const supabase = fakeSupabase({ 'opportunities.delete': { data: [{ id: 7 }], error: null } });
    await descartarOportunidade(supabase, pedido);
    expect(supabase.chamadas.map((c) => `${c.tabela}.${c.acao}`)).toEqual(['discarded_opportunities.insert', 'sentinel_posts.update', 'opportunities.delete']);
    expect(supabase.chamadas[0].valores).toEqual({ opportunity_id: 7, title: 'Global Youth Summit', link: 'https://x.org', reason: 'Só para quem mora em Gana', source: 'painel' });
  });

  test('avisa quando o banco não deixa apagar (RLS não dá erro, só não apaga)', async () => {
    await expect(descartarOportunidade(fakeSupabase(), pedido)).rejects.toThrow('Admin ou Editor');
  });

  test('a limpeza diária explica o mesmo problema', async () => {
    const supabase = fakeSupabase({ 'opportunities.select': { data: [{ id: 1, title: 'X' }], error: null }, 'discarded_opportunities.insert': semTabela });
    await expect(excluirDesqualificadas(supabase)).rejects.toThrow('discarded_opportunities');
    expect(supabase.feitas('opportunities', 'delete')).toHaveLength(0);
  });
});

describe('frases de prazo atualizadas todo dia', () => {
  const linhas = [
    // abre hoje: a frase vira a data em que fecha
    { id: 1, deadline: 'Abre em 18 de janeiro', inscricoes: 'Aberta', opens_at: '2027-01-18', closes_at: '2027-05-04', repeats_yearly: true },
    // fechou ontem e repete: vira previsão, e a data que só estava no texto é guardada
    { id: 2, deadline: '17 de janeiro de 2027', inscricoes: 'Aberta', opens_at: '2026-09-16', closes_at: null, repeats_yearly: true },
    // fechou ontem e não repete
    { id: 3, deadline: '17 de janeiro de 2027', inscricoes: 'Aberta', opens_at: null, closes_at: '2027-01-17', repeats_yearly: false },
    // já está certa: não grava de novo
    { id: 4, deadline: 'Costuma abrir no começo de fevereiro', inscricoes: 'Aberta', opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true },
  ];

  test('recalcula só o que mudou', async () => {
    const supabase = fakeSupabase({ 'opportunities.select': { data: linhas, error: null } });
    expect(await atualizarFrasesDePrazo(supabase, new Date(2027, 0, 18, 6))).toBe(3);
    const gravadas = Object.fromEntries(supabase.feitas('opportunities', 'update').map((c) => [c.filtros[0][2], c.valores]));
    expect(gravadas).toEqual({
      1: { deadline: '4 de maio de 2027', inscricoes: 'Aberta', closes_at: '2027-05-04' },
      2: { deadline: 'Costuma abrir no meio de setembro', inscricoes: 'Aberta', closes_at: '2027-01-17' },
      3: { deadline: '17 de janeiro de 2027', inscricoes: 'Encerrada', closes_at: '2027-01-17' },
    });
  });

  test('banco sem as colunas de data: não faz nada, e a coleta segue', async () => {
    const supabase = fakeSupabase({ 'opportunities.select': { data: null, error: { code: '42703', message: 'column opportunities.opens_at does not exist' } } });
    expect(await atualizarFrasesDePrazo(supabase)).toBe(0);
  });
});
