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
    ('무늬창포', 9),
    ('애기부들', 10),
    ('가우라', 11),
    ('각시원추리', 12),
    ('감국', 13),
    ('개미취', 14),
    ('거미줄바위솔', 15),
    ('곰취', 16),
    ('숙근코스모스', 17),
    ('은배초', 18),
    ('흰부처꽃', 19),
    ('아스틸베', 20),
    ('클리핑 로즈마리', 21),
    ('러시안세이지', 22),
    ('자그레브', 23),
    ('휴케라', 24),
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
