-- 2026-12-15 도감(책) 12종을 정식 수종(species)으로 등록 — 데이터 변경 기록
--
-- 사용자 승인: 2026-12-15 "정식 수종 등록 해주고" (운영 데이터 변경 별도 승인).
-- 실행: 2026-12-15 Supabase MCP execute_sql 로 운영 DB 에 1회 실행.
--       결과 12행 INSERT, species 77 → 89, audit_log INSERT 12건 확인.
--
-- 출처
--   name · latin · bloom_months : data/plant-guide/page-110-111.json (책 110~111쪽).
--                                 학명은 책의 표기이며 KNA 로 확인하지 않았다 [확인 필요].
--   category  : docs/plant-master 식물군 — 초화→초본, 관목→관목, 지피·그라스→지피식물.
--               (species.category 는 기존 값 집합 안에서 고름)
--   colors    : 이름에 색이 적힌 가우라 2종만 (분홍 / 백색). 나머지는 비움.
--   suppliers·notes : 공급처 없음. notes 에 도감 출처(페이지·도감 id) 기록.
--
-- 다시 실행해도 안전하다 (on conflict do nothing).

insert into public.species (id,name,latin,category,bloom_months,colors,suppliers,notes,version) values
('sp-078','가우라(분홍)','Gaura lindheimeri','초본','{4,5,6,7,8,9,10,11}'::int[],'{분홍}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-01)',1),
('sp-079','가우라(흰색)','Gaura lindheimeri','초본','{4,5,6,7,8,9,10,11}'::int[],'{백색}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-02)',1),
('sp-080','각시원추리','Hemerocallis dumortieri','초본','{6,7}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-03)',1),
('sp-081','갈대','Phragmites communis','지피식물','{9}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-04)',1),
('sp-082','감국','Chrysanthemum boreale makinoi','초본','{9,10}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-05)',1),
('sp-083','개미취','Aster tataricus','초본','{7,8,9,10}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.110 에서 등록 (pg-110-06)',1),
('sp-084','갯버들','Salix gracilistyla','관목','{3,4,5}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-01)',1),
('sp-085','거미줄바위솔','Sempervivum arachnoideum','초본','{5,6}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-02)',1),
('sp-086','거미줄바위솔(연화바위솔)','Orostachys japonicus','초본','{8,9}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-03)',1),
('sp-087','고비','Osmunda japonica','지피식물','{}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-04)',1),
('sp-088','골풀','Juncus effusus','지피식물','{5,6,7}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-05)',1),
('sp-089','곰취','Ligularia fischeri','초본','{7,8,9}'::int[],'{}'::text[],'[]'::jsonb,'도감(책) p.111 에서 등록 (pg-111-06)',1)
on conflict (id) do nothing
returning id, name;