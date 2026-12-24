// Leitura E escrita das oportunidades no Supabase (com traducao pro formato da UI).
import { supabase, isSupabaseConfigured } from './supabase';
import { mapOpportunities, mapOpportunity } from './mapOpportunity';
import { faltaNoBanco, migracoesPendentes, semColunasDeData } from './databaseCheck';
import { descartarOportunidade } from './discard';
import { formularioParaColunas, temDatas } from './opportunityDates';

// ---------------------------------------------------------------------------
// LEITURA
// ---------------------------------------------------------------------------
const OPPORTUNITY_SELECT = [
  'id', 'title', 'description', 'link', 'deadline', 'areas', 'level', 'location',
  'audience', 'cost', 'language', 'keywords', 'eligibility', 'process', 'applicants',
  'additionals', 'resources', 'status', 'inscricoes', 'review', 'created_at', 'type',
  'sentinel_discovery_key', 'qualification_status', 'qualification_reason',
].join(',');
const OPPORTUNITY_SELECT_COM_DATAS = `${OPPORTUNITY_SELECT},opens_at,closes_at,repeats_yearly`;

export async function fetchOpportunities({ throwOnError = false } = {}) {
  if (!isSupabaseConfigured) return [];
  const ler = (colunas) => supabase
    .from('opportunities')
    .select(colunas)
    .order('created_at', { ascending: false });
  let { data, error } = await ler(OPPORTUNITY_SELECT_COM_DATAS);
  // Banco sem a migration das datas: lê sem elas. Senão o catálogo inteiro
  // sumiria do painel por causa de três colunas.
  if (faltaNoBanco(error)) ({ data, error } = await ler(OPPORTUNITY_SELECT));
  if (error) {
    if (throwOnError) throw new Error(error.message);
    console.error('[Access+] Erro ao ler oportunidades do Supabase:', error.message);
    return [];
  }
  return mapOpportunities(data);
}

// ---------------------------------------------------------------------------
// TRADUCAO REVERSA: formulario do editor (PT) -> linha do banco (colunas EN)
// ---------------------------------------------------------------------------
const splitCommas = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

// status da UI ('Publicada'/'Rascunho'/'Aprovada'/'Em revisão') -> status do banco.
// Só diz se um humano aprovou a oportunidade. Nada a ver com disponibilidade:
// quem responde "dá pra se inscrever?" é a coluna `inscricoes`.
function statusParaBanco(ui) {
  if (ui === 'Publicada' || ui === 'Aprovada') return 'Aprovada';
  return 'Revisar';   // 'Rascunho' / 'Em revisão' / qualquer outro
}

// Switch "Inscrições abertas" do editor -> coluna `inscricoes`.
// Ligado = 'Aberta' (dá pra se inscrever), desligado = 'Encerrada' (prazo passou).
function inscricoesParaBanco(inscricoesAbertas) {
  return inscricoesAbertas === false ? 'Encerrada' : 'Aberta';
}

// Prazo do formulário -> colunas do banco. Só recalcula o texto do site quando
// alguém mexeu nas datas: corrigir um erro de digitação na descrição não pode
// mudar, sem querer, o prazo que o estudante vê.
function prazoParaBanco(form) {
  if (!form.datasMudaram) {
    return { deadline: form.prazo || null, inscricoes: inscricoesParaBanco(form.inscricoesAbertas) };
  }
  const colunas = { ...formularioParaColunas(form.datas), deadline_checked_at: new Date().toISOString() };
  // Sem nenhuma data, quem diz se fechou é o botão "Inscrições abertas".
  return temDatas(form.datas) ? colunas : { ...colunas, inscricoes: inscricoesParaBanco(form.inscricoesAbertas) };
}

// Monta a linha do banco a partir do formulario do editor. `existente` = o _raw
// da oportunidade sendo editada (pra preservar campos que o form nao tem: link,
// language, resources — quando nao vierem no form).
export function formParaLinha(form, uiStatus, existente = null) {
  const ex = existente || {};
  return {
    title: form.titulo || '',
    description: form.descricao || '',
    type: form.tipo || '',
    level: form.nivel || [],
    audience: form.publicoAlvo || [],
    areas: form.interesse || [],
    cost: form.custo || null,
    location: form.local || null,
    // colunas de TEXTO no banco (o mapper divide em lista na leitura):
    eligibility: form.elegibilidade || '',
    process: form.processo || '',
    applicants: form.dicas || '',            // "dicas de contemplados"
    additionals: form.infoAdicional || '',
    keywords: Array.isArray(form.tags) ? form.tags : splitCommas(form.tags),
    language: form.lingua || ex.language || null,
    link: form.link || ex.link || null,
    // editor guarda recursos no formato da UI {plataforma,titulo,meta};
    // o banco guarda {platform,label,url} (jsonb).
    resources: Array.isArray(form.recursos)
      ? form.recursos
          .map((r) => ({ platform: r.plataforma || '', label: r.titulo || '', url: r.meta || '' }))
          .filter((r) => r.url || r.label)
      : (ex.resources || []),
    status: statusParaBanco(uiStatus),
    ...prazoParaBanco(form),
  };
}

// ---------------------------------------------------------------------------
// ESCRITA (create / update / delete)  — sujeita ao RLS do Supabase
// ---------------------------------------------------------------------------
function garantirConfig() {
  if (!isSupabaseConfigured) throw new Error('Supabase nao configurado (.env).');
}

async function gravar(linha, comando) {
  let { data, error } = await comando(linha);
  // Banco sem a migration das datas: salva o texto que o site mostra e o resto.
  if (faltaNoBanco(error) && 'closes_at' in linha) ({ data, error } = await comando(semColunasDeData(linha)));
  if (error) throw new Error(error.message);
  return mapOpportunity(data);
}

export async function createOpportunity(linha) {
  garantirConfig();
  return gravar(linha, (valores) => supabase.from('opportunities').insert(valores).select().single());
}

export async function updateOpportunity(id, campos) {
  garantirConfig();
  return gravar(campos, (valores) => supabase.from('opportunities').update(valores).eq('id', id).select().single());
}

// Antes de excluir, avisa no log do Sentinel (sentinel_posts) que aquela
// origem não vira mais oportunidade — sem isso, o post ligado a ela continua
// para sempre com o rótulo "Qualificada" em "Resultados por fonte", como se
// a oportunidade ainda existisse no catálogo (mesmo já excluída).
// O post também sai de "qualified" (vira "rejected"): antes ficava qualificado
// e, depois do delete, sem oportunidade ligada — e voltava a aparecer.
async function marcarPostsComoRemovidos(opportunityId, nota) {
  if (!opportunityId) return;
  await supabase.from('sentinel_posts')
    .update({ status: 'rejected', error: nota || `Removida do catálogo em ${new Date().toLocaleDateString('pt-BR')}.` })
    .eq('opportunity_id', opportunityId);
}

// Descartar uma oportunidade (fora do público): guarda título e link em
// `discarded_opportunities` — é isso que impede a coleta de trazê-la de novo —
// e APAGA a linha do catálogo. Mesma regra da revisão diária do Claude e da
// limpeza automática do cron.
export async function discardOpportunity(id, reason = 'Descartada manualmente no painel.') {
  garantirConfig();
  const { data: opp, error: readError } = await supabase.from('opportunities').select('id, title, link').eq('id', id).single();
  if (readError) throw new Error(readError.message);
  await descartarOportunidade(supabase, {
    opportunity: opp, reason, source: 'painel',
    nota: `Descartada em ${new Date().toLocaleDateString('pt-BR')}: ${reason}`,
  });
}

// Migrations que o código espera e o banco ainda não tem (ver databaseCheck.js).
export async function fetchMigracoesPendentes() {
  if (!isSupabaseConfigured) return [];
  return migracoesPendentes(supabase);
}

export async function deleteOpportunity(id) {
  garantirConfig();
  // Precisa rodar ANTES do delete: a FK sentinel_posts.opportunity_id é
  // "on delete set null", então depois de excluir a oportunidade não dá mais
  // pra achar o post pelo opportunity_id.
  try { await marcarPostsComoRemovidos(id); } catch { /* não bloqueia a exclusão por causa do log */ }
  const { error } = await supabase.from('opportunities').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// id real da linha no banco, a partir de uma oportunidade ja mapeada pra UI.
export const idDoBanco = (o) => (o && o._raw ? o._raw.id : (o ? o.id : null));

export { isSupabaseConfigured };
