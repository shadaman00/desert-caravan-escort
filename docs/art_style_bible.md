# Desert Caravan Escort — 2D Cel-Shading Art Style Bible (v1.0)

> **목적**: 본 문서는 `desert-caravan-escort` (5v5 사막 아레나 마차 액션 RPG)의 **2D 셀 셰이딩 아트 파이프라인** 표준 규격서입니다.  
> 실제 코드베이스([masterData.ts](file:///d:/0MY/SOURCE/2D-Mobile/src/data/masterData.ts), [arenaMapData.ts](file:///d:/0MY/SOURCE/2D-Mobile/src/data/arenaMapData.ts))의 `AssetKey`, 스폰 좌표, 아레나 월드 치수와 1:1로 일치하도록 정의합니다.

---

## 1. 핵심 화풍 (Art Direction)

- **장르·무드**: **사막 스팀펑크 판타지 (Desert Steampunk Fantasy)**
- **렌더링 스타일**: **굵은 암색 외곽선(Thick Dark Outline) + 평면 셀 셰이딩(Flat Cel-Shading)**
  - 외곽선: 짙은 세피아/먹색(`#1E140E` ~ `#241914`) 고정 굵기 외곽선으로 소형 모바일 화면에서도 실루엣이 선명하게 분리되어야 함.
  - 명암: 부드러운 에어브러시 그라데이션을 지양하고, 기본색(Base) + 1~2단 셀 그림자(Shadow) + 날카로운 정반사 하이라이트(Rim/Specular)로 구성.
  - 팔레트 기준:
    - 아군 마차·황동 기계: 황동(`#C27D38`), 암갈 철제(`#3E2723`), 작살포(`#FF7043`), 레이저(`#00E5FF`), 박격포(`#FFB300`)
    - 오행 원소 식별색: 태양(`#F97316`), 모래(`#EAB308`), 강철(`#94A3B8`), 오아시스(`#38BDF8`), 폭풍(`#2DD4BF`)

---

## 2. 시점 및 방향 전환 규칙 (Quarter-View 4-Direction)

- **시점**: **4방향 쿼터뷰 (Quarter-View)**
- **필수 방향 슬롯 및 접미사**:

| 방향 코드 | 의미 | 이동 벡터 조건 예시 | 파일명 예시 |
| :---: | :--- | :--- | :--- |
| **`se`** | **전면 우측** (South-East) | `vx >= 0 && vy >= 0` | `sandwalker_body_se.png`, `tarek_se.png` |
| **`sw`** | **전면 좌측** (South-West) | `vx < 0 && vy >= 0` | `sandwalker_body_sw.png`, `tarek_sw.png` |
| **`ne`** | **후면 우측** (North-East) | `vx >= 0 && vy < 0` | `sandwalker_body_ne.png`, `tarek_ne.png` |
| **`nw`** | **후면 좌측** (North-West) | `vx < 0 && vy < 0` | `sandwalker_body_nw.png`, `tarek_nw.png` |

- **원본 2×2 시트 배치 기준 (`1024×1024px`)**:
  - 좌상단 `(0, 0, 512, 512)`: `se` (전면 우측)
  - 우상단 `(512, 0, 512, 512)`: `sw` (전면 좌측)
  - 좌하단 `(0, 512, 512, 512)`: `ne` (후면 우측)
  - 우하단 `(512, 512, 512, 512)`: `nw` (후면 좌측)

---

## 3. 회전 금지 원칙 (No 360° Body Rotation)

> [!IMPORTANT]
> 쿼터뷰 입체감·조명 일관성 유지를 위해 본체와 유닛은 캔버스 회전을 금지합니다.

1. **4방향 스프라이트 전환 전용 (360° 회전 금지 대상)**:
   - **마차 본체**: `SANDWALKER_BODY` (아군/적 대장 마차 본체, `CAMEL_WAGON` 포함)
   - **지원·적 보병 유닛**: `CHAR_KASIM`, `CHAR_HARUN`, `CHAR_TAREK`, `CHAR_SERA`, `CHAR_ZARA`, `CHAR_LILI`, `CHAR_NADIA`, `CHAR_AZIZ`, `CHAR_JAFAR`, `ENEMY_RAIDER`
   - 이동 시 `ctx.rotate(headingRad)`로 차체/캐릭터를 360도 돌리지 않고, 이동 속도 벡터 `(vx, vy)`에 따라 `se` / `sw` / `ne` / `nw` 4방향 스프라이트만 전환한다.
2. **360° 독립 회전 허용 대상 (상부 포탑 모듈 전용)**:
   - **`TURRET_HARPOON`** (고대 작살포)
   - **`TURRET_LASER`** (열선 레이저)
   - **`TURRET_MORTAR`** (화염 박격포)
   - 마차 상부 마운트 피벗(`pivotX: 0.3, pivotY: 0.5` 기준)에서 타겟 조준 각도(`aimRad`)에 맞춰 **독립적으로 360도 회전**한다.

---

## 4. 해상도 및 파일 규격 (Resolution Spec)

모든 원본 유닛 2×2 시트는 `raw_assets/units/`에 생성하고, `sharp-mcp` 파이프라인(`extract_region` → `remove_background` → `compress_image`)을 거쳐 `public/assets/units/`에 투명 배경 RGBA PNG로 저장한다.

| 구분 | 대상 `AssetKey` | 원본 2×2 시트 (`raw_assets/units/`) | 셀 1칸 크롭 | 최종 게임용 투명 PNG (`public/assets/units/`) | Pivot 기준 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **마차 본체** | `SANDWALKER_BODY` | `1024 × 1024 px` | `512 × 512 px` | **`128 × 128 px`** (방향별 4장) | 하단 중앙 `(0.5, 1.0)` |
| **캐릭터·보병** | `CHAR_*`, `ENEMY_RAIDER` | `1024 × 1024 px` | `512 × 512 px` | **`96 × 96 px`** (방향별 4장) | 하단 중앙 `(0.5, 1.0)` |
| **상부 포탑 모듈** | `TURRET_HARPOON`, `TURRET_LASER`, `TURRET_MORTAR` | `1024 × 1024 px` *(또는 단일 정방 원본)* | `512 × 512 px` | **`64 × 64 px`** (우측 0° 조준 기준) | 포탑 회전축 `(0.3, 0.5)` |

- 포맷: Alpha 채널 포함 **PNG (RGBA, 무손실 또는 lossless/high-quality WebP 미사용 PNG 고정)**
- 배경 잔여 픽셀(프린지/체커보드) 제거 필수.

---

## 5. 고정 아레나 & Tiled 맵 규격 (Fixed Arena Tilemap)

`arenaMapData.ts`의 월드 좌표와 완벽히 정수 정렬되도록 아래 규격을 고정한다.

- **아레나 전체 해상도**: **`1280 × 720 px`** (`ARENA_WORLD_WIDTH = 1280`, `ARENA_WORLD_HEIGHT = 720`)
- **Tiled 타일맵 그리드**:
  - 타일 크기: **`40 × 40 px`**
  - 맵 크기: **가로 32타일 × 세로 18타일** (`32 × 40 = 1280 px`, `18 × 40 = 720 px`)
  - 투영 방식: **Orthogonal (직교 타일 그리드)**
- **동서 대칭 배치 기준**:
  - 아군 대장 마차 스폰(`PLAYER_SPAWN`): `(180, 360)` (서쪽, `x ≈ 4.5타일, y = 9타일`)
  - 적 대장 마차 스폰(`ENEMY_SPAWN`): `(1100, 360)` (동쪽, `x ≈ 27.5타일, y = 9타일`)
  - 중앙 오브젝트(`centralObjective`): 아레나 중앙 `(640, 360)` 주변 배치
- **대상 아레나 3종 & 경로**:
  - Tiled 소스 파일(`.tmj` / `.tsj`): `maps/` (`arena_oasis.tmj`, `arena_canyon.tmj`, `arena_temple.tmj`)
  - 타일셋 이미지 원본: `raw_assets/tiles/` (`40×40px` 배수 아틀라스)
  - 최종 베이크 맵 이미지(`tmxrasterizer` / `tiled_render_map` 결과물): `public/assets/maps/`

---

## 6. 시인성 원칙 (Readability & Contrast Budget)

- **배경 채도 20% 억제 규칙**:
  - `maps/` 및 `raw_assets/tiles/`에 제작되는 모든 **배경 바닥 타일(모래, 협곡 바닥, 신전 석판, 물길, 유사 함정)**은 전경 유닛(`SANDWALKER_BODY`, `CHAR_*`, `ENEMY_RAIDER`, `TURRET_*`) 대비 **채도(Saturation)를 20% 낮추어** 제작한다.
  - 바닥 타일은 얇거나 저대비 내부 선만 허용하며, 굵은 암색 외곽선은 전경 유닛과 충돌 오브젝트(`PALM_CLUSTER`, `CANYON_ROCK`, `TEMPLE_PILLAR`)에만 사용한다.
  - 투사체·시너지 빔·오행 원소 배지·수동 타겟 락온 링이 배경 위에서 즉시 판독되어야 한다.

---

## 7. 파이프라인 폴더 구조 및 MCP 역할 분담

```text
desert-caravan-escort/
├── docs/
│   └── art_style_bible.md     # 본 아트 파이프라인 규격서
├── raw_assets/
│   ├── units/                 # AI 생성 1024x1024 (2x2) 원본 시트
│   └── tiles/                 # 바닥·장애물 40px 그리드 타일셋 원본 아틀라스
├── maps/                      # Tiled 작업 파일 (.tmj, .tsj) — tiled-mcp 관리 루트
└── public/assets/
    ├── units/                 # sharp-mcp 후처리 완료 투명 PNG (128/96/64px, _se/_sw/_ne/_nw)
    └── maps/                  # tmxrasterizer / tiled_render_map 최종 베이크 맵 PNG
```

| 단계 | 담당 도구 | 주요 작업 |
| :--- | :--- | :--- |
| 1. 원본 생성 | 이미지 생성 에이전트 | `1024×1024px` 2×2 4방향 시트 / `40×40px` 타일셋 생성 → `raw_assets/` 저장 |
| 2. 유닛 가공 | **`sharp-mcp`** | `create_session_by_path` → `extract_region`(4방향 분할) → `remove_background`(투명화) → `compress_image`(128/96/64px PNG 저장) |
| 3. 아레나 조립 | **`tiled-mcp`** | `tiled_create_map`(32×18, 40×40) → `tiled_create_tileset` / `tiled_add_tileset_to_map` → `tiled_preview_generate` / `tiled_preview_edits` → `tiled_apply_change_set` → `tiled_render_map` |
