# Plant Master — 식물군별 기준 목록

Species Catalog 는 국가표준식물목록 39,603종 전체를 만드는 일이 아니다. 조경 현장에서
실제로 쓰는 식물을 **식물군별로** 검증해 쌓는다. 39,603종은 Phase 2 의 데이터 풀이다.

```
초화 → 관목 → 지피·그라스 → 덩굴·실내식물 → 교목 (Phase 2)
```

> 2026-09 에 ROADMAP.md 에 적었던 원칙의 요약이다. 그 수정분은 커밋 전에 사라졌다
> (2026-12-14 컨테이너 교체). 여기 적은 것은 이 대화에서 확인되는 내용뿐이다 —
> 원문은 ROADMAP 을 다시 정리할 때 확정한다 [확인 필요].

## 흐름

```
① 거래 품명 · MVP · 책  →  ② 그룹 리스트 (<group>.json)
→ ③ KNA 일괄 조회 (정확 일치)  →  ④ 사람 검토  →  ⑤ 승인  →  ⑥ plant_taxa 적재 (사람이 실행)
```

| 단계 | 파일 · 명령 | 하는 일 |
|---|---|---|
| ② 분류 | `groups.json` | **분류의 유일한 기준** — 거래 품명 80개와 거래 밖 이름(책·MVP·계획)이 어느 식물군인가 |
| ② | `<key>.json` → `node species-catalog/tests/build-plant-master-list.mjs` | 그룹마다 검증 후 `<key>-list.md` · `<key>-kna-batch.txt` · `<key>-kna-candidates.txt` · `<key>-evidence.sql` 생성. `--check` 는 최신인지 확인만 |
| ② 근거 | `<key>-evidence.sql` (SELECT 만) | `plant_images` 국명 일치 · `plant_taxa` 등록 여부. 국명 일치는 신호일 뿐 학명 확정이 아니다 |
| ③ | `KNA_SERVICE_KEY=… node species-catalog/tests/kna-batch-normalize.mjs --names-file=… --out=…` | 이름마다 `plantPilbkSearch` → `plantPilbkInfo`, 국명 정확 일치 1건만 FOUND. 인증·승인·사용량 오류면 첫 건에서 멈춘다. DB 에 쓰지 않는다 |
| ④⑤ | `node species-catalog/tests/kna-batch-review.mjs --result=… [--group=<key>] [--approve=…]` | 검토표 · plant_taxa 행 후보 · 승인분만 upsert SQL. FOUND 가 아닌 승인은 거절. SQL 은 실행하지 않는다 |
| 1건 확인 | `node species-catalog/tests/probe-kna-plant-resource.mjs [--name=…]` | 호출 하나를 자세히 — HTTP · resultCode · 후보 · 필드 · normalized record |

키는 환경변수로만 받는다. 출력과 결과 파일에서 `serviceKey` 값과 키의 세 형태(원문·디코딩·인코딩)를
가린다. Mac 에서 안전하게 넣는 한 줄:

```bash
printf 'KNA_SERVICE_KEY 입력 (화면에 표시되지 않음): '; IFS= read -rs KNA_SERVICE_KEY; echo; KNA_SERVICE_KEY="$KNA_SERVICE_KEY" node --no-warnings species-catalog/tests/kna-batch-normalize.mjs --names-file=species-catalog/docs/plant-master/all-kna-batch.txt --out=../plant-master-kna-result.json; unset KNA_SERVICE_KEY
```

- `all-kna-batch.txt` 는 모든 그룹의 조회 파일을 합친 것이다(그룹 하나만이면 `<key>-kna-batch.txt`).
- 결과 검토: `node species-catalog/tests/kna-batch-review.mjs --result=../plant-master-kna-result.json` —
  `--group` 이 없으면 모든 그룹을 맥락으로 읽어 책 학명과 대조한다.
- 사람 검토 이름의 KNA 후보를 모으려면 `all-kna-candidates.txt` 로 같은 명령을 돌린다. 정확 일치가
  아니면 채택되지 않고 후보 목록만 남는다.

## 지키는 규칙

- 국명 **정확 일치**(NFC + 앞뒤 공백)만 채택한다. 부분 일치 · 유사도 · 첫 결과 채택은 쓰지 않는다.
- 같은 국명이 2건 이상이면 고르지 않는다(AMBIGUOUS). 검색 결과가 잘렸으면 유일함을 증명할 수 없다(INCOMPLETE).
- 유통명 · 품종명 · 색상명은 기본종에 자동으로 잇지 않는다(예: 스크령하멜른 → 수크령 금지).
- `species.category` 는 식물군 판단에 쓰지 않는다.
- 원본 없는 값을 만들지 않는다. 뽑은 값은 원문과 함께 저장한다.
- `scnmSearch` · `reqPlantGnrlNm` 은 쓰지 않는다 — 검색어를 거르지 않는다(2026-09-21 실측: totalCount 39603).

## 지금 상태 (2026-12-14)

| 그룹 | 파일 | 종 수 | REGISTERED | RETRY | QUERY | HUMAN | HOLD | PHASE2 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 초화 | `chohwa.json` | 28 | 2 | 4 | 10 | 10 | 2 | 0 |
| 관목 | `gwanmok.json` | 25 | 8 | 2 | 2 | 13 | 0 | 0 |
| 지피·그라스 | `jipi-grass.json` | 21 | 4 | 2 | 4 | 11 | 0 | 0 |
| 덩굴 | `deonggul.json` | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| 실내 | `silnae.json` | 2 | 0 | 0 | 0 | 2 | 0 | 0 |
| 교목 (Phase 2) | `gyomok.json` | 13 | 0 | 0 | 0 | 0 | 0 | 13 |
| 불명 | `unknown.json` | 7 | 0 | 0 | 0 | 0 | 7 | 0 |

거래 품명 80개는 모두 어느 한 리스트에 정확히 한 번 들어 있다. 지금 KNA 로 조회할 것은
`all-kna-batch.txt` 의 24종(RETRY 8 · QUERY 16)이다.

- KNA PlantResource 는 code 30(등록되지 않은 서비스키)으로 막혀 있다 — 포털 활용신청 상태 확인 필요.
- Supabase DB 는 2026-12-14 복구됐다(ACTIVE_HEALTHY). 같은 날 근거 SQL 7개(97개 이름)를 읽기 전용으로 실행했다:
  - plant_taxa 15행 · 국명 그대로 — REGISTERED 15개와 일치.
  - plant_images 국명 정확 일치 6개: 라벤더 · 로즈마리 · 솔잎금계국(RETRY) · 가우라(QUERY) · 무늬창포 · 백당수국. 나머지 91개는 0건.
  - 무늬창포(HUMAN)와 백당수국(HOLD)은 이 일치를 근거로 QUERY 로 옮겼다. 국명 일치는 신호일 뿐이라 학명은 KNA 조회·검토로 정한다 — 두 항목의 `[확인 필요]` 참고.
- 기존 plant_taxa 15행은 네 그룹 리스트에 모두 들어 있다. 그중 Batch 1 일부(개나리·능소화·무궁화·수호초·진달래·회양목)는 원문 없이 파생값만 있고, 철쭉 원문은 요약문으로 보인다 — 키 복구 후 새 client 로 다시 조회해 원문과 함께 덮어쓸지 정한다.
- 파서 결함: '4월 말~6월 초' 처럼 월 뒤에 말·초가 붙은 구간을 구간으로 읽지 못한다(철쭉 개화 4,6). Mac 에만 있는 파서 수정분과 먼저 합친 뒤 고친다.
