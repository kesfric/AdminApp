import { useEffect, useState } from 'react';
import { fetchMigracoesPendentes } from '../lib/opportunities';

// Avisa quando o banco está atrás do código. Some sozinho depois que alguém
// roda o arquivo e recarrega o painel.
export function DatabaseNotice() {
  const [pendentes, setPendentes] = useState([]);
  useEffect(() => {
    let ativo = true;
    fetchMigracoesPendentes()
      .then((lista) => { if (ativo) setPendentes(lista); })
      .catch(() => { /* sem resposta do banco não dá para afirmar nada */ });
    return () => { ativo = false; };
  }, []);

  if (!pendentes.length) return null;
  return (
    <div className="workflow-notice workflow-notice--warning database-notice" role="status">
      <strong>{pendentes.length === 1 ? 'Falta rodar 1 arquivo no banco' : `Faltam rodar ${pendentes.length} arquivos no banco`}</strong>
      <ul>
        {pendentes.map((migracao) => (
          <li key={migracao.arquivo}><code>{migracao.arquivo}</code> {migracao.semEla}</li>
        ))}
      </ul>
      <small>Onde rodar: Supabase de produção, SQL Editor.</small>
    </div>
  );
}
