import { describe, expect, test } from 'bun:test';
import { approvalChecks, isOfficialLink } from './reviewDecision.js';

const today = new Date(2026, 10, 28);
const good = {
  title: 'Programa Bloomer', description: 'Programa de 3 anos para meninas do ensino médio em STEM.',
  link: 'https://www.institutoblooma.org.br/bloomer', qualification_status: 'qualified',
  cost: 'Totalmente Financiado', level: ['Ensino Médio'], deadline: '15 de março de 2027',
};

describe('revisão diária do Claude: travas de aprovação', () => {
  test('aprova quando tudo passa', () => {
    expect(approvalChecks(good, today)).toEqual({ ok: true, failures: [] });
    expect(approvalChecks({ ...good, deadline: 'Inscrições contínuas' }, today).ok).toBe(true);
  });

  test('link do Instagram ou de agregador nunca é aprovado (casos reais da fila Revisar)', () => {
    expect(isOfficialLink('https://instagram.com/p/DfU4Y1GlFUD')).toBe(false);
    expect(isOfficialLink('https://opportunitiescorners.com/faspe-fellowship-2027')).toBe(false);
    expect(isOfficialLink('https://wp.me/p23f03-o8q')).toBe(false);
    expect(isOfficialLink('https://www.harvardmun.org/application-process')).toBe(true);
    expect(approvalChecks({ ...good, link: 'https://instagram.com/p/x' }, today).ok).toBe(false);
  });

  test('prazo vencido, vazio ou só com o mês bloqueia', () => {
    expect(approvalChecks({ ...good, deadline: '10 de novembro de 2026' }, today).failures[0]).toContain('já passou');
    expect(approvalChecks({ ...good, deadline: null }, today).failures).toContain('sem prazo');
    expect(approvalChecks({ ...good, deadline: 'Fevereiro' }, today).failures[0]).toContain('data completa');
  });

  test('abertura marcada para o futuro passa, mesmo sem a data em que fecha', () => {
    // Olimpíada de Português: abre em 18/01/2027.
    expect(approvalChecks({ ...good, deadline: 'Abre em 18 de janeiro', opens_at: '2027-01-18' }, today)).toEqual({ ok: true, failures: [] });
    expect(approvalChecks({ ...good, deadline: null, opens_at: '2027-01-18', closes_at: '2027-05-04' }, today).ok).toBe(true);
  });

  test('previsão da última edição não basta para a revisão automática (caso real: OBMEP)', () => {
    const { ok, failures } = approvalChecks({ ...good, deadline: 'Costuma abrir no começo de fevereiro', opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true }, today);
    expect(ok).toBe(false);
    expect(failures).toEqual(['só tem a data da última edição (4 de fevereiro a 16 de março de 2026) — confirme a nova']);
    expect(approvalChecks({ ...good, deadline: 'Data a conferir' }, today).failures).toEqual(['sem prazo']);
    expect(approvalChecks({ ...good, deadline: 'Aberta desde 20 de novembro', opens_at: '2026-11-20' }, today).failures).toEqual(['já abriu, mas falta a data em que fecha']);
  });

  test('custo pago, nível vazio e desqualificada bloqueiam', () => {
    expect(approvalChecks({ ...good, cost: '$850 por trimestre' }, today).ok).toBe(false);
    expect(approvalChecks({ ...good, level: [] }, today).ok).toBe(false);
    expect(approvalChecks({ ...good, qualification_status: 'unqualified' }, today).ok).toBe(false);
  });
});
