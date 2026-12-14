-- Plant Master 초화 — 근거 확인 (읽기 전용, chohwa.json 에서 생성)
-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.
with names(name, ord) as (
  select * from (values
    ('구절초', 1),
    ('금계국', 2),
    ('라벤더', 3),
    ('로즈마리', 4),
    ('솔잎금계국', 5),
    ('붓꽃', 6),
    ('여우꼬리맨드라미', 7),
    ('금꿩의다리', 8),
    ('애기부들', 9),
    ('가우라', 10),
    ('각시원추리', 11),
    ('감국', 12),
    ('개미취', 13),
    ('거미줄바위솔', 14),
    ('곰취', 15),
    ('숙근코스모스', 16),
    ('은배초', 17),
    ('흰부처꽃', 18),
    ('아스틸베', 19),
    ('클리핑 로즈마리', 20),
    ('러시안세이지', 21),
    ('자그레브', 22),
    ('휴케라', 23),
    ('무늬창포', 24),
    ('에린지움', 25),
    ('거미줄바위솔(연화바위솔)', 26),
    ('백록담', 27),
    ('블루엔젤', 28)
  ) v(name, ord)
)
select n.name,
       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,
       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p
         where p.korean_name = n.name) as images_scientific_names,
       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa
  from names n
 order by n.ord;
