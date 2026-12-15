-- Plant Master 교목 (Phase 2) — 근거 확인 (읽기 전용, gyomok.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('이팝나무', 1),
    ('목련', 2),
    ('배롱나무', 3),
    ('왕벚나무', 4),
    ('산수유', 5),
    ('청단풍', 6),
    ('주목', 7),
    ('가이즈까', 8),
    ('위성류', 9),
    ('참대나무', 10),
    ('소나무', 11),
    ('마가목', 12),
    ('반송', 13)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
