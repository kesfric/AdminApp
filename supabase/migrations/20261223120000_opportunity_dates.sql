-- Duas datas em vez de um texto só (src/lib/opportunityDates.js).
--
-- `deadline` é texto livre: "Fevereiro" podia ser quando abre, quando fecha ou
-- o mês da prova. Em 23/12/2026, das 250 oportunidades abertas, 97 tinham só o
-- mês, 70 já tinham vencido e 53 estavam vazias.
--
--   opens_at ........ quando a inscrição abre
--   closes_at ....... quando a inscrição fecha
--   repeats_yearly .. repete todo ano? null = ninguém confirmou ainda
--
-- `deadline` continua existindo e não muda aqui: o site e a newsletter leem ele.
-- Pode rodar duas vezes sem problema.
alter table public.opportunities
  add column if not exists opens_at date,
  add column if not exists closes_at date,
  add column if not exists repeats_yearly boolean;

alter table public.opportunities
  drop constraint if exists opportunities_dates_order_check;
alter table public.opportunities
  add constraint opportunities_dates_order_check
  check (opens_at is null or closes_at is null or opens_at <= closes_at);

-- Aproveita o que já está escrito como data completa ("14 de janeiro de 2027").
-- Mês sozinho fica de fora: não dá para saber o que ele quer dizer.
with partes as (
  select id, regexp_match(
    lower(translate(deadline, 'çÇ', 'cc')),
    '(\d{1,2}) +de +(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) +de +(20\d{2})'
  ) as p
  from public.opportunities
  where closes_at is null and deadline is not null
), datas as (
  select id, p[1]::int as dia, p[3]::int as ano,
    array_position(array['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'], p[2]) as mes
  from partes
  where p is not null
)
update public.opportunities as o
set closes_at = make_date(d.ano, d.mes, d.dia)
from datas as d
where o.id = d.id
  -- "31 de junho" não existe: pula em vez de derrubar a migration inteira.
  and d.dia between 1 and extract(day from (make_date(d.ano, d.mes, 1) + interval '1 month' - interval '1 day'));

comment on column public.opportunities.opens_at is 'Dia em que a inscrição abre. Pode ser o da última edição, se for a única que existe.';
comment on column public.opportunities.closes_at is 'Dia em que a inscrição fecha. Pode ser o da última edição, se for a única que existe.';
comment on column public.opportunities.repeats_yearly is 'Repete todo ano? null = ninguém confirmou ainda.';
