-- Plant Master 불명 — 근거 확인 (읽기 전용, unknown.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('프랭크보이', 1),
    ('난', 2),
    ('미칸', 3),
    ('구아바', 4),
    ('셀렉스', 5),
    ('아비스', 6),
    ('여우꼬리', 7)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
