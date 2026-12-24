// O que o código espera do banco e ainda pode não existir lá.
//
// Caso real (dezembro/2026): `discarded_opportunities` estava no código desde
// 28/11, mas a migration nunca foi rodada em produção. "Rejeitar" dava erro, a
// limpeza das 6h falhava em silêncio e ninguém via o motivo. Agora o painel
// confere sozinho e mostra qual arquivo falta rodar.
//
// Sem import do cliente Supabase de propósito: o painel, o cron e o servidor
// MCP usam este mesmo arquivo, cada um com o seu cliente.

export const MIGRACAO_DESCARTE = 'supabase/migrations/20261128130000_discarded_opportunities.sql';
export const MIGRACAO_DATAS = 'supabase/migrations/20261223120000_opportunity_dates.sql';

export const COLUNAS_DE_DATA = ['opens_at', 'closes_at', 'repeats_yearly'];

const MIGRACOES = [
  {
    arquivo: MIGRACAO_DESCARTE,
    semEla: 'Rejeitar dá erro, e a oportunidade continua na fila.',
    tabela: 'discarded_opportunities',
    coluna: 'id',
  },
  {
    arquivo: MIGRACAO_DATAS,
    semEla: 'As datas de abertura e de fechamento não ficam guardadas. Só o texto que aparece no site é salvo.',
    tabela: 'opportunities',
    coluna: 'opens_at',
  },
];

// Códigos que o Postgres (42P01, 42703) e o PostgREST (PGRST205, PGRST204)
// devolvem quando a tabela ou a coluna não existe.
const CODIGOS_DE_AUSENCIA = new Set(['42P01', '42703', 'PGRST205', 'PGRST204']);

export function faltaNoBanco(error) {
  return Boolean(error && CODIGOS_DE_AUSENCIA.has(error.code));
}

// Lista as migrations que ainda precisam ser rodadas. Um erro de outro tipo
// (rede, permissão) não conta: na dúvida, não acusa o banco.
export async function migracoesPendentes(supabase) {
  const respostas = await Promise.all(MIGRACOES.map(async (migracao) => {
    const { error } = await supabase.from(migracao.tabela).select(migracao.coluna).limit(1);
    return faltaNoBanco(error) ? migracao : null;
  }));
  return respostas.filter(Boolean);
}

// Tira da linha as colunas de data, para gravar num banco sem a migration.
export function semColunasDeData(linha) {
  return Object.fromEntries(Object.entries(linha).filter(([coluna]) => !COLUNAS_DE_DATA.includes(coluna)));
}
