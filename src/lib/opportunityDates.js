// Duas datas em vez de um texto: quando a inscrição ABRE e quando FECHA.
//
// Antes, o catálogo tinha só o texto `deadline`. "Fevereiro" podia ser o mês
// em que abre (OBMEP), em que fecha ou o da prova, e ninguém sabia qual. Agora
// o time guarda três informações, e a frase que o estudante lê é calculada:
//
//   opens_at ........ quando abre
//   closes_at ....... quando fecha
//   repeats_yearly .. repete todo ano? (true, false ou null = não sabemos)
//
// Se só existir a data da última edição, guarda-se essa mesma: ela vira
// previsão ("Costuma abrir no começo de fevereiro"), sempre com a edição
// passada escrita junto.
//
// O texto `deadline` continua existindo porque o site e a newsletter leem ele.
// Quem escreve esse texto agora é `colunasDoSite`, a partir das datas.
import {
  formatCatalogDeadline, isRollingDeadline, parseCatalogDeadline, ROLLING_DEADLINE_TEXT,
} from './deadline.js';

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const DIA_MS = 24 * 60 * 60 * 1000;

// Uma edição não dura mais que isto. Se a distância entre as duas datas for
// maior, a abertura é de uma edição antiga e não vale para o fechamento novo.
const MAIOR_EDICAO_DIAS = 400;
// Abriu e ninguém achou o fechamento: depois disto, conta como edição passada.
const ABERTA_SEM_FIM_DIAS = 60;
// Acima disto, a frase precisa dizer o ano para não confundir.
const ANO_IMPLICITO_DIAS = 330;

export const DATA_A_CONFERIR = 'Data a conferir';

const inicioDoDia = (data) => new Date(data.getFullYear(), data.getMonth(), data.getDate());
const diasEntre = (de, ate) => Math.round((inicioDoDia(ate) - inicioDoDia(de)) / DIA_MS);

// "2027-01-18" (coluna date do Postgres e valor do DatePicker) -> Date local.
// Não usa new Date(texto): ele lê como UTC e volta um dia no Brasil.
export function isoParaData(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const data = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return data.getMonth() === Number(match[2]) - 1 ? data : null;
}

export function dataParaIso(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return null;
  const dois = (n) => String(n).padStart(2, '0');
  return `${String(data.getFullYear()).padStart(4, '0')}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;
}

// Linha do banco -> datas. O texto com data completa vence `closes_at`: o
// Sentinel, o MCP e quem edita direto no Supabase ainda escrevem no texto.
export function lerDatas(row = {}) {
  const texto = String(row.deadline || '').trim();
  if (isRollingDeadline(texto)) return { abre: null, fecha: null, repete: row.repeats_yearly ?? null, continua: true, texto };
  let abre = isoParaData(row.opens_at);
  let fecha = parseCatalogDeadline(texto) || isoParaData(row.closes_at);
  if (abre && fecha) {
    const duracao = diasEntre(abre, fecha);
    if (duracao < 0) fecha = null;                          // a abertura já é da edição nova
    else if (duracao > MAIOR_EDICAO_DIAS) abre = null;      // a abertura é de uma edição antiga
  }
  return { abre, fecha, repete: row.repeats_yearly ?? null, continua: false, texto };
}

const diaDoMes = (data) => (data.getDate() === 1 ? '1º' : String(data.getDate()));
const diaMes = (data) => `${diaDoMes(data)} de ${MESES[data.getMonth()]}`;
const diaMesAno = (data) => `${diaMes(data)} de ${data.getFullYear()}`;
const diaMesClaro = (data, hoje) => (diasEntre(hoje, data) > ANO_IMPLICITO_DIAS ? diaMesAno(data) : diaMes(data));

function parteDoMes(data) {
  const dia = data.getDate();
  const parte = dia <= 10 ? 'no começo' : dia <= 20 ? 'no meio' : 'no fim';
  return `${parte} de ${MESES[data.getMonth()]}`;
}

function edicaoPassada({ abre, fecha }) {
  if (abre && fecha) {
    const inicio = abre.getFullYear() === fecha.getFullYear() ? diaMes(abre) : diaMesAno(abre);
    return `Na última edição: ${inicio} a ${diaMesAno(fecha)}`;
  }
  if (abre) return `Na última edição, abriu em ${diaMesAno(abre)}`;
  return `Na última edição, fechou em ${diaMesAno(fecha)}`;
}

// Estados possíveis:
//   continua ...... sem data para fechar
//   aberta ........ dá para se inscrever hoje
//   vai_abrir ..... tem dia marcado para abrir
//   previsao ...... já fechou, mas repete todo ano
//   encerrada ..... já fechou e não repete
//   a_conferir .... ninguém confirmou uma data que valha hoje
export function situacaoDasDatas(datas, hoje = new Date()) {
  const { abre, fecha, repete, continua, texto } = datas;
  const dia = inicioDoDia(hoje);
  if (continua) return { estado: 'continua', frase: 'Aberta o ano todo', detalhe: '' };
  if (abre && abre > dia) {
    return { estado: 'vai_abrir', frase: `Abre em ${diaMesClaro(abre, dia)}`, detalhe: fecha ? `Fecha em ${diaMesAno(fecha)}` : '' };
  }
  if (fecha && fecha >= dia) {
    return { estado: 'aberta', frase: `Aberta até ${diaMesClaro(fecha, dia)}`, detalhe: '' };
  }
  if (abre && !fecha && diasEntre(abre, dia) <= ABERTA_SEM_FIM_DIAS) {
    return { estado: 'aberta', frase: `Aberta desde ${diaMes(abre)}`, detalhe: 'Falta conferir até quando vai' };
  }
  if (abre || fecha) {
    const detalhe = edicaoPassada({ abre, fecha });
    if (repete === true) {
      return { estado: 'previsao', frase: abre ? `Costuma abrir ${parteDoMes(abre)}` : `Costuma fechar ${parteDoMes(fecha)}`, detalhe };
    }
    if (repete === false) return { estado: 'encerrada', frase: 'Inscrições encerradas', detalhe };
    return { estado: 'a_conferir', frase: DATA_A_CONFERIR, detalhe };
  }
  // Frase sem as datas por trás (alguém escreveu direto no Supabase, ou o banco
  // ainda não tem as colunas): mostra a mesma que o site mostra.
  if (ehFraseCalculada(texto)) return { estado: 'a_conferir', frase: texto, detalhe: '' };
  return { estado: 'a_conferir', frase: DATA_A_CONFERIR, detalhe: texto ? `No catálogo está escrito “${texto}”` : '' };
}

// O que gravar nas duas colunas que o site lê hoje.
//
// `deadline`: com a inscrição aberta, é a data completa, porque a newsletter
// depende desse formato. Nos outros casos, é a frase, sempre SEM o ano: com o
// ano, o painel leria "Abre em 18 de janeiro de 2027" como data de fechamento.
//
// `inscricoes`: o site troca qualquer texto por "Inscrições encerradas" quando
// ela é "Encerrada". Por isso só recebe esse valor quem fechou e não volta.
// Uma olimpíada fora de época fica "Aberta" com a frase "Costuma abrir…".
// Quando o site passar a ler as datas, esta regra pode mudar aqui.
export function colunasDoSite(datas, hoje = new Date()) {
  const { estado, frase } = situacaoDasDatas(datas, hoje);
  const inscricoes = estado === 'encerrada' ? 'Encerrada' : 'Aberta';
  if (estado === 'continua') return { deadline: ROLLING_DEADLINE_TEXT, inscricoes };
  if (estado === 'vai_abrir') return { deadline: `Abre em ${diaMes(datas.abre)}`, inscricoes };
  if ((estado === 'aberta' || estado === 'encerrada') && datas.fecha) return { deadline: formatCatalogDeadline(datas.fecha), inscricoes };
  if (estado === 'encerrada') return { deadline: formatCatalogDeadline(datas.abre), inscricoes };
  return { deadline: frase, inscricoes };
}

// true para as frases que `colunasDoSite` escreve. Serve para o Sentinel não
// tratar "Costuma abrir no começo de fevereiro" como prazo vago a ser apagado.
const FRASE_CALCULADA = /^(?:costuma (?:abrir|fechar) no (?:começo|meio|fim) de|abre em \d|aberta desde \d|data a conferir$)/i;
export const ehFraseCalculada = (texto) => FRASE_CALCULADA.test(String(texto || '').trim());

// Próxima vez que o mesmo dia e mês acontecem, a partir de hoje.
export function proximaOcorrencia(data, hoje = new Date()) {
  const dia = inicioDoDia(hoje);
  const proxima = new Date(data);
  while (proxima < dia) proxima.setFullYear(proxima.getFullYear() + 1);
  return proxima;
}

// Para ordenar por "Prazo mais próximo": o próximo dia que importa.
export function ordemPorData(datas, hoje = new Date()) {
  const { estado } = situacaoDasDatas(datas, hoje);
  if (estado === 'aberta' && datas.fecha) return datas.fecha.getTime();
  if (estado === 'vai_abrir') return datas.abre.getTime();
  if (estado === 'previsao') return proximaOcorrencia(datas.abre || datas.fecha, hoje).getTime();
  return Number.POSITIVE_INFINITY;
}

// ---------------------------------------------------------------------------
// Formulário do editor
// ---------------------------------------------------------------------------
const REPETE_PARA_BANCO = { sim: true, nao: false };

// Linha do banco -> campos do formulário.
export function datasParaFormulario(row = {}) {
  const datas = lerDatas(row);
  return {
    abre: dataParaIso(datas.abre) || '',
    fecha: dataParaIso(datas.fecha) || '',
    repete: datas.repete === true ? 'sim' : datas.repete === false ? 'nao' : '',
    continua: datas.continua,
  };
}

export function formularioParaDatas({ abre, fecha, repete, continua } = {}) {
  return {
    abre: continua ? null : isoParaData(abre),
    fecha: continua ? null : isoParaData(fecha),
    repete: REPETE_PARA_BANCO[repete] ?? null,
    continua: Boolean(continua),
    texto: '',
  };
}

export const temDatas = ({ abre, fecha, continua } = {}) => Boolean(abre || fecha || continua);

export function erroNasDatas({ abre, fecha, continua } = {}) {
  if (continua) return null;
  const inicio = isoParaData(abre);
  const fim = isoParaData(fecha);
  if (inicio && fim && inicio > fim) return 'A abertura precisa vir antes do fechamento.';
  if (inicio && fim && diasEntre(inicio, fim) > MAIOR_EDICAO_DIAS) return 'Há mais de um ano entre as duas datas. Confira se são da mesma edição.';
  return null;
}

// Campos do formulário -> colunas do banco.
export function formularioParaColunas(campos, hoje = new Date()) {
  const datas = formularioParaDatas(campos);
  return {
    opens_at: dataParaIso(datas.abre),
    closes_at: dataParaIso(datas.fecha),
    repeats_yearly: datas.repete,
    ...colunasDoSite(datas, hoje),
  };
}
