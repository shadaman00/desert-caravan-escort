# Desert Caravan Escort — 16~32비트 픽셀 아트 스타일 바이블 (v2.0)

> **목적**: 본 문서는 `desert-caravan-escort` (5v5 사막 아레나 마차 액션 RPG)의 **16~32비트 픽셀 아트 · 4프레임 애니메이션 스트립 · 정수 Nearest-Neighbor 스케일링 파이프라인** 표준 규격서입니다.  
> 실제 코드베이스([masterData.ts](file:///d:/0MY/SOURCE/2D-Mobile/src/data/masterData.ts), [arenaMapData.ts](file:///d:/0MY/SOURCE/2D-Mobile/src/data/arenaMapData.ts))의 `AssetKey`, 스폰 좌표, 아레나 월드 치수 및 [manifest.json](file:///d:/0MY/SOURCE/2D-Mobile/public/assets/manifest.json) 계약과 1:1로 일치하도록 정의합니다.

---

## 1. 핵심 화풍 (16~32-Bit Pixel Art Direction)

- **장르·무드**: **사막 스팀펑크 판타지 (Desert Steampunk Fantasy)**
- **렌더링 스타일**: **선명한 1px 암색 외곽선(`#1c1412`) + 제한 팔레트 도트 셰이딩 (Limited-Palette Crisp Pixel Art)**
  - **알파 이진화 (Hard Edge Alpha)**: 모든 논리 픽셀은 `alpha >= 128 ? 255 : 0`으로 이진화하여 반투명 안티앨리어싱 프린지를 완전히 제거한다.
  - **1px 암색 외곽선 (`#1c1412`)**: 불투명 픽셀 외곽 4방향 인접 투명 픽셀에 `#1c1412` 1논리픽셀 아웃라인을 보강해 소형 모바일 화면에서도 실루엣을 선명히 분리한다.
  - **제한 팔레트 양자화 (Median-Cut, Non-Dithered)**:
    - 마차 본체 (`sandwalker`, `enemy_carriage`): **32색** 제한 팔레트
    - 영웅·적 보병 (`kasim`, `tarek`, `sera`, `zara`, `lili`, `harun`, `nadia`, `aziz`, `sand_raider`): **26색**(24~28색 규격) 제한 팔레트
    - 상부 포탑 모듈 (`turret_harpoon`, `turret_laser`, `turret_mortar`): **24색** 제한 팔레트
    - 사막 타일셋 (`desert_tileset.png`): 바이옴 행별 **24색** 제한 팔레트
  - **정수 Nearest-Neighbor 업스케일**: 논리 도트 그리드에서 `sharp.kernel.nearest` 정수 배율(`2×` 또는 `3×`)로 확대하여 도트 경계 번짐을 금지한다.
  - **런타임 캔버스 렌더링 원칙**:
    - 모든 스프라이트·타일셋 드로우 호출 시 `ctx.imageSmoothingEnabled = false`를 유지한다.
    - 월드 좌표 → 스크린 좌표 변환 시 정수 픽셀 스냅(`Math.round`)으로 서브픽셀 블러를 방지한다.
  - **팔레트 기준**:
    - 아군 마차·황동 기계: 황동(`#C27D38`), 암갈 철제(`#3E2723`), 작살포(`#FF7043`), 레이저(`#00E5FF`), 박격포(`#FFB300`)
    - 오행 원소 식별색: 태양(`#F97316`), 모래(`#EAB308`), 강철(`#94A3B8`), 오아시스(`#38BDF8`), 폭풍(`#2DD4BF`)

---

## 2. 시점 및 방향 전환 규칙 (Quarter-View 4-Direction)

- **시점**: **4방향 쿼터뷰 (Quarter-View)**
- **필수 방향 슬롯 및 접미사**:

| 방향 코드 | 의미 | 이동 벡터 조건 예시 | 정지(Frame 0) 파일 예시 | 4프레임 스트립 파일 예시 |
| :---: | :--- | :--- | :--- | :--- |
| **`se`** | **전면 우측** (South-East) | `vx >= 0 && vy >= 0` | `sandwalker_se.png`, `tarek_se.png` | `sandwalker_se_strip4.png`, `tarek_se_strip4.png` |
| **`sw`** | **전면 좌측** (South-West) | `vx < 0 && vy >= 0` | `sandwalker_sw.png`, `tarek_sw.png` | `sandwalker_sw_strip4.png`, `tarek_sw_strip4.png` |
| **`ne`** | **후면 우측** (North-East) | `vx >= 0 && vy < 0` | `sandwalker_ne.png`, `tarek_ne.png` | `sandwalker_ne_strip4.png`, `tarek_ne_strip4.png` |
| **`nw`** | **후면 좌측** (North-West) | `vx < 0 && vy < 0` | `sandwalker_nw.png`, `tarek_nw.png` | `sandwalker_nw_strip4.png`, `tarek_nw_strip4.png` |

- **신규 보강 영웅 3종 (`harun`, `nadia`, `aziz`) 방향 합성 규칙**:
  - `se`: `public/assets/characters/{id}.png` 기준 전면 우측 픽셀화
  - `sw`: `se` 수평 반전 (`flop`)
  - `ne`: 후면 톤 음영(상단 중앙·등판 영역 쿨톤 감광)을 적용한 후면 우측 변형
  - `nw`: `ne` 수평 반전 (`flop`)

---

## 3. 회전 금지 원칙 (No 360° Body Rotation)

> [!IMPORTANT]
> 쿼터뷰 도트 입체감·조명 일관성 유지를 위해 본체와 보병 유닛은 캔버스 회전을 금지합니다.

1. **4방향 스프라이트 전환 전용 (360° 회전 금지 대상)**:
   - **마차 본체**: `SANDWALKER_BODY`, `CAMEL_WAGON` (`sandwalker`, `enemy_carriage`)
   - **지원·적 보병 유닛**: `kasim`, `harun`, `tarek`, `sera`, `zara`, `lili`, `nadia`, `aziz`, `sand_raider`
   - 이동 벡터 `(vx, vy)`에 따라 `se` / `sw` / `ne` / `nw` 4방향 스프라이트(또는 `*_strip4.png` 프레임)를 전환한다.
2. **360° 독립 회전 허용 대상 (상부 포탑 모듈 전용)**:
   - `TURRET_HARPOON`, `TURRET_LASER`, `TURRET_MORTAR`
   - 마차 상부 마운트 피벗(`pivotX: 0.3, pivotY: 0.5`) 기준 타겟 조준 각도(`aimRad`)에 맞춰 회전한다.

---

## 4. 픽셀 아트 해상도 및 4프레임 애니메이션 스트립 규격 (`*_strip4.png`)

| 구분 | 대상 유닛 | 논리 픽셀 그리드 | 정수 배율 (`nearest`) | 정지 프레임 (`{id}_{dir}.png`) | 4프레임 가로 스트립 (`{id}_{dir}_strip4.png`) | Pivot 기준 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **마차 본체 (2종 × 4방향)** | `sandwalker`, `enemy_carriage` | `64 × 64 px` | **`2×`** | **`128 × 128 px`** | **`512 × 128 px`** (`128×128` × 4) | 하단 중앙 `(0.5, 1.0)` |
| **영웅·적 보병 (9종 × 4방향)** | `kasim`, `tarek`, `sera`, `zara`, `lili`, `harun`, `nadia`, `aziz`, `sand_raider` | `32 × 32 px` | **`3×`** | **`96 × 96 px`** | **`384 × 96 px`** (`96×96` × 4) | 하단 중앙 `(0.5, 1.0)` |
| **상부 포탑 (3종)** | `turret_harpoon`, `turret_laser`, `turret_mortar` | `32 × 32 px` | **`2×`** | **`64 × 64 px`** | *(단일 정지 프레임)* | 회전축 `(0.3, 0.5)` |

### 4프레임 스트립 모션 정의 (좌 → 우: Frame 0 ~ Frame 3)

1. **마차 스트립 (`512 × 128 px`, 논리 `64×64` 기준 `2×`)**:
   - **Frame 0**: 기준 정지 자세
   - **Frame 1**: 차체 상부(상단 72% 영역) `1`논리픽셀(`+2px`) 하강 + 하부 바퀴 픽셀 `+1`논리픽셀 위상 회전
   - **Frame 2**: 기준 자세 + 후면 코어·헤드램프 하이라이트 픽셀 밝기 `+12%` 펄스
   - **Frame 3**: 차체 상부 `1`논리픽셀(`-2px`) 상승(이음새 보간 포함) + 하부 바퀴 반대(`-1`논리픽셀) 위상 회전
2. **영웅·적 보병 스트립 (`384 × 96 px`, 논리 `32×32` 기준 `3×`)**:
   - **Frame 0**: 기준 대기 자세
   - **Frame 1**: 상체 `1`논리픽셀 상승 + 하단 발 영역(하단 25%) 좌측 `1`논리픽셀 전진 (왼발 스텝, 다리 이음새 연결)
   - **Frame 2**: 발 고정 + 상체 `1`논리픽셀 하강 (호흡/착지)
   - **Frame 3**: 상체 `1`논리픽셀 상승 + 하단 발 영역 우측 `1`논리픽셀 전진 (오른발 스텝, 다리 이음새 연결)

---

## 5. 픽셀 아트 타일셋 & 고정 아레나 규격

`arenaMapData.ts` 및 Tiled 맵 JSON(`arena_oasis.json`, `arena_canyon.json`, `arena_temple.json`)의 타일 인덱스·좌표계와 1:1 호환을 유지한다.

- **아레나 월드 해상도**: **`1280 × 720 px`** (`32 × 18` 직교 타일 그리드)
- **타일셋 규격 (`public/assets/maps/desert_tileset.png`)**:
  - 전체 아틀라스 크기: **`320 × 160 px`** (`8열 × 4행`, 총 32타일)
  - 논리 픽셀 타일: **`20 × 20 px`** (`160 × 80 px`) → 바이옴 행별 24색 양자화(Row 0~2 불투명, Row 3 프롭 투명 알파 이진화) → **`2×` Nearest-Neighbor 업스케일** → 최종 **`40 × 40 px` / 타일**
- **동서 대칭 스폰**:
  - 아군 스폰(`PLAYER_SPAWN`): `(180, 360)` / 적 스폰(`ENEMY_SPAWN`): `(1100, 360)` / 중앙 오브젝트: `(640, 360)`

---

## 6. 시인성 원칙 & 에셋 계약 보호

- **배경 채도 20% 억제 규칙**: 바닥 타일(모래/협곡/신전)은 전경 픽셀 유닛 대비 저채도로 유지하고, 굵은 암색 외곽선(`#1c1412`)은 전경 유닛 및 충돌 프롭에만 적용한다.
- **원본 백업 보존**: `raw_assets/units/`(11종 원본 시트·포탑)는 절대 덮어쓰거나 삭제하지 않는다.
- **`manifest.json` E2E 계약 보호**: 기존 기본 25개 경로(`assets/characters/*`, `assets/mech/*`, `assets/enemies/*`, `assets/biomes/*`, `assets/storyboard/*`)는 삭제하지 않고 유지한다 (`loadedAssetsCount === 25`).

---

## 7. 자동화 파이프라인 스크립트

```text
desert-caravan-escort/
├── docs/
│   └── art_style_bible.md        # v2.0 픽셀 아트 표준 규격서
├── raw_assets/
│   └── units/                    # 원본 11종 백업 (변경·삭제 금지)
├── scripts/
│   ├── pixelize_sprites.mjs      # 유닛 픽셀화 + 4프레임 *_strip4.png + manifest 등록
│   └── generate_tileset.mjs      # 20x20 논리 픽셀화 + 2x Nearest 40x40 타일셋 생성
└── public/assets/
    ├── manifest.json             # 기본 25개 + 47개 유닛 + 44개 _strip4 + 4개 맵 = 120개
    ├── units/                    # 픽셀 아트 Frame 0 (47종) & *_strip4.png (44종)
    └── maps/                     # desert_tileset.png (320x160) & arena_*.json
```

| 단계 | 실행 명령 | 산출물 |
| :--- | :--- | :--- |
| 1. 유닛·포탑 픽셀화 & 스트립 합성 | `node scripts/pixelize_sprites.mjs` | `public/assets/units/*.png` (47종) + `*_strip4.png` (44종) + `manifest.json` 갱신 |
| 2. 픽셀 아트 타일셋 생성 | `node scripts/generate_tileset.mjs` | `public/assets/maps/desert_tileset.png` (`320×160 px`) |
