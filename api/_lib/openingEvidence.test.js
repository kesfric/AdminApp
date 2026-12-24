import { describe, expect, test } from 'bun:test';
import { decideDeadlineOutcome, needsDeadlineCheck } from './deadlineCheck.js';
import { findOpeningEvidence } from './openingEvidence.js';
import { findRelevantDeadlineEvidence, vagueDeadlineChange } from '../sentinel.js';

const today = new Date(2026, 11, 23, 12);
const page = (text) => [{ url: 'https://oficial.org', text }];
const iso = (date) => (date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : null);
const find = (text) => {
  const result = findOpeningEvidence(page(text), today);
  return result && [iso(result.opens), iso(result.closes)];
};

describe('dia em que as inscrições abrem', () => {
  test('período em português, por extenso e em números', () => {
    expect(find('Inscrições: 4 de fevereiro a 16 de março de 2027.')).toEqual(['2027-02-04', '2027-03-16']);
    expect(find('As inscrições vão de 27 de fevereiro até 1º de maio de 2027')).toEqual(['2027-02-27', '2027-05-01']);
    expect(find('Período de inscrição: 04/02/2027 a 16/03/2027')).toEqual(['2027-02-04', '2027-03-16']);
  });

  test('período que atravessa o ano (caso real: OBMF)', () => {
    expect(find('Inscrições de 23 de novembro a 31 de março de 2027')).toEqual(['2026-11-23', '2027-03-31']);
  });

  test('só a abertura', () => {
    expect(find('As inscrições abrem em 18 de janeiro de 2027.')).toEqual(['2027-01-18', null]);
    expect(find('Abertura das inscrições: 18/01/2027')).toEqual(['2027-01-18', null]);
    expect(find('Applications open on January 18, 2027 for all students.')).toEqual(['2027-01-18', null]);
    expect(find('Registration opens 1 February 2027')).toEqual(['2027-02-01', null]);
  });

  test('não confunde com fechamento, evento, vaga ou edição passada', () => {
    for (const text of [
      'Applications are open until January 31, 2027.',
      'Applications open now! Deadline: January 31, 2027.',
      'Inscrições abertas até 31 de janeiro de 2027.',
      'The program starts on July 5, 2027.',
      'Counselor job applications open January 18, 2027.',
      'Inscrições: 4 de fevereiro a 16 de março de 2026.',
      'As inscrições abrem em 18 de janeiro.',           // sem o ano, não dá para afirmar
      'As inscrições abrem em 31 de fevereiro de 2027.', // dia que não existe
    ]) expect([text, find(text)]).toEqual([text, null]);
  });
});

describe('verificação de prazos com a abertura', () => {
  const opportunity = { id: 1, title: 'OBMEP', link: 'https://oficial.org', deadline: 'Fevereiro', status: 'Aprovada', inscricoes: 'Aberta' };
  const decide = (text, extra = {}) => decideDeadlineOutcome({ opportunity: { ...opportunity, ...extra }, sources: page(text), fingerprint: 'x', today });

  test('guarda as duas datas e calcula o texto do site', () => {
    const outcome = decide('Inscrições: 4 de fevereiro a 16 de março de 2027.');
    expect(outcome).toMatchObject({ kind: 'opening', needsAi: false });
    expect(outcome.patch).toEqual({ opens_at: '2027-02-04', closes_at: '2027-03-16', deadline: 'Abre em 4 de fevereiro', inscricoes: 'Aberta' });
    expect(outcome.evidence.quote).toBe('Inscrições: 4 de fevereiro a 16 de março de 2027.');
  });

  test('só a abertura: não inventa o fechamento', () => {
    expect(decide('As inscrições abrem em 18 de janeiro de 2027.').patch).toEqual({ opens_at: '2027-01-18', closes_at: null, deadline: 'Abre em 18 de janeiro', inscricoes: 'Aberta' });
  });

  test('não repete o que já está salvo', () => {
    const saved = { opens_at: '2027-02-04', closes_at: '2027-03-16', deadline: 'Abre em 4 de fevereiro' };
    expect(decide('Inscrições: 4 de fevereiro a 16 de março de 2027.', saved).kind).toBe('nothing');
  });

  test('sem abertura na página, continua como antes', () => {
    expect(decide('Application deadline: March 15, 2027.').patch).toEqual({ deadline: '15 de março de 2027', inscricoes: 'Aberta' });
  });

  test('confere de novo dez dias antes de fechar', () => {
    const row = { ...opportunity, deadline: '31 de dezembro de 2026' };
    expect(needsDeadlineCheck({ ...row, deadline_checked_at: '2026-12-01T00:00:00Z' }, today)).toBe(true);
    expect(needsDeadlineCheck({ ...row, deadline_checked_at: '2026-12-20T00:00:00Z' }, today)).toBe(false);
    expect(needsDeadlineCheck({ ...row, deadline: '20 de janeiro de 2027' }, today)).toBe(false);
  });
});

test('no período sem "de" antes da primeira data, o prazo é o último dia', () => {
  expect(findRelevantDeadlineEvidence(page('Inscrições: 4 de fevereiro a 16 de março de 2027.'), today)?.value).toBe('16 de março de 2027');
  expect(findRelevantDeadlineEvidence(page('Período de inscrições de 4 de fevereiro a 16 de março de 2027.'), today)?.value).toBe('16 de março de 2027');
});

test('o Sentinel não propõe apagar a frase calculada', () => {
  expect(vagueDeadlineChange('Costuma abrir no começo de fevereiro')).toBeNull();
  expect(vagueDeadlineChange('Abre em 18 de janeiro')).toBeNull();
  expect(vagueDeadlineChange('Fevereiro')).toEqual({ before: 'Fevereiro', after: null });
});
