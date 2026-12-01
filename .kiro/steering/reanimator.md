---
inclusion: always
---

# REANIMATOR 현재 작업

시작 시 `docs/AGENT_BRIEF.md`(NEXT SESSION) → `docs/STATUS.md` → `docs/NEXT_PLAN.md` 순으로 읽는다.
이 파일은 Codex 인계 지침을 현재 상태에 맞게 갱신한 것이며 Kiro 실사용 증거가 아니다. Kiro가 실제 수행한 내용만 `docs/KIRO_USAGE.md`에 기록한다.

## 현재 상태 (2026-11-29)

- Kiroween 2026 Devpost 제출 완료(`SUBMITTED`, 마감 `2026-12-04 14:00 PT` 이후 저장소·영상·배포 동결). 최신 수치와 열린 항목은 `docs/STATUS.md`, `docs/NEXT_PLAN.md`가 권위다. 이 파일에는 변하는 수치를 적지 않는다.
- 활성 spec: `.kiro/specs/metroidvania-3d/`(`requirements.md`, `design.md`, `tasks.md`). 타입 계약은 `src/game3d/types3d.ts`. `full-3d-quarter-view`는 이전 설계(보존용).
- 게임: Full 3D 사이드뷰 메트로배니아(Metroid Dread × Abuse). 6섹터(Cryo Airlock, Central Transit Shaft, Sunken Mines, Bio-Labs, Upper Security Deck, Core Vault), 잠금 문 6종, Thruster Boots 게이트, Energy Tank, Save 스테이션, 보스 Core Warden, Meltdown 탈출, 스테이지 3종.

## 아키텍처

- **Restoration (G0–G2)**: 대상은 Abuse DOS 셰어웨어 1.05. `src/engine/motion.ts`(15 Hz 설계값)가 S1·S2·S3 + sealed holdout M05에서 11개 필드 exact 일치. 브라우저 `#lab`이 원본 로그와 엔진 재생을 나란히 보여 준다. 복원 범위는 이동 물리뿐.
- **2D/2.5D 슬라이스**: `src/game/`, `src/render/`. 복원 테스트가 참조하므로 보존.
- **3D**: 60 Hz 결정적 시뮬 `src/game3d/`(`world3d.ts`, `map3d.ts`, `bot3d.ts`, `nav3d.ts`), 이동 `src/engine/motion3d.ts`, Three.js WebGL2 렌더러 `src/render3d/`, UI `src/ui/`.
- **자산**: Meshy 모델, `reference/manifests/meshy-assets.json`, `public/assets/models/*.glb`. 상세 `docs/reference/ASSET_REGISTER.md`.
- **R3.3**: 헤드램프 `w.light`는 HUD·렌더러 전용이다. 이동·전투·픽업·문·저장·위험 지형·적 로직에서 읽지 않는다(`tests/game3d.test.ts`가 확인).

## 검증 명령

- `make check`(typecheck, 테스트, reference-verify, reach, build, dist-guard), `make reference-holdout`(엔진 리비전당 1회), `make smoke-local`. 마지막 관찰 결과는 `docs/STATUS.md`. 미실시: G5 사람 플레이.
- 훅: `.kiro/hooks/engine-gate-on-save.json`(엔진·검증기 저장 시 `make check`), `sealed-files-guard.json`(봉인 파일 쓰기 차단).

## 봉인 파일 (수정 금지)

- `src/engine/motion.ts`, `src/engine/collider.ts`, `src/game/{light,map,world}.ts`, `tools/game/reach.ts`, `tests/{game,reference}.test.ts`, `reference/{fixtures,holdout}/**`.
- 신규 3D 이동은 `src/engine/motion3d.ts`에만 둔다(new-design).
- expected를 새 엔진에서 만들지 않는다. 판정은 `docs/reference/VERIFICATION_CONTRACT.md`를 따른다.
- `make reference-holdout`은 엔진 리비전당 1회, 결과로 엔진을 튜닝하지 않는다.
- 15 Hz는 설계값이며 원본 틱은 미측정이다. 복원 범위는 이동 물리뿐이고 3D 슈터는 원본 복원이 아니다.
- 소스 포팅·현대 포트·stub 분석으로 원본 역공학을 대체하지 않는다. 바이너리 분석·Lisp/소스 대조·관찰·추론·신규 설계를 별도로 기록한다.

## 작업 규칙

- 변경 후 `make check`를 통과시킨다. 실행하지 않은 검증은 "unverified"로 적는다.
- `dist/`에 원본 EXE·데이터·캡처가 들어가면 안 된다(`tools/release/check-dist.ts`).
- REA 실행점은 `scripts/rea.sh`, 도구 상태는 `docs/evidence/TOOLCHAIN.md`.
- 기존 BLACKOUT/REA 작업 트리와 전역 설정을 보존한다. 푸시·배포·제출은 사용자 지시 범위에서만 수행한다.
- Wumpus 계획과 Carbon 리뷰는 과거 이력이다. 상세 계획 `docs/plans/REANIMATOR_PLAN.md`, 실행 순서 `REANIMATOR_KIRO_EXECUTION_SPEC.md`.
