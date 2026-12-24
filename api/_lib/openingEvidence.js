// api/_lib/openingEvidence.js
//
// Acha na página oficial o dia em que as inscrições ABREM. Até dezembro/2026 a
// verificação de prazos só procurava quando fecham, então uma olimpíada que
// abre em fevereiro ficava "sem prazo" até o dia de fechar aparecer.
//
// Só aceita o que dá para afirmar sem IA: a frase precisa falar de inscrição,
// ter dia e mês, e o ano precisa estar escrito nela. Reconhece dois formatos:
//   período ..... "Inscrições: 4 de fevereiro a 16 de março de 2027"
//   abertura .... "Applications open on January 18, 2027"
// "Applications are open until January 31, 2027" é fechamento, e não entra.

const MONTHS = {
  janeiro: 1, january: 1, jan: 1, fevereiro: 2, february: 2, feb: 2, marco: 3, march: 3, mar: 3,
  abril: 4, april: 4, apr: 4, maio: 5, may: 5, junho: 6, june: 6, jun: 6, julho: 7, july: 7, jul: 7,
  agosto: 8, august: 8, aug: 8, setembro: 9, september: 9, sept: 9, sep: 9, outubro: 10, october: 10, oct: 10,
  novembro: 11, november: 11, nov: 11, dezembro: 12, december: 12, dec: 12,
};
const MONTH = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DAY = '\\d{1,2}(?:º|°|st|nd|rd|th)?';
const YEAR = '(?:\\s*(?:de|,)?\\s*20\\d{2})?';
const DATE = `(?:${DAY}\\s+(?:de\\s+)?(?:${MONTH})\\b${YEAR}|(?:${MONTH})\\.?\\s+${DAY}\\b${YEAR}|\\d{1,2}[/.]\\d{1,2}(?:[/.]20\\d{2})?)`;
const SUBJECT = '(?:inscri(?:cao|coes)|registration|applications?|submissions?)';

const PERIOD = new RegExp(`\\b${SUBJECT}\\b[^.!?;]{0,60}?(${DATE})\\s*(?:a|ate|ao|to|through|until|[-–—])\\s*(${DATE})`);
const OPENS = new RegExp([
  `(?:\\binscri(?:cao|coes)\\b[^.!?;]{0,40}?\\b(?:abrem?|abrirao|abrira|comecam?|iniciam?|a partir de)`,
  `|\\b(?:abertura|inicio)\\s+das\\s+inscricoes`,
  `|\\b(?:applications?|registration|submissions?)\\b[^.!?;]{0,40}?\\b(?:opens?|opening|begins?|starts?))\\b`,
  `([^.!?;\\d]{0,25}?)(${DATE})`,
].join(''));
// Palavras que transformam a data seguinte em fechamento.
const CLOSING_WORD = /\b(?:until|through|till|by|ate|clos\w*|end\w*|encerr\w*|termin\w*|prazo|deadline)\b/;
// Vaga de equipe não é inscrição de estudante.
const STAFF = /\b(?:counselors?|staff|job|employment|vaga de emprego)\b/;

const plain = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');

function readDate(text) {
  const year = Number(text.match(/20\d{2}/)?.[0]) || null;
  const numeric = text.match(/^(\d{1,2})[/.](\d{1,2})/);
  if (numeric) return { day: Number(numeric[1]), month: Number(numeric[2]), year };
  const month = MONTHS[text.match(new RegExp(`(${MONTH})`))?.[1]];
  const day = Number(text.replace(/20\d{2}/, '').match(/\d{1,2}/)?.[0]);
  return { day, month, year };
}

function toDate({ day, month, year }) {
  const date = new Date(year, month - 1, day);
  return year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function readSentence(sentence) {
  const text = plain(sentence);
  if (STAFF.test(text)) return null;
  const period = text.match(PERIOD);
  if (period) {
    const start = readDate(period[1]);
    const end = readDate(period[2]);
    end.year ??= start.year;
    if (!end.year) return null;
    start.year ??= start.month > end.month ? end.year - 1 : end.year;
    const opens = toDate(start);
    const closes = toDate(end);
    return opens && closes && opens <= closes ? { opens, closes } : null;
  }
  const opening = text.match(OPENS);
  if (!opening || CLOSING_WORD.test(opening[1])) return null;
  const opens = toDate(readDate(opening[2]));
  return opens ? { opens, closes: null } : null;
}

// Devolve { opens, closes, quote, source_url } ou null. `closes` só vem quando a
// frase traz o período inteiro. Edição que já acabou não interessa.
export function findOpeningEvidence(sources = [], today = new Date()) {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const found = [];
  for (const source of sources) {
    for (const sentence of String(source.text || '').split(/(?<=[.!?])\s+|\n+/)) {
      const dates = readSentence(sentence);
      if (!dates) continue;
      if (dates.closes ? dates.closes < day : dates.opens < day) continue;
      found.push({ ...dates, quote: sentence.trim().slice(0, 300), source_url: source.url });
    }
  }
  return found.sort((a, b) => a.opens - b.opens)[0] || null;
}
