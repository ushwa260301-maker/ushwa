-- Plant Master 지피·그라스 — 근거 확인 (읽기 전용, jipi-grass.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('맥문동', 1),
    ('감둥사초', 2),
    ('수호초', 3),
    ('띠', 4),
    ('털수염풀', 5),
    ('억새', 6),
    ('관중', 7),
    ('갈대', 8),
    ('고비', 9),
    ('골풀', 10),
    ('스크령하멜른', 11),
    ('파니쿰 헤비메탈', 12),
    ('그린라이트', 13),
    ('머로위사초', 14),
    ('팜파스', 15),
    ('모닝라이트', 16),
    ('블루마우스이어', 17),
    ('은사초', 18),
    ('마초고사리', 19),
    ('피쉬고사리', 20),
    ('핑크뮬리', 21)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
