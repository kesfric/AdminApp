import { describe, expect, test } from 'bun:test';
import { isDeadlineWithinNextMonth, parseCatalogDeadline } from './deadline.js';
import {
  colunasDoSite, datasParaFormulario, ehFraseCalculada, erroNasDatas, formularioParaColunas,
  lerDatas, ordemPorData, situacaoDasDatas,
} from './opportunityDates.js';

const hoje = new Date(2026, 11, 23, 18, 30); // 23/12/2026, à noite
const ler = (row, quando = hoje) => situacaoDasDatas(lerDatas(row), quando);

describe('a frase que o estudante lê', () => {
  test('aberta: diz até quando (caso real: Diamond Challenge)', () => {
    expect(ler({ opens_at: '2026-09-16', closes_at: '2027-01-14' })).toEqual({ estado: 'aberta', frase: 'Aberta até 14 de janeiro', detalhe: '' });
  });

  test('o último dia ainda conta como aberta, e o seguinte não', () => {
    const row = { closes_at: '2027-01-14', repeats_yearly: false };
    expect(ler(row, new Date(2027, 0, 14, 23, 0)).estado).toBe('aberta');
    expect(ler(row, new Date(2027, 0, 15, 0, 5)).estado).toBe('encerrada');
  });

  test('vai abrir em dia marcado (caso real: Olimpíada de Português)', () => {
    expect(ler({ opens_at: '2027-01-18' })).toEqual({ estado: 'vai_abrir', frase: 'Abre em 18 de janeiro', detalhe: '' });
    expect(ler({ opens_at: '2027-01-18', closes_at: '2027-05-04' }).detalhe).toBe('Fecha em 4 de maio de 2027');
  });

  test('só a última edição: vira previsão, com a edição escrita junto (caso real: OBMEP)', () => {
    expect(ler({ opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true })).toEqual({
      estado: 'previsao',
      frase: 'Costuma abrir no começo de fevereiro',
      detalhe: 'Na última edição: 4 de fevereiro a 16 de março de 2026',
    });
    expect(ler({ opens_at: '2026-02-27', closes_at: '2026-05-01', repeats_yearly: true })).toMatchObject({
      frase: 'Costuma abrir no fim de fevereiro',
      detalhe: 'Na última edição: 27 de fevereiro a 1º de maio de 2026',
    });
    expect(ler({ closes_at: '2026-03-16', repeats_yearly: true })).toMatchObject({ frase: 'Costuma fechar no meio de março' });
  });

  test('não promete que repete quando ninguém confirmou', () => {
    expect(ler({ closes_at: '2026-03-16' })).toEqual({ estado: 'a_conferir', frase: 'Data a conferir', detalhe: 'Na última edição, fechou em 16 de março de 2026' });
    expect(ler({ closes_at: '2026-03-16', repeats_yearly: false }).estado).toBe('encerrada');
  });

  test('texto antigo só com o mês não vira data (97 linhas em dezembro/2026)', () => {
    expect(ler({ deadline: 'Fevereiro' })).toEqual({ estado: 'a_conferir', frase: 'Data a conferir', detalhe: 'No catálogo está escrito “Fevereiro”' });
    expect(ler({ deadline: null })).toEqual({ estado: 'a_conferir', frase: 'Data a conferir', detalhe: '' });
    expect(ler({ deadline: 'Data a conferir' }).detalhe).toBe('');
  });

  test('frase escrita à mão no Supabase aparece igual no painel', () => {
    expect(ler({ deadline: 'Costuma abrir no começo de fevereiro' })).toEqual({ estado: 'a_conferir', frase: 'Costuma abrir no começo de fevereiro', detalhe: '' });
  });

  test('inscrições contínuas', () => {
    expect(ler({ deadline: 'Inscrições contínuas' }).frase).toBe('Aberta o ano todo');
  });

  test('abriu e ninguém achou o fechamento', () => {
    const row = { opens_at: '2027-01-18', repeats_yearly: true };
    expect(ler(row, new Date(2027, 0, 20))).toMatchObject({ estado: 'aberta', frase: 'Aberta desde 18 de janeiro' });
    expect(ler(row, new Date(2027, 5, 20)).estado).toBe('previsao');
  });

  test('data distante diz o ano', () => {
    expect(ler({ closes_at: '2027-12-20' }).frase).toBe('Aberta até 20 de dezembro de 2027');
  });
});

describe('leitura das colunas', () => {
  test('o texto com data completa vence closes_at (o Sentinel ainda escreve no texto)', () => {
    expect(ler({ deadline: '15 de março de 2027', closes_at: '2026-03-16', opens_at: '2026-02-04', repeats_yearly: true }).frase).toBe('Aberta até 15 de março');
  });

  test('abertura da edição nova ignora o fechamento da antiga', () => {
    expect(ler({ opens_at: '2027-02-04', closes_at: '2026-03-16' })).toMatchObject({ estado: 'vai_abrir', detalhe: '' });
  });

  test('abertura de uma edição antiga não vale para o fechamento novo', () => {
    expect(lerDatas({ deadline: '15 de janeiro de 2028', opens_at: '2026-09-16' }).abre).toBeNull();
  });

  test('datas impossíveis são ignoradas', () => {
    expect(lerDatas({ closes_at: '2027-02-31' }).fecha).toBeNull();
    expect(lerDatas({ opens_at: 'amanhã' }).abre).toBeNull();
  });
});

describe('o que vai para o site', () => {
  const site = (row, quando = hoje) => colunasDoSite(lerDatas(row), quando);

  test('aberta grava a data completa, que a newsletter reconhece', () => {
    const { deadline, inscricoes } = site({ opens_at: '2026-09-16', closes_at: '2027-01-14' });
    expect(deadline).toBe('14 de janeiro de 2027');
    expect(inscricoes).toBe('Aberta');
    expect(isDeadlineWithinNextMonth(deadline, hoje)).toBe(true);
  });

  test('nenhuma frase é confundida com data de fechamento', () => {
    for (const row of [
      { opens_at: '2027-01-18' }, { opens_at: '2027-12-18' },
      { opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true },
      { closes_at: '2026-03-16' }, { deadline: 'Fevereiro' },
    ]) {
      const { deadline, inscricoes } = site(row);
      expect(parseCatalogDeadline(deadline)).toBeNull();
      expect(ehFraseCalculada(deadline)).toBe(true);
      expect(inscricoes).toBe('Aberta');
    }
  });

  test('só fecha no site quem fechou e não volta', () => {
    expect(site({ closes_at: '2026-03-16', repeats_yearly: false })).toEqual({ deadline: '16 de março de 2026', inscricoes: 'Encerrada' });
    expect(site({ closes_at: '2026-03-16', repeats_yearly: true })).toEqual({ deadline: 'Costuma fechar no meio de março', inscricoes: 'Aberta' });
  });

  test('ler de novo o que foi gravado dá a mesma situação', () => {
    for (const row of [
      { opens_at: '2026-09-16', closes_at: '2027-01-14', repeats_yearly: true },
      { opens_at: '2027-01-18', closes_at: '2027-05-04', repeats_yearly: null },
      { opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true },
      { opens_at: null, closes_at: '2026-03-16', repeats_yearly: false },
    ]) {
      expect(ler({ ...row, ...site(row) })).toEqual(ler(row));
    }
  });

  test('textos antigos não são frases calculadas', () => {
    for (const texto of ['Fevereiro', 'anual', '14 de janeiro de 2027', '', null]) expect(ehFraseCalculada(texto)).toBe(false);
  });
});

describe('formulário', () => {
  test('ida e volta', () => {
    const row = { deadline: 'Costuma abrir no começo de fevereiro', opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true };
    const campos = datasParaFormulario(row);
    expect(campos).toEqual({ abre: '2026-02-04', fecha: '2026-03-16', repete: 'sim', continua: false });
    expect(formularioParaColunas(campos, hoje)).toEqual({ ...row, inscricoes: 'Aberta' });
  });

  test('texto antigo com data completa já aparece preenchido', () => {
    expect(datasParaFormulario({ deadline: '14 de janeiro de 2027' })).toEqual({ abre: '', fecha: '2027-01-14', repete: '', continua: false });
  });

  test('contínuas limpam as datas', () => {
    expect(formularioParaColunas({ abre: '2026-02-04', fecha: '2026-03-16', repete: '', continua: true }, hoje)).toEqual({
      opens_at: null, closes_at: null, repeats_yearly: null, deadline: 'Inscrições contínuas', inscricoes: 'Aberta',
    });
  });

  test('recusa datas trocadas ou de edições diferentes', () => {
    expect(erroNasDatas({ abre: '2027-03-16', fecha: '2027-02-04' })).toContain('antes');
    expect(erroNasDatas({ abre: '2026-02-04', fecha: '2027-05-16' })).toContain('mais de um ano');
    expect(erroNasDatas({ abre: '2027-02-04', fecha: '2027-03-16' })).toBeNull();
    expect(erroNasDatas({ abre: '', fecha: '' })).toBeNull();
  });
});

test('ordena pelo próximo dia que importa', () => {
  const ordem = (row) => ordemPorData(lerDatas(row), hoje);
  const diamond = ordem({ closes_at: '2027-01-14' });
  const portugues = ordem({ opens_at: '2027-01-18' });
  const obmep = ordem({ opens_at: '2026-02-04', closes_at: '2026-03-16', repeats_yearly: true });
  expect(diamond).toBeLessThan(portugues);
  expect(portugues).toBeLessThan(obmep);
  expect(obmep).toBeLessThan(ordem({ deadline: 'Fevereiro' }));
});
