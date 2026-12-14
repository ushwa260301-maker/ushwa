-- Plant Master 실내 — 근거 확인 (읽기 전용, silnae.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('버킨', 1),
    ('알리고무나무', 2)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
