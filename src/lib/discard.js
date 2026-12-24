// Rejeitar uma oportunidade, do mesmo jeito no painel e na revisão do Claude:
//   1. guarda título e link em `discarded_opportunities`, para a coleta não
//      trazer de volta;
//   2. avisa o post de origem, para ele sair de "Resultados por fonte";
//   3. apaga a oportunidade do catálogo.
// O passo 1 vem primeiro: se ele falhar, nada foi apagado e nada ficou
// registrado como rejeitado.
import { faltaNoBanco, MIGRACAO_DESCARTE } from './databaseCheck.js';

export function erroDeDescarte(error) {
  if (faltaNoBanco(error)) {
    return new Error(`Nada foi apagado. Falta criar a tabela discarded_opportunities no banco: rode ${MIGRACAO_DESCARTE} no SQL Editor do Supabase de produção.`);
  }
  return new Error(error?.message || 'Não foi possível guardar a oportunidade rejeitada.');
}

export function linhaDescartada(opportunity, reason, source) {
  return {
    opportunity_id: opportunity.id,
    title: opportunity.title || '(sem título)',
    link: opportunity.link || null,
    reason,
    source,
  };
}

export async function descartarOportunidade(supabase, { opportunity, reason, source, nota }) {
  const { error: logError } = await supabase.from('discarded_opportunities')
    .insert(linhaDescartada(opportunity, reason, source));
  if (logError) throw erroDeDescarte(logError);

  await supabase.from('sentinel_posts')
    .update({ status: 'rejected', error: nota || reason })
    .eq('opportunity_id', opportunity.id);

  // Com RLS, um delete sem permissão não dá erro: ele só não apaga nada.
  const { data: apagadas, error } = await supabase.from('opportunities')
    .delete().eq('id', opportunity.id).select('id');
  if (error) throw new Error(error.message);
  if (!apagadas?.length) throw new Error('O banco não apagou a oportunidade. Confira se o seu acesso é de Admin ou Editor.');
}
