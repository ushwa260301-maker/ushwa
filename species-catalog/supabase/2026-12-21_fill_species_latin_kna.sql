-- 2026-12-21 학명 빈 수종 7종에 KNA 등록 학명 채우기 — 데이터 변경 기록
--
-- 상태: 승인 대기 [확인 필요]. 사람이 아래 7행을 확인한 뒤 Supabase SQL Editor 에서 실행한다.
--       (Claude 는 DB 에 쓰지 않는다 — 읽기 전용 SQL 만 실행한다.)
--
-- 대상: species.latin 이 빈 65종 중, 국명이 plant_taxa(KNA 표준식물목록, Plant Master
--       REGISTERED)의 korean_name 과 정확히 같은 7종. 나머지 58종은 이 파일에 없다.
--       근거 표: docs/plant-master/species-latin-2026-12-21.md
--
-- 값의 형태: 명명자를 뗀 canonical 학명 (services/scientificName.js canonicalScientificName).
--   기존 species.latin 표기와 같다 — 예) 무궁화 'Hibiscus syriacus' ↔ plant_taxa 'Hibiscus syriacus L.'.
--   명명자가 붙은 원문은 plant_taxa 에 그대로 남고, 상세 화면은 canonical 일치로 plant_taxa 를 찾는다.
--
-- 안전장치 — 한 행이라도 조건이 어긋나면 그 행은 바뀌지 않는다.
--   · id 와 국명이 둘 다 맞아야 한다.
--   · latin 이 지금 비어 있어야 한다 (사람이 이미 넣은 값을 덮어쓰지 않는다).
--   · plant_taxa 에 그 국명 · 그 학명 원문이 지금도 있어야 한다.
--   다시 실행해도 안전하다 (두 번째부터는 0행).
--
-- version · updated_at · audit_log 는 species 트리거가 처리한다 (supabase/triggers.sql).
-- 기대 결과: 7행 반환.

update public.species s
   set latin = v.latin
  from (values
    ('sp-013', '남천',     'Nandina domestica',          'Nandina domestica Thunb.'),
    ('sp-018', '수호초',   'Pachysandra terminalis',     'Pachysandra terminalis Siebold & Zucc.'),
    ('sp-036', '영춘화',   'Jasminum nudiflorum',        'Jasminum nudiflorum Lindl.'),
    ('sp-037', '회양목',   'Buxus sinica var. insularis', 'Buxus sinica (Rehder & E.H.Wilson) M.Cheng var. insularis (Nakai) M.Cheng'),
    ('sp-052', '개나리',   'Forsythia koreana',          'Forsythia koreana (Rehder) Nakai'),
    ('sp-061', '진달래',   'Rhododendron mucronulatum',  'Rhododendron mucronulatum Turcz.'),
    ('sp-066', '감둥사초', 'Carex atrata',               'Carex atrata L.')
  ) as v(id, name, latin, kna_scientific_name)
  join public.plant_taxa t
    on t.korean_name = v.name
   and t.scientific_name = v.kna_scientific_name
 where s.id = v.id
   and s.name = v.name
   and coalesce(btrim(s.latin), '') = ''
returning s.id, s.name, s.latin, s.version;

-- 실행 후 확인 (읽기 전용):
--   select id, name, latin, version from public.species
--    where id in ('sp-013','sp-018','sp-036','sp-037','sp-052','sp-061','sp-066') order by id;
