# 사막 캐러밴 호위대 — 원정대 정비소(v3.9) 기능 강화 및 시각 피드백 통합 구현 가이드

> **사용 방법 (Antigravity IDE)**
> 이 파일을 프로젝트의 `docs/camp_workshop_v3_9_prompt.md`에 저장한 뒤, Antigravity IDE 채팅창에 다음과 같이 지시하여 순차 실행한다.
> - `"@docs/camp_workshop_v3_9_prompt.md 의 [사전 가드레일]을 준수하며 [Step 1]부터 구현해 줘."`
> - Step 1 빌드·테스트 통과 후 `"이어서 [Step 2]를 구현해 줘."` → `"마지막으로 [Step 3] 검증을 완료해 줘."`

---

## 0. 핵심 목표 및 사전 코드·테스트 호환 가드레일

### 핵심 개선 목표
1. **출전 편성**: 고정 프리셋 덱 4종 버튼을 제거해 자유 편성을 보장하고, 상생 완성·상극(+38%) 적용 시 오행도 광선 펄스, 전투력 카운트업(+Δ), 활성 시너지 요약 스트립으로 즉각적인 시각 피드백을 제공한다.
2. **대원 강화 · 보급**: 무료 즉시 승격을 **투자형 상자 승격(금화+태엽)** 및 **3개 합성** 구조로 개편하고, 상자 개봉 시 등급별 아이템 카드 리빌 및 재화 비행 연출을 추가한다. 대원의 **레벨업(기본 스탯)**과 **승급(성급·상생 Tier 돌파)**의 시각 위계를 명확히 분리한다.
3. **보유 재료 시각화**: 상단 4대 재화(금화·태엽·강철판·교본)에 전용 아이콘·시그니처 컬러·용도/획득처 툴팁을 부여하고, 모든 강화 버튼에 보유량 대비 필요량 충족/부족 색상을 실시간 표시한다.
4. **마차 정비**: 좌측에 **실시간 마차 프리뷰 스테이지**를 배치해 포탑 교체 시 외형 변경·장착 스파크·시험 조준 스윕을, 3파츠(포탑·장갑·엔진) 강화 시 전용 이펙트와 Before/After 게이지를 즉각 체감하게 한다.

### 절대 준수 테스트 호환 가드레일
- **프리셋 내부 함수 보존**: `CampUpgradeModal.ts`의 프리셋 버튼 행(`presetRow`)만 UI에서 완전 제거한다. `src/data/rosterSynergyData.ts`의 `DECK_PRESETS`와 `src/data/saveStore.ts`의 `applyDeckPreset`은 `tests/unit/v3/wuXingSynergy.test.ts` 호환을 위해 삭제하지 않는다.
- **상자 투자 승격 비용과 E2E 정합성**: `tests/e2e/v3/phase5-minigame-and-ads.spec.ts`는 장갑 1회 강화 직후(잔여 `241G`, `태엽 5`, `일반 상자 1`) `btn-ad-promote-chest` 클릭 시 희귀 상자 1개 생성 및 `rewardedAdWatchedCount === 2`를 검증한다. 따라서 일반→희귀 투자 비용은 **금화 120G + 태엽 2개**로 유지한다.
- **상자 개봉 리빌 오버레이 비차단**: `tests/e2e/v3/phase4-economy-camp.spec.ts`는 `btn-open-chest-common` 클릭 직후 즉시 `camp-tab-formation` 탭을 클릭한다. 개봉 리빌 오버레이(`camp-chest-reveal`)는 상단 헤더와 `camp-nav-bar`를 가리지 않도록 `camp-body` 내부 영역에만 스코프를 제한한다.
- **기존 `data-testid` 계약 보존**: `camp-gold`, `camp-gears`, `camp-plates`, `camp-tomes`, `hero-lv-*`, `hero-star-*`, `btn-level-*`, `btn-promote-*`, `btn-upgrade-armor`(할인 시 `59G` 표기 포함), `wagon-recommended-turret` 등의 `data-testid`와 숫자 표기 형식을 유지한다.

---

## Step 1 — 데이터 스키마 · 투자형 상자 승격 · 재료 메타데이터 구축

> **대상 파일**: `src/data/upgradeItemData.ts`, `src/systems/UpgradeEconomy.ts`, `src/data/saveStore.ts`, `src/core/GameEngine.ts`
> *(주의: 이 단계에서는 `src/ui/*` 파일을 수정하지 않는다.)*

### 1.1 `src/data/upgradeItemData.ts`
- 4대 보유 재료의 시각 정보·용도·획득처 메타데이터 `RESOURCE_DISPLAY_META`를 추가한다:
  - `gold` (금화): 색상 `#facc15`, 용도 `"마차 파츠 강화 · 대원 레벨업 · 상자 승격 투자"`, 획득처 `"전투 승리/패배 정산 · 미니게임 · 중복 장비 환급"`
  - `gears` (태엽): 색상 `#38bdf8`, 용도 `"대원 성급 승급 · 상자 승격 투자"`, 획득처 `"전투 정산 · 보스 클리어 · 미니게임"`
  - `steelPlates` (강철판): 색상 `#cbd5e1`, 용도 `"마차 5레벨 단위 돌파 강화"`, 획득처 `"전투 승리 보상 (Stage 4+ 2개)"`
  - `trainingTomes` (교본): 색상 `#c084fc`, 용도 `"대원 성급 승급 (상생 Tier 상승)"`, 획득처 `"전투 승리 보상 (Stage 3+ 2개)"`
- 상자 투자 승격 및 3합성 규격 상수를 정의한다:
  - `CHEST_PROMOTE_COSTS`:
    - `common`: `{ toTier: 'rare', gold: 120, gears: 2 }`
    - `rare`: `{ toTier: 'legend', gold: 300, gears: 5 }`
  - `CHEST_MERGE_COUNT = 3` (동일 등급 상자 3개 → 상위 등급 상자 1개 합성, 추가 재화 0)

### 1.2 `src/systems/UpgradeEconomy.ts`
- `computeChestPromoteCost(fromTier: 'common' | 'rare')` 순수 함수를 추가해 `{ gold, gears, toTier }`를 반환한다.
- `computeHeroUpgradePreview(id, currentLevel, currentStar, gear)` 순수 함수를 추가해 아래 미리보기 데이터를 반환한다:
  - 레벨업: `hpBefore`, `hpAfter`, `atkBefore`, `atkAfter`, `defBefore`, `defAfter`
  - 승급: `starBefore`, `starAfter`, `synergyScaleBefore`, `synergyScaleAfter` (공식: $100\% + 15\% \times (\text{Star} - 1)$)

### 1.3 `src/data/saveStore.ts`
- `promoteChestViaAd(fromTier)`를 **투자형 승격**으로 개편한다:
  - 보유 상자 `>= 1`, `currencies.gold >= cost.gold`, `currencies.gears >= cost.gears` 조건을 모두 만족할 때만 실행한다.
  - 상자 1개 + `cost.gold` + `cost.gears`를 차감하고 상위 등급 상자 1개를 지급하며 `monetization.totalRewardedWatched`를 +1 한다.
- `mergeChests(fromTier: 'common' | 'rare'): boolean` 액션을 신규 추가한다:
  - 동일 등급 상자 3개 이상 보유 시 3개를 차감하고 상위 등급 상자 1개를 생성한다.

### 1.4 `src/core/GameEngine.ts`
- `CampUpgradeCallbacks` 연결부에 `onMergeChests: (fromTier) => this.handleUpgradeAction(() => this.saveStore.getState().mergeChests(fromTier))`를 추가한다.

### Step 1 완료 기준
- 생략 주석 없이 완전한 TypeScript 코드로 작성한다.
- `npm run build` 및 `npm test` 통과를 확인한다.

---

## Step 2 — 정비소 3개 탭 UI 개편 · 시각 피드백 · 보유 재료 시각화 · 마차 프리뷰

> **대상 파일**: `src/ui/CampUpgradeModal.ts`, `src/ui/WuXingPentagonSvg.ts`, `src/index.css`

### 2.1 공통 — 보유 재료 시각화 및 전투력 카운트업
1. **상단 4대 재화 필(`camp-gold`, `camp-gears`, `camp-plates`, `camp-tomes`)**:
   - 각 재료 전용 인라인 SVG 아이콘 + 시그니처 색상 테두리 + 숫자 배지로 시각화한다.
   - 호버/클릭 시 `RESOURCE_DISPLAY_META`의 용도·획득처를 표시하는 간결한 툴팁 팝오버를 연결한다.
   - 재화 증감 시 해당 재화 필 위에 `-85G`, `+45G`, `-2태엽` 플로팅 델타 배지가 0.8초간 상승하며 페이드아웃되는 애니메이션을 재생한다.
2. **상단 전투력 배지(`camp-cp-badge`)**:
   - 편성·레벨업·승급·장비 획득·마차 강화로 전투력이 변하면 `requestAnimationFrame`으로 0.45초간 숫자가 카운트업되고 우측에 `▲ +42 CP` 상승 배지가 플래시되도록 구현한다.

### 2.2 탭 1: `1. 출전 편성` — 프리셋 제거 & 상생·상극 발동 시각 피드백
1. **고정 프리셋 덱 제거**:
   - `renderFormationTab()`에서 기존 `presetRow`(`균형 오행 덱`, `폭풍 속공 덱`, `황금 약탈 덱`, `오아시스 철벽 덱`) DOM 생성을 완전히 제거한다.
2. **상생·상극 발동 즉각 피드백**:
   - 슬롯 교체(`onSwapSquadMember`) 또는 추천 포탑 원클릭 장착 직후 직전 덱 상태와 비교해 신규 활성화된 오행 링크 및 상극 카운터 변화를 감지한다.
   - `WuXingPentagonSvg.ts`에 `triggerPulse(elements, pairs)` 메서드를 추가해 신규 활성화된 오행 노드와 상생 연결선에 0.7초간 빛나는 광선 펄스(`is-pulse`)를 발동시킨다.
   - 현재 스테이지 적 코어 약점(`+38%`)에 해당하는 영웅이 출전 슬롯에 배치되면 해당 슬롯 카드에 황금/녹색 상극 발동 플래시 링(`is-counter-active`)과 `약점 공략 +38%` 배지를 점등한다.
   - 우측 하단 확보 공간에 **활성 시너지 요약 스트립(`data-testid="camp-active-synergy-strip"`)**을 배치해 현재 발동 중인 `오행 공명(N/5)` · `2인 합동 링크` · `적 코어 상극(+38%)`을 아이콘 카드 칩으로 표시한다.

### 2.3 탭 2: `2. 대원 강화 · 보급` — 레벨업 vs 승급 분리 시각화 & 상자 투자 승격·개봉 리빌
1. **상자 투자 승격 및 3합성 UI**:
   - `btn-ad-promote-chest` 버튼에 투자 비용을 명확히 표기한다:
     - 일반 상자 보유 시: `상자 승격: 일반→희귀 (120G · 태엽 2)`
     - 희귀 상자 보유 시: `상자 승격: 희귀→전설 (300G · 태엽 5)`
     - 재화 부족 시 버튼 비활성화 및 부족 재료 붉은색 표기.
   - 동일 등급 상자 3개 합성 버튼(`data-testid="btn-merge-chest"`)을 추가해 `3개 합성 (보유 N/3)` 진행도를 표시한다.
2. **상자 개봉 아이템 시각 리빌 연출**:
   - 상자 개봉(`onOpenChest`) 성공 시 `panelSquad` 내부 전용 오버레이(`data-testid="camp-chest-reveal"`, **상단 헤더와 `camp-nav-bar`를 가리지 않도록 `camp-body` 내부에 스코프 제한**)에 개봉 결과 카드를 0.35초 카드 플립 + 등급별 오라 광채(`COMMON` 회색 / `RARE` 하늘 / `EPIC` 보라 / `LEGEND` 금빛)와 함께 표시한다.
   - 표시 내용: 획득 영웅 초상화 + 이름 + 슬롯(`무기`/`장신구`) + 등급 변화(`일반 → 희귀 · 스탯 +10%`) 또는 중복 시 `중복 변환 · 금화 +45G`와 함께 상단 `camp-gold` 방향 코인 비행 파티클 연출.
   - `확인` 버튼(`data-testid="btn-close-chest-reveal"`) 또는 바깥 영역 클릭·다른 탭 이동 시 즉시 닫힌다.
3. **대원 카드 내 '레벨업' vs '승급' 명확 분리 및 보유량 비교**:
   - **좌측(레벨업 · 기본 스탯)**: `HP 460→516 · ATK 25→29` Before/After 수치를 표시하고, 버튼(`btn-level-{id}`)에 필요 금화와 충족/부족 색상을 표시한다.
   - **우측(승급 · 상생 돌파)**: 현재 성급 `★→★★`과 `상생 Tier 100%→115%` 효과를 골드 강조 스타일로 명시하고, 버튼(`btn-promote-{id}`)에 `태엽 보유/필요 · 교본 보유/필요` 충족 상태를 직관적으로 표시한다.
   - 레벨업 클릭 시 카드에 골드 스파크 + `+스탯` 플로팅, 승급 클릭 시 성급 배지 확대 + 별빛 플래시 애니메이션을 재생한다.

### 2.4 탭 3: `3. 마차 정비` — 실시간 마차 프리뷰 스테이지 & 장착·강화 체감 연출
1. `renderWagonTab()`을 **2컬럼 레이아웃**으로 개편한다:
   - **좌측 — 실시간 마차 프리뷰 스테이지(`data-testid="camp-wagon-preview"`)**:
     - 사막 아레나 미니 배경 위에 아군 마차 스프라이트(`./assets/units/sandwalker_se.png`, 실패 시 `./assets/mech/sandwalker_body.png`)와 현재 장착된 포탑(`./assets/units/turret_{harpoon|laser|mortar}.png`)을 픽셀 선명 렌더링(`image-rendering: pixelated`)으로 합성 표시한다.
     - 프리뷰 하단에 현재 마차 핵심 스탯 3종(최대 HP · 이동속도 · 장착 포탑 속성 및 화력) 요약 바를 표시한다.
   - **우측 — 5개 파츠 강화·장착 카드**:
     - 각 카드에 Before/After 프로그레스 바와 보유 재료 충족 표시(5레벨 단위 강철판 보유/필요 포함)를 추가한다.
     - 기존 `btn-upgrade-armor` 할인 금액 표기(`59G`)와 `wagon-recommended-turret` 배지를 유지한다.
2. **적용 시 시각 피드백 트리거**:
   - 포탑 장착 변경(`onEquipTurret`): 프리뷰 포탑 즉시 교체 + 장착 스파크 플래시 + 포신 0.45초 좌우 시험 조준 스윕(Sweep) 모션.
   - 장갑 강화(`onUpgradeArmor`): 프리뷰 마차 주변 푸른 방어막 돔 파동 0.6초 발동.
   - 엔진 강화(`onUpgradeEngine`): 프리뷰 마차 후방 주황색 추진 화염 버스트 0.6초 발동.
   - 포탑 강화(`onUpgradeTurret`): 프리뷰 포탑 포구에 속성 색상 에너지 충전 섬광 0.6초 발동.

### Step 2 완료 기준
- 16:9 ~ 21:9 풀스크린 레이아웃에서 세로 스크롤 없이 한 화면에 깔끔하게 수용되어야 한다.
- 생략 주석 없이 완전한 TypeScript/CSS 코드로 작성하고 `npm run build` 통과를 확인한다.

---

## Step 3 — 신규 단위·E2E 테스트 보강 및 전체 회귀 검증

### 3.1 단위 테스트 보강 (`tests/unit/v3/arenaPhase4.test.ts` 확장 또는 신규)
- `promoteChestViaAd('common')` 실행 시 `금화 120G + 태엽 2개`가 정확히 차감되고, 재화 부족 시 `false` 반환 및 상자 미소모를 검증한다.
- `mergeChests('common')` 실행 시 상자 2개일 때는 `false`, 3개일 때는 상자 3개 차감 후 희귀 상자 1개 생성(`true`)을 검증한다.
- `computeHeroUpgradePreview()`가 레벨업 스탯 증분과 승급 상생 배율(`100% -> 115%`)을 정확히 반환하는지 검증한다.

### 3.2 E2E 테스트 점검 및 신규 검증 (`phase4-economy-camp.spec.ts`, `phase5-minigame-and-ads.spec.ts`)
- 출전 편성 탭에 프리셋 버튼(`btn-preset-*`)이 렌더링되지 않음을 확인하고, 슬롯 교체 시 `camp-active-synergy-strip` 및 오행도 갱신을 확인한다.
- 대원 강화·보급 탭에서 상자 개봉 시 `camp-chest-reveal` 카드가 표시되며 상단 탭(`camp-tab-formation`) 클릭을 방해하지 않음을 검증한다.
- `phase5-minigame-and-ads.spec.ts`의 `btn-ad-promote-chest` 클릭 후 `btn-open-chest-rare`가 `(1)`로 바뀌고 `camp-gold`가 정상 차감(`241 → 121`)됨을 검증한다.
- 마차 정비 탭에서 `camp-wagon-preview`가 표시되고 포탑 장착 변경 및 장갑 강화 시 시각 효과 클래스/프리뷰 상태가 정상 갱신됨을 검증한다.

### 3.3 최종 검증 명령어 (모두 오류 0건 통과)
```bash
npm run build
npm test
npm run typecheck:e2e
npm run test:e2e
```