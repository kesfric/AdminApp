import { useCallback, useState } from 'react';
import { approvalChecks } from '../../mcp/reviewDecision.js';
import { Button } from './Button';
import { Dialog } from './Dialog';

// Antes de publicar, confere as mesmas travas da revisão do Claude (link
// oficial, custo, nível e data). Se algo faltar, mostra o que é. A decisão
// continua sendo da pessoa: ela pode voltar e corrigir ou publicar mesmo assim.
//
//   const [conferir, dialogo] = usePublishCheck();
//   if (!(await conferir(linhaDoBanco))) return;
export function usePublishCheck() {
  const [pedido, setPedido] = useState(null);

  const conferir = useCallback((linha) => {
    const { ok, failures } = approvalChecks(linha);
    if (ok) return Promise.resolve(true);
    return new Promise((resolve) => setPedido({ titulo: linha.title, failures, resolve }));
  }, []);

  const responder = (publicar) => { pedido?.resolve(publicar); setPedido(null); };

  const dialogo = (
    <Dialog open={Boolean(pedido)} onClose={() => responder(false)}
      title="Falta conferir antes de publicar" description={pedido?.titulo}
      footer={<>
        <Button variant="outline" onClick={() => responder(true)}>Publicar mesmo assim</Button>
        <Button variant="primary" onClick={() => responder(false)}>Voltar e corrigir</Button>
      </>}>
      <PublishFailures failures={pedido?.failures} />
    </Dialog>
  );
  return [conferir, dialogo];
}

export function PublishFailures({ failures = [] }) {
  if (!failures.length) return null;
  return <ul className="publish-failures">{failures.map((failure) => <li key={failure}>{failure.charAt(0).toUpperCase() + failure.slice(1)}</li>)}</ul>;
}
