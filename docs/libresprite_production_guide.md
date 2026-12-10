# 사막 캐러밴 호위대 v4.0 — LibreSprite 하이브리드 픽셀 아트 제작 가이드

## 1. 핵심 원칙 (3단계 하이브리드 파이프라인)

1. **원본 백업 무손상**: `raw_assets/units/` 및 기존 `public/assets/characters/*`는 절대 덮어쓰지 않습니다.
2. **마스터 32색 팔레트 단일화**: [desert_steampunk_32.gpl](file:///d:/0MY/SOURCE/2D-Mobile/assets/palettes/desert_steampunk_32.gpl)을 LibreSprite 팔레트로 불러와 외곽선 `#1c1412` 및 5원소 포인트 색상을 통일합니다.
3. **1차 초안 → LibreSprite 수작업 보정 → 정수 스케일링 빌드**:
   - 초안 생성: `node scripts/build_pixel_hybrid.mjs --mode=draft` → `assets/libresprite_src/`
   - 수작업 완료본 저장: `assets/libresprite_final/`
   - 최종 반영 빌드: `node scripts/build_pixel_hybrid.mjs --mode=build` → `public/assets/units/` · `public/assets/vfx/` + `manifest.json` (`25종 기본 에셋` 계약 유지)

---

## 2. 유닛별 제작 규격 및 체크리스트

### A. 마차(`.ase` 다중 레이어, 논리 해상도 `64×64` → 최종 `2× = 128×128`)
- **Layer 1 (`Base`)**: 아군 `sandwalker_{se,sw,ne,nw}` / 적 `enemy_carriage_{se,sw,ne,nw}` (4프레임 바퀴 위상·상부 1px 바운스)
- **Layer 2 (`Cargo`)**: 교역 화물 3종(`cargo_golden_spice`, `cargo_sealed_clockwork`, `cargo_unstable_powder`)
- **Layer 3 (`Trophy`)**: 보스 훈장 3종(`trophy_scorpion_bumper`, `trophy_solar_banner`, `trophy_apophis_crown`)
- **Layer 4 (`Cracks`)**: 잔여 체력 50% / 25% 균열 오버레이

### B. 영웅 8인 & 적 호위대 (`32×32` 4프레임 스트립 → 최종 `3× = 96×96`, `384×96_strip4.png`)
- 대상: `kasim`, `tarek`, `sera`, `zara`, `lili`, `harun`, `nadia`, `aziz`, `sand_raider`
- 프레임 구성:
  - Frame 0: 기준 대기
  - Frame 1: 상체 +1px 상승 / 왼발 전진
  - Frame 2: 호흡(-1px 하강)
  - Frame 3: 상체 +1px 상승 / 오른발 전진
- 눈/어깨/무기 실루엣 2px 이상 확보, `sw`/`nw`는 단순 반전이 아닌 등/망토 명암 분리.

### C. 포탑 3종 (`32×32` → 최종 `2× = 64×64`) & 전투 발동 VFX
- 포탑: `turret_harpoon`, `turret_laser`, `turret_mortar` (`Idle / Charge / Recoil` 상태 구분)
- 전투 시그널 VFX (`public/assets/vfx/`):
  - `vfx_focus_lock.png` (`64×64`): 일점사 / 코어 링크 록온 회전 십자 브래킷
  - `vfx_link_break.png` (`96×96`): 적 링크 차단 시 사슬 절단 번개
  - `vfx_oheng_burst.png` (`96×96`): 오행진 / 포탑 연쇄 사격 발동 시그널 버스트
