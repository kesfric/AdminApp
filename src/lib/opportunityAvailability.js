export const OPPORTUNITY_AVAILABILITY = {
  OPEN: 'Inscrições abertas',
  UPCOMING: 'Ainda não abriu',
  CLOSED: 'Inscrições encerradas',
  UNKNOWN: 'Disponibilidade não informada',
};

// Quem ainda vai abrir (ou costuma abrir todo ano) não está aberto nem
// encerrado. As datas respondem isso antes da coluna `inscricoes`, que só tem
// dois valores.
const AINDA_NAO_ABRIU = new Set(['vai_abrir', 'previsao']);

export function opportunityAvailability(opportunity) {
  if (AINDA_NAO_ABRIU.has(opportunity?.situacao?.estado)) return OPPORTUNITY_AVAILABILITY.UPCOMING;
  if (opportunity?.inscricoesAbertas === true) return OPPORTUNITY_AVAILABILITY.OPEN;
  if (opportunity?.inscricoesAbertas === false) return OPPORTUNITY_AVAILABILITY.CLOSED;
  return OPPORTUNITY_AVAILABILITY.UNKNOWN;
}

export function availabilityVariant(opportunity) {
  const availability = opportunityAvailability(opportunity);
  if (availability === OPPORTUNITY_AVAILABILITY.OPEN) return 'success';
  if (availability === OPPORTUNITY_AVAILABILITY.UPCOMING) return 'primary';
  if (availability === OPPORTUNITY_AVAILABILITY.CLOSED) return 'danger';
  return 'neutral';
}
