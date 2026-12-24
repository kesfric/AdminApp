import { useState } from 'react';
import { Card, Badge, Button, Dialog, Field, Input, PublishFailures } from '../components';
import { approvalChecks } from '../../mcp/reviewDecision.js';
import { Ic } from '../lib/icons';
import D from '../lib/data';

// Página dedicada: lista TODAS as oportunidades com status "Em revisão", pra
// quem faz a revisão aprovar, rejeitar ou corrigir antes de aprovar. Cada
// cartão já diz o que falta para poder publicar.
export default function Revisao({ onOpen, onEdit, onApprove, onReject, perms = {} }) {
  const [q, setQ] = useState('');
  const [aprovando, setAprovando] = useState(null);
  const [rejeitar, setRejeitar] = useState(null);   // oportunidade a rejeitar (confirmação)
  const [motivo, setMotivo] = useState('');
  const [rejeitando, setRejeitando] = useState(false);

  const todas = D.opportunities.filter((o) => o.status === 'Em revisão');
  const rows = q
    ? todas.filter((o) => o.titulo.toLowerCase().includes(q.toLowerCase()))
    : todas;

  const aprovar = async (o) => {
    if (!onApprove) return;
    setAprovando(o.id);
    try { await onApprove(o); }
    finally { setAprovando(null); }
  };
  const confirmarRejeicao = async () => {
    setRejeitando(true);
    try { await onReject?.(rejeitar, motivo.trim()); }
    finally { setRejeitando(false); setRejeitar(null); setMotivo(''); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <Input placeholder="Buscar oportunidade em revisão…" icon={Ic('search', 'ico-sm')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Badge variant="warning">{todas.length} pendente{todas.length === 1 ? '' : 's'}</Badge>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {rows.map((o) => (
          <Card key={o.id} interactive onClick={() => onOpen && onOpen(o)}>
            <div className="opp-row" style={{ display: 'flex', gap: 16, padding: '18px 20px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  {o.destaque && Ic('star', 'ico-star')}
                  <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 17, letterSpacing: '-0.01em' }}>{o.titulo}</h3>
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-foreground)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {Ic('target', 'ico-xs')} {o.areaAtuacao}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <Badge variant={D.tipoVariant[o.tipo] || 'neutral'}>{o.tipo}</Badge>
                  {o.custo && <Badge variant={D.custoVariant[o.custo] || 'neutral'}>{o.custo}</Badge>}
                  {o.nivel.map((n) => <Badge key={n} variant="neutral">{n}</Badge>)}
                  {o.qualificacao === 'pending' && o.motivoQualificacao && <Badge variant="warning">Elegibilidade incerta</Badge>}
                </div>
                <OQueFalta linha={o._raw} />
              </div>
              <div className="opp-row-actions" style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, minWidth: 168 }}>
                <Badge variant={D.statusVariant[o.status]} dot>{o.status}</Badge>
                {(o.situacao?.frase || o.prazo) && (
                  <div style={{ fontSize: 12.5, color: 'var(--muted-foreground)', display: 'flex', alignItems: 'center', gap: 5, textAlign: 'right' }}>
                    {Ic('calendar', 'ico-xs')} {o.situacao?.frase || o.prazo}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
                  {perms.canWrite && onReject && (
                    <Button variant="ghost" size="sm" onClick={() => setRejeitar(o)}>Rejeitar</Button>
                  )}
                  {perms.canWrite && (
                    <Button variant="outline" size="sm" onClick={() => onEdit && onEdit(o)} iconLeft={Ic('pencil', 'ico-xs')}>Editar</Button>
                  )}
                  {perms.canWrite && (
                    <Button variant="primary" size="sm" onClick={() => aprovar(o)} disabled={aprovando === o.id}
                      iconLeft={Ic('circle-check', 'ico-xs')}>
                      {aprovando === o.id ? 'Aprovando…' : 'Aprovar'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        ))}

        {rows.length === 0 && (
          <Card flat>
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--muted-foreground)' }}>
              <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center' }}>{Ic('circle-check', 'ico')}</div>
              {todas.length === 0 ? 'Nenhuma oportunidade em revisão no momento.' : 'Nenhuma oportunidade encontrada com essa busca.'}
            </div>
          </Card>
        )}
      </div>

      <Dialog open={Boolean(rejeitar)} onClose={() => setRejeitar(null)}
        title="Rejeitar oportunidade?" description={rejeitar?.titulo}
        footer={<>
          <Button variant="ghost" onClick={() => setRejeitar(null)} disabled={rejeitando}>Cancelar</Button>
          <Button variant="destructive" onClick={confirmarRejeicao} disabled={rejeitando}>{rejeitando ? 'Rejeitando…' : 'Rejeitar'}</Button>
        </>}>
        <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 14px' }}>Ela sai do painel. O título e o link ficam guardados, para a coleta não trazer de volta.</p>
        <Field label="Motivo (opcional)" htmlFor="rev-motivo">
          <Input id="rev-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: só aceita quem mora em Gana" />
        </Field>
      </Dialog>
    </div>
  );
}

function OQueFalta({ linha }) {
  if (!linha) return null;
  const { failures } = approvalChecks(linha);
  if (!failures.length) return null;
  return (
    <div className="review-failures">
      <strong>Falta conferir</strong>
      <PublishFailures failures={failures} />
    </div>
  );
}
