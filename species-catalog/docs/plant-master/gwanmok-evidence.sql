-- Plant Master 관목 — 근거 확인 (읽기 전용, gwanmok.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('철쭉', 1),
    ('무궁화', 2),
    ('진달래', 3),
    ('남천', 4),
    ('회양목', 5),
    ('영춘화', 6),
    ('개나리', 7),
    ('산수국', 8),
    ('수국', 9),
    ('불두화', 10),
    ('백당수국', 11),
    ('갯버들', 12),
    ('바이텍스', 13),
    ('설유화', 14),
    ('사철', 15),
    ('눈향', 16),
    ('붓들레야', 17),
    ('라임라이트', 18),
    ('장미조팝', 19),
    ('만생조팝', 20),
    ('핑크아나벨', 21),
    ('만리향', 22),
    ('무늬쥐똥', 23),
    ('보리수', 24),
    ('자엽안개', 25)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
