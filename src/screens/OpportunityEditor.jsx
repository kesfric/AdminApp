import { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardBody, Button, Input, Textarea, Select, Field, Switch, Checkbox, Badge, Dialog, DatePicker } from '../components';
import TagSelector from '../components/TagSelector';
import { Ic } from '../lib/icons';
import D from '../lib/data';
import { fetchOpportunityTags } from '../lib/tags';
import { parseCatalogDeadline, isRollingDeadline } from '../lib/deadline';
import {
  colunasDoSite, datasParaFormulario, ehFraseCalculada, erroNasDatas, formularioParaDatas, situacaoDasDatas, temDatas,
} from '../lib/opportunityDates';

function Chips({ options, value, onToggle }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" onClick={() => onToggle(o)}
            style={{
              padding: '7px 13px', borderRadius: 'var(--radius-pill)', cursor: 'pointer',
              fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 600,
              border: '1px solid ' + (on ? 'var(--azul)' : 'var(--border)'),
              background: on ? 'var(--azul)' : 'var(--card)',
              color: on ? '#fff' : 'var(--ink)',
              transition: 'all .12s ease',
            }}>{o}</button>
        );
      })}
    </div>
  );
}

function EditorSection({ title, children }) {
  return (
    <Card flat>
      <CardHeader style={{ paddingBottom: 4 }}><CardTitle style={{ fontSize: 16 }}>{title}</CardTitle></CardHeader>
      <CardBody style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 12 }}>{children}</CardBody>
    </Card>
  );
}

// Únicas opções que o <select> de plataforma abaixo conhece. Um valor que não
// esteja aqui (ex.: "google", de um resultado de busca salvo automaticamente)
// não corresponde a nenhuma <option> — o navegador então mostra a PRIMEIRA
// opção da lista como se estivesse selecionada, mesmo sem o React saber (foi
// isso que fez um link comum aparecer rotulado "YouTube"). Normalizar pra
// "website" ao carregar o formulário evita esse engano.
const KNOWN_RESOURCE_PLATFORMS = new Set(['youtube', 'reddit', 'instagram', 'tiktok', 'website']);
const normalizeRecursos = (recursos) => (Array.isArray(recursos) ? recursos : []).map((r) => ({
  ...r, plataforma: KNOWN_RESOURCE_PLATFORMS.has(r.plataforma) ? r.plataforma : 'website',
}));

// Mesmo problema do platform acima, só que com "Custo": oportunidades salvas
// antes da regra de só aceitar Bolsa/Gratuito/Totalmente Financiado ficaram
// com um valor livre no banco (ex.: "$850 por trimestre..."). Um <select>
// controlado cujo value não bate com NENHUMA <option> faz o navegador mostrar
// a PRIMEIRA opção da lista como se já estivesse escolhida — então quem edita
// vê "Bolsa" (primeira da lista) marcado, acha que já está certo, salva sem
// tocar no campo, e o texto livre antigo continua lá porque o estado do React
// nunca mudou. Normalizar pra string vazia força o <select> a mostrar
// "Selecione…" de verdade, então a primeira escolha do usuário conta como
// mudança real e dispara o onChange.
const REPETE_OPCOES = { sim: 'Sim', nao: 'Não', '': 'Não sei' };

const COST_OPTIONS = ['Bolsa', 'Gratuito', 'Totalmente Financiado'];
const normalizeCusto = (custo) => (COST_OPTIONS.includes(custo) ? custo : '');

export default function OpportunityEditor({ opp, onCancel, onSave, onDelete, onRunSentinel, perms = { canWrite: true } }) {
  const isNew = !opp;
  const unqualified = opp?.qualificacao === 'unqualified';
  const get = (k, d) => (opp && opp[k] != null ? opp[k] : d);
  const [form, setForm] = useState({
    titulo: get('titulo', ''), tipo: get('tipo', 'Bolsas de Estudo'),
    link: get('link', ''), lingua: get('lingua', ''),
    areaAtuacao: get('areaAtuacao', ''), custo: isNew ? 'Gratuito' : normalizeCusto(get('custo', '')),
    local: get('local', ''), prazo: get('prazo', ''),
    datas: datasParaFormulario(opp?._raw),
    recursos: normalizeRecursos(get('recursos', [])),
    nivel: get('nivel', []), interesse: get('interesse', []),
    publicoAlvo: get('publicoAlvo', []) || [],
    inscricoesAbertas: get('inscricoesAbertas', true), destaque: get('destaque', false),
    descricao: get('descricao', ''),
    elegibilidade: (get('elegibilidade', []) || []).join('\n'),
    processo: get('processo', ''),
    dicas: (get('dicas', []) || []).join('\n'),
    infoAdicional: get('infoAdicional', ''),
    tags: get('tagsRelacionadas', []) || [],
  });
  const [datasIniciais] = useState(form.datas);
  const [availableTags, setAvailableTags] = useState([]);
  const [researching, setResearching] = useState(false);
  const [sentinelNotice, setSentinelNotice] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setData = (k, v) => setForm((f) => ({ ...f, datas: { ...f.datas, [k]: v } }));
  const toggleIn = (k) => (o) => set(k, form[k].includes(o) ? form[k].filter((x) => x !== o) : form[k].concat(o));
  const F = (key) => D.filters.find((f) => f.key === key).options;

  // Datas: o texto do site só muda se alguém mexer nelas nesta edição.
  const datasMudaram = JSON.stringify(form.datas) !== JSON.stringify(datasIniciais);
  const erroDeData = erroNasDatas(form.datas);
  const datasLidas = formularioParaDatas(form.datas);
  const previa = situacaoDasDatas(datasLidas);
  const noSite = datasMudaram ? colunasDoSite(datasLidas) : { deadline: form.prazo || 'A confirmar', inscricoes: form.inscricoesAbertas === false ? 'Encerrada' : 'Aberta' };
  const textoAntigo = form.prazo && !parseCatalogDeadline(form.prazo) && !isRollingDeadline(form.prazo) && !ehFraseCalculada(form.prazo) ? form.prazo : '';
  const salvar = (status) => { if (!erroDeData) onSave({ ...form, datasMudaram }, status); };

  useEffect(() => {
    let active = true;
    fetchOpportunityTags({ activeOnly: true })
      .then((rows) => { if (active) setAvailableTags(rows); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const runSentinel = async () => {
    if (!window.confirm('O Sentinel analisará a versão salva no catálogo. Mudanças ainda não salvas serão descartadas ao abrir a análise. Continuar?')) return;
    setResearching(true); setSentinelNotice(null);
    try {
      const proposal = await onRunSentinel(opp);
      setSentinelNotice(proposal);
    } catch (error) {
      setSentinelNotice({ error: error.message });
    } finally { setResearching(false); }
  };

  // --- Recursos online (vídeos, posts, links úteis) ---
  const addRecurso = (plataforma) =>
    set('recursos', [...form.recursos, { plataforma, titulo: '', meta: '' }]);
  const setRecurso = (i, k, v) =>
    set('recursos', form.recursos.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const removeRecurso = (i) =>
    set('recursos', form.recursos.filter((_, idx) => idx !== i));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 860 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <Button variant="ghost" size="sm" iconLeft={Ic('arrow-left', 'ico-sm')} onClick={onCancel}>Voltar</Button>
        <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 22, letterSpacing: '-0.02em' }}>
          {isNew ? 'Nova oportunidade' : 'Editar oportunidade'}
        </h1>
        {!isNew && <Badge variant={D.statusVariant[opp.status]} dot>{opp.status}</Badge>}
        <div style={{ flex: 1 }} />
        {!isNew && onRunSentinel && <Button variant="outline" iconLeft={Ic('sparkles', 'ico-sm')} onClick={runSentinel} disabled={!perms.canWrite || researching}>{researching ? 'Analisando…' : 'Analisar com Sentinel'}</Button>}
      </div>

      {sentinelNotice?.error && <div className="workflow-notice workflow-notice--error">A análise falhou. {sentinelNotice.error}</div>}
      {sentinelNotice && !sentinelNotice.error && (
        <div className="workflow-notice workflow-notice--success">
          {sentinelNotice.changes > 0
            ? 'Análise concluída. Abra o Sentinel para comparar as sugestões e as fontes.'
            : 'Análise concluída. O Sentinel não encontrou mudanças comprovadas.'}
        </div>
      )}

      <EditorSection title="Informações básicas">
        <Field label="Título da oportunidade" htmlFor="ed-t">
          <Input id="ed-t" value={form.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder="Ex.: Olimpíada Brasileira de Matemática" />
        </Field>
        <Field label="Link da oportunidade" htmlFor="ed-link" hint="A página oficial de inscrição/informações.">
          <Input id="ed-link" type="url" value={form.link} onChange={(e) => set('link', e.target.value)} placeholder="https://..." />
        </Field>
        <Field label="Área de atuação" htmlFor="ed-a"><Input id="ed-a" value={form.areaAtuacao} onChange={(e) => set('areaAtuacao', e.target.value)} placeholder="Ex.: Matemática" /></Field>
        <Field label="Língua exigida" htmlFor="ed-lang" hint="Língua necessária para participar.">
          <Select id="ed-lang" value={form.lingua} onChange={(e) => set('lingua', e.target.value)}>
            <option value="">—</option>
            <option>Português</option><option>Inglês</option><option>Espanhol</option>
            <option>Francês</option><option>Outro</option>
          </Select>
        </Field>
        <div className="ap-form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Field label="Tipo" htmlFor="ed-tp">
            <Select id="ed-tp" value={form.tipo} onChange={(e) => set('tipo', e.target.value)}>
              {F('tipo').map((o) => <option key={o}>{o}</option>)}
            </Select>
          </Field>
          <Field label="Custo" htmlFor="ed-c">
            <Select id="ed-c" value={form.custo} onChange={(e) => set('custo', e.target.value)}>
              {!form.custo && <option value="" disabled>Selecione…</option>}
              {F('custo').map((o) => <option key={o}>{o}</option>)}
            </Select>
            {!form.custo && <small style={{ color: 'var(--danger, #c0392b)' }}>Valor antigo não reconhecido (provavelmente um preço em dinheiro). Escolha uma opção e salve para corrigir.</small>}
          </Field>
        </div>
      </EditorSection>

      <EditorSection title="Classificação">
        <Field label="Nível"><Chips options={F('nivel')} value={form.nivel} onToggle={toggleIn('nivel')} /></Field>
        <Field label="Interesse"><Chips options={F('interesse')} value={form.interesse} onToggle={toggleIn('interesse')} /></Field>
        <Field label="Público-alvo" hint="Marque apenas se a oportunidade tiver recorte ou incentivo explícito para esse público. Deixe em branco se for aberta a qualquer estudante.">
          <Chips options={F('publicoAlvo')} value={form.publicoAlvo} onToggle={toggleIn('publicoAlvo')} />
        </Field>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px', background: 'var(--neutral-50)', borderRadius: 'var(--radius-md)' }}>
          {temDatas(form.datas)
            ? <small style={{ color: 'var(--muted-foreground)' }}>Se está aberta ou encerrada, sai das datas em “Prazo e local”.</small>
            : <Switch label="Inscrições abertas" checked={form.inscricoesAbertas} onChange={(e) => set('inscricoesAbertas', e.target.checked)} />}
          <Switch label="Destacar na home"   checked={form.destaque}         onChange={(e) => set('destaque', e.target.checked)} />
        </div>
      </EditorSection>

      <EditorSection title="Prazo e local">
        {textoAntigo && !datasMudaram && (
          <div className="workflow-notice workflow-notice--warning">
            No catálogo está escrito “{textoAntigo}”, e não dá para saber se é quando abre, quando fecha ou o dia da prova. Confira no site oficial e preencha as datas.
          </div>
        )}
        <div className="ap-form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Field label="Abre em" htmlFor="ed-abre">
            <DatePicker id="ed-abre" value={form.datas.abre} disabled={form.datas.continua} onChange={(v) => setData('abre', v)} />
          </Field>
          <Field label="Fecha em" htmlFor="ed-fecha" error={erroDeData}>
            <DatePicker id="ed-fecha" value={form.datas.fecha} disabled={form.datas.continua} onChange={(v) => setData('fecha', v)} />
          </Field>
        </div>
        <Checkbox checked={form.datas.continua} onChange={(e) => setData('continua', e.target.checked)} label="Inscrições contínuas (sem data para fechar)" />
        {!form.datas.continua && (
          <Field label="Repete todo ano?" hint="Só achou a data da última edição? Coloque essa mesma e marque “Sim”. O estudante vai ver que é uma previsão.">
            <Chips options={Object.values(REPETE_OPCOES)} value={[REPETE_OPCOES[form.datas.repete]]}
              onToggle={(rotulo) => setData('repete', Object.keys(REPETE_OPCOES).find((k) => REPETE_OPCOES[k] === rotulo))} />
          </Field>
        )}
        <div className="prazo-previa" aria-live="polite">
          <span>No site vai aparecer</span>
          <strong>{noSite.inscricoes === 'Encerrada' ? 'Inscrições encerradas' : noSite.deadline}</strong>
          {previa.detalhe && (datasMudaram || !textoAntigo) && <small>{previa.detalhe}. Por enquanto, isto só aparece aqui no painel.</small>}
        </div>
        <Field label="Local" htmlFor="ed-l" hint="Onde a oportunidade acontece (ex.: Remoto, ou uma cidade)."><Input id="ed-l" value={form.local} onChange={(e) => set('local', e.target.value)} placeholder="Ex.: Remoto, ou Salvador, BA" /></Field>
      </EditorSection>

      <EditorSection title="Conteúdo">
        <Field label="Descrição" htmlFor="ed-d">
          <Textarea id="ed-d" rows={3} value={form.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder="Explique, em linguagem simples, para quem é a oportunidade." />
        </Field>
        <Field label="Elegibilidade" htmlFor="ed-el" hint="Liste apenas quem pode participar, com um critério objetivo por linha.">
          <Textarea id="ed-el" rows={3} value={form.elegibilidade} onChange={(e) => set('elegibilidade', e.target.value)} />
        </Field>
        <Field label="Sobre o processo" htmlFor="ed-pr">
          <Textarea id="ed-pr" rows={3} value={form.processo} onChange={(e) => set('processo', e.target.value)} />
        </Field>
        <Field label="Dicas de contemplados" htmlFor="ed-di" hint="Um item por linha.">
          <Textarea id="ed-di" rows={3} value={form.dicas} onChange={(e) => set('dicas', e.target.value)} />
        </Field>
        <Field label="Informações adicionais" htmlFor="ed-ia">
          <Textarea id="ed-ia" rows={2} value={form.infoAdicional} onChange={(e) => set('infoAdicional', e.target.value)} />
        </Field>
        <Field label="Tags" hint="Escolha termos específicos sobre temas, atividades, habilidades, entregas e benefícios.">
          <TagSelector tags={availableTags} value={form.tags} onChange={(value) => set('tags', value)} disabled={!perms.canWrite} />
        </Field>
      </EditorSection>

      <EditorSection title="Recursos online">
        <p style={{ fontSize: 13.5, color: 'var(--muted-foreground)', margin: 0 }}>
          Vídeos, discussões, posts e links úteis. Escolha a plataforma, dê um título e cole o link.
        </p>

        {form.recursos.map((r, i) => (
          <div key={i} className="ap-resource-row" style={{ display: 'grid', gridTemplateColumns: '150px 1fr 1.4fr auto', gap: 10, alignItems: 'center' }}>
            <Select value={r.plataforma} onChange={(e) => setRecurso(i, 'plataforma', e.target.value)}>
              <option value="youtube">YouTube</option>
              <option value="reddit">Reddit</option>
              <option value="instagram">Instagram</option>
              <option value="tiktok">TikTok</option>
              <option value="website">Website</option>
            </Select>
            <Input value={r.titulo} onChange={(e) => setRecurso(i, 'titulo', e.target.value)} placeholder="Título" />
            <Input type="url" value={r.meta} onChange={(e) => setRecurso(i, 'meta', e.target.value)} placeholder="https://..." />
            <Button variant="ghost" size="icon" aria-label="Remover recurso"
              onClick={() => removeRecurso(i)} style={{ color: 'var(--vermelha)' }}>
              {Ic('trash-2', 'ico-sm')}
            </Button>
          </div>
        ))}
        {form.recursos.length === 0 && (
          <p style={{ fontSize: 13, color: 'var(--muted-foreground)', margin: 0 }}>Nenhum recurso adicionado ainda.</p>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button variant="outline" size="sm" iconLeft={Ic('youtube', 'ico-sm')} onClick={() => addRecurso('youtube')}>Adicionar YouTube</Button>
          <Button variant="outline" size="sm" iconLeft={Ic('message-circle', 'ico-sm')} onClick={() => addRecurso('reddit')}>Adicionar Reddit</Button>
          <Button variant="outline" size="sm" iconLeft={Ic('instagram', 'ico-sm')} onClick={() => addRecurso('instagram')}>Adicionar Instagram</Button>
          <Button variant="outline" size="sm" iconLeft={Ic('link', 'ico-sm')} onClick={() => addRecurso('website')}>Adicionar link</Button>
        </div>
      </EditorSection>

      {/* Sticky action bar */}
      <div style={{
        position: 'sticky', bottom: 0, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
        padding: '14px 16px', background: 'rgba(255,255,255,.9)', backdropFilter: 'blur(8px)',
        border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-md)',
      }}>
        {!isNew && <Button variant="ghost" iconLeft={Ic('trash-2', 'ico-sm')} style={{ color: 'var(--vermelha)' }} onClick={() => setConfirm(true)}>Excluir</Button>}
        <div style={{ flex: 1 }} />
        <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button variant="outline" iconLeft={Ic('save', 'ico-sm')} onClick={() => salvar('Rascunho')} disabled={Boolean(erroDeData)}>Salvar rascunho</Button>
        <Button variant="primary" iconLeft={Ic('send', 'ico-sm')} onClick={() => salvar('Publicada')} disabled={unqualified || Boolean(erroDeData)} title={unqualified ? 'Revise a qualificação antes de publicar.' : undefined}>Publicar</Button>
      </div>

      <Dialog open={confirm} onClose={() => setConfirm(false)}
        title="Excluir oportunidade?" description="Esta ação não pode ser desfeita."
        footer={<>
          <Button variant="ghost" onClick={() => setConfirm(false)}>Cancelar</Button>
          <Button variant="destructive" iconLeft={Ic('trash-2', 'ico-sm')} onClick={() => { setConfirm(false); onDelete(opp); }}>Excluir</Button>
        </>}>
        "{form.titulo || 'Esta oportunidade'}" será removida permanentemente.
      </Dialog>
    </div>
  );
}
