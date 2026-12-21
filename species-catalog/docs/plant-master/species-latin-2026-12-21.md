# 학명 빈 수종 — 학명 근거 표 (2026-12-21)

`species.latin` 이 빈 65종(sp-013~sp-077)에 대해, 지금 가진 근거로 학명을 채울 수 있는지 정리한 표다.
**학명을 자동으로 확정하지 않는다.** 근거가 KNA 등록(plant_taxa)인 7종만 UPDATE 를 준비했고,
사용자 승인(2026-12-21) 후 운영 DB 에 1회 실행했다 — latin 빈 수종 65 → 58.

- 조회: 2026-12-21 운영 DB 읽기 전용 SELECT (species · plant_taxa · plant_images 국명 정확 일치).
- 식물군 · 상태: `docs/plant-master/<group>.json` (2026-12-14 기준).
- 국명 **정확 일치**만 본다. 유사도 · 부분 일치 · 유통명→기본종 연결은 쓰지 않는다.

| 묶음 | 수 | 근거 | 처리 |
|---|---:|---|---|
| 1 | 7 | KNA 등록 학명 (plant_taxa 국명 정확 일치 · Plant Master REGISTERED) | `supabase/2026-12-21_fill_species_latin_kna.sql` — **2026-12-21 승인 · 실행 완료** |
| 2 | 4 | plant_images 국명 일치 신호만 | 채우지 않음 — KNA 정확 일치 조회(`all-kna-batch.txt`)로 정한다 |
| 3 | 5 | 근거 없음 · KNA 조회 대상 (RETRY/QUERY) | KNA 키(code 30) 복구 후 조회 |
| 4 | 32 | 근거 없음 · 사람 판단 (HUMAN — 유통명 · 품종명 · 줄임말) | 사람이 기본종/품종을 정한 뒤 조회 |
| 5 | 9 | 근거 없음 · 보류 (HOLD — 무엇인지 불명) | 공급처 · 사진으로 정체부터 확인 |
| 6 | 8 | 교목 Phase 2 | Phase 2 에서 처리 |

## 1. KNA 등록 학명 — 채움 (7, 2026-12-21 실행)

값은 명명자를 뗀 canonical 학명이다(`canonicalScientificName`). 기존 `species.latin` 표기와 같고,
명명자가 붙은 원문은 plant_taxa 에 남는다. 실행 전 읽기 전용 dry run 에서 7행 모두 조건 일치, 실행 결과 7행 ·
version 1 → 2 · audit_log UPDATE 7건.

| id | 국명 | 채울 latin | plant_taxa 원문 | Plant Master |
|---|---|---|---|---|
| sp-013 | 남천 | *Nandina domestica* | Nandina domestica Thunb. | 관목 · REGISTERED |
| sp-018 | 수호초 | *Pachysandra terminalis* | Pachysandra terminalis Siebold & Zucc. | 지피·그라스 · REGISTERED |
| sp-036 | 영춘화 | *Jasminum nudiflorum* | Jasminum nudiflorum Lindl. | 관목 · REGISTERED |
| sp-037 | 회양목 | *Buxus sinica var. insularis* | Buxus sinica (Rehder & E.H.Wilson) M.Cheng var. insularis (Nakai) M.Cheng | 관목 · REGISTERED |
| sp-052 | 개나리 | *Forsythia koreana* | Forsythia koreana (Rehder) Nakai | 관목 · REGISTERED |
| sp-061 | 진달래 | *Rhododendron mucronulatum* | Rhododendron mucronulatum Turcz. | 관목 · REGISTERED |
| sp-066 | 감둥사초 | *Carex atrata* | Carex atrata L. | 지피·그라스 · REGISTERED |

- 개나리 · 수호초 · 진달래 · 회양목 · 영춘화 · 감둥사초는 Batch 1 행이라 KNA 원문(rawText)이 없다 — 학명 · 과 · 속은 KNA 필드값이다.
- plant_images 에는 이 7종 기본종의 사진이 없다. 같은 속·종의 **품종 · 변종** 사진만 있다
  (개나리 '서울 골드' · '수원 골드', 남천 '움푸쿠아 치프', 황실남천 var. leucocarpa,
  수호초 '그린 카펫', 무늬수호초 'Variegata', 진달래 '코넬 핑크'). 품종명 · 변종 계급은 canonical 키에
  남으므로 기본종 카드에 붙지 않는다 — 학명을 채워도 카드 사진은 늘지 않는다.
- 상세 화면은 지금도 국명 완전 일치(plant_taxa)로 이 7종의 기준정보를 찾는다. 학명을 채우면 달라지는 것은
  카드의 학명 표기 · 학명 검색 · 수정 폼의 학명 칸이고, 상세가 국명 대체 경로 없이 학명으로 바로 이어진다.

## 2. 국명 일치 신호만 — 채우지 않음 (4)

카드에 '국명 일치 · 확인 전' 사진으로 이미 나오는 수종이다. 국명 일치는 학명 확정이 아니다.

| id | 국명 | plant_images 학명 (신호) | Plant Master | 확인할 것 |
|---|---|---|---|---|
| sp-015 | 백당수국 | Hydrangea macrophylla var. normalis (E.H.Wilson) H.Hara | 관목 · QUERY | 거래 '백당수국'이 이 KNA 국명과 같은 식물인지 (사진 · 공급처) |
| sp-029 | 로즈마리 | Rosmarinus officinalis L. | 초화 · RETRY | KNA 정확 일치 조회 |
| sp-053 | 솔잎금계국 | Coreopsis verticillata L. | 초화 · RETRY | KNA 정확 일치 조회 |
| sp-058 | 무늬창포 | Acorus calamus 'Argenteostriatus' | 초화 · QUERY | 재배품종 단위를 latin 에 넣을지 |

## 3. KNA 조회 대상 — 근거 없음 (5)

| id | 국명 | 식물군 · 상태 |
|---|---|---|
| sp-016 | 불두화 | 관목 · RETRY |
| sp-041 | 털수염풀 | 지피·그라스 · RETRY |
| sp-044 | 관중 | 지피·그라스 · QUERY |
| sp-057 | 애기부들 | 초화 · QUERY |
| sp-068 | 금꿩의다리 | 초화 · QUERY |

## 4. 사람 판단 — 근거 없음 (32)

| id | 국명 | 식물군 · 상태 |
|---|---|---|
| sp-014 | 사철 | 관목 · HUMAN |
| sp-019 | 그린라이트 | 지피·그라스 · HUMAN |
| sp-020 | 만리향 | 관목 · HUMAN |
| sp-023 | 피쉬고사리 | 지피·그라스 · HUMAN |
| sp-024 | 마초고사리 | 지피·그라스 · HUMAN |
| sp-025 | 버킨 | 실내 · HUMAN |
| sp-028 | 알리고무나무 | 실내 · HUMAN |
| sp-030 | 클리핑 로즈마리 | 초화 · HUMAN |
| sp-033 | 은배초 | 초화 · HUMAN |
| sp-034 | 블루마우스이어 | 지피·그라스 · HUMAN |
| sp-035 | 휴케라 | 초화 · HUMAN |
| sp-040 | 눈향 | 관목 · HUMAN |
| sp-042 | 핑크아나벨 | 관목 · HUMAN |
| sp-043 | 에린지움 | 초화 · HUMAN |
| sp-045 | 자엽안개 | 관목 · HUMAN |
| sp-047 | 보리수 | 관목 · HUMAN |
| sp-048 | 붓들레야 | 관목 · HUMAN |
| sp-051 | 바이텍스 | 관목 · HUMAN |
| sp-054 | 숙근코스모스 | 초화 · HUMAN |
| sp-055 | 자그레브 | 초화 · HUMAN |
| sp-056 | 러시안세이지 | 초화 · HUMAN |
| sp-059 | 흰부처꽃 | 초화 · HUMAN |
| sp-060 | 설유화 | 관목 · HUMAN |
| sp-062 | 스크령하멜른 | 지피·그라스 · HUMAN |
| sp-063 | 파니쿰 헤비메탈 | 지피·그라스 · HUMAN |
| sp-067 | 머로위사초 | 지피·그라스 · HUMAN |
| sp-069 | 만생조팝 | 관목 · HUMAN |
| sp-070 | 장미조팝 | 관목 · HUMAN |
| sp-073 | 무늬쥐똥 | 관목 · HUMAN |
| sp-074 | 모닝라이트 | 지피·그라스 · HUMAN |
| sp-075 | 은사초 | 지피·그라스 · HUMAN |
| sp-076 | 아스틸베 | 초화 · HUMAN |

## 5. 보류 — 근거 없음 (9)

| id | 국명 | 식물군 · 상태 |
|---|---|---|
| sp-017 | 백록담 | 초화 · HOLD |
| sp-021 | 구아바 | 불명 · HOLD |
| sp-022 | 아비스 | 불명 · HOLD |
| sp-026 | 난 | 불명 · HOLD |
| sp-027 | 미칸 | 불명 · HOLD |
| sp-031 | 여우꼬리 | 불명 · HOLD |
| sp-046 | 셀렉스 | 불명 · HOLD |
| sp-071 | 프랭크보이 | 불명 · HOLD |
| sp-072 | 블루엔젤 | 초화 · HOLD |

## 6. 교목 Phase 2 (8)

| id | 국명 | 식물군 · 상태 |
|---|---|---|
| sp-032 | 참대나무 | 교목 · PHASE2 |
| sp-038 | 주목 | 교목 · PHASE2 |
| sp-039 | 가이즈까 | 교목 · PHASE2 |
| sp-049 | 소나무 | 교목 · PHASE2 |
| sp-050 | 반송 | 교목 · PHASE2 |
| sp-064 | 마가목 | 교목 · PHASE2 |
| sp-065 | 청단풍 | 교목 · PHASE2 |
| sp-077 | 위성류 | 교목 · PHASE2 |

유통명을 기본종에 잇지 않는다 — 예) 스크령하멜른 → 수크령, 파니쿰 헤비메탈 → 특정 종 자동 연결 금지.
