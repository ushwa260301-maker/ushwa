-- ============================================================
-- 2026-12-14 · 국립수목원 기준정보 읽기 권한 (plant_images · plant_taxa)
-- ============================================================
--
-- 운영 DB 에 이미 적용됨 (Supabase migration
--   plant_images_select_policy · plant_reference_read_grants, 2026-12-14).
-- 이 파일은 저장소가 운영 상태와 같도록 기록한다. 다시 실행해도 안전하다(멱등).
--
-- 발견 경위
--   수종 상세 화면(plantDetailSource.js)은 로그인 사용자 권한으로 두 테이블을
--   읽는다. 운영 DB 를 조회해 보니 로그인 사용자(authenticated)가 두 테이블 모두
--   읽을 수 없었다 — 사진·기준정보가 화면에 한 번도 나오지 않은 원인이다.
--     ① plant_images 는 RLS 가 켜져 있는데 정책이 0개 (select 정책 누락)
--     ② plant_images · plant_taxa 모두 authenticated 에 테이블 SELECT 권한 없음
--   RLS 정책은 테이블 권한이 있어야 평가된다. 둘 다 필요하다.
--
-- 범위
--   읽기만 연다. 쓰기(INSERT · UPDATE)는 적재 도구가 service_role 로 한다.
--   2026-09-21_plant_images.sql 의 insert/update 정책은 운영에 적용하지 않았다.
--   anon(비로그인)에는 아무것도 주지 않는다.
--
-- 확인 (authenticated 로 전환해 조회, 2026-12-14)
--   plant_images 4,763행 · plant_taxa 15행 조회됨.
-- ============================================================

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'plant_images' and policyname = 'plant_images_select') then
    create policy plant_images_select on public.plant_images
      for select to authenticated using (true);
  end if;
end $$;

grant select on public.plant_images to authenticated;
grant select on public.plant_taxa   to authenticated;
