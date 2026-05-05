# DRONE LAB — Interceptor Engagement Simulator

**v0.5** | 안티드론 박사 연구용 교전 시뮬레이터

---

## 개요

샤헤드 계열 드론과 우크라이나 인터셉터 드론의 실제 제원을 기반으로 한
3D 교전 시뮬레이터. 각 인터셉터의 실제 교전 방식이 물리 엔진에 반영됨.

---

## 지원 기체

### 타깃 (이란제 샤헤드 계열)

| 항목 | Shahed-136 | Shahed-238 |
|------|-----------|-----------|
| 엔진 | 피스톤 (MD-550) | 터보젯 (Toloue-10/13) |
| 속도 | 150–185 km/h | 500–600 km/h |
| 고도 | 60–4,000 m | 1,000–9,000 m |
| MTOW | 200 kg | 380 kg |
| 탄두 | 40–90 kg | 50 kg (추정) |
| 유도 | GPS/GLONASS+INS | GPS/GLONASS+INS (추정) |

### 인터셉터 (우크라이나제)

| 항목 | Sting | P1-SUN |
|------|-------|--------|
| 유형 | 쿼드콥터/자폭형 | 고정익 FPV |
| 최대속도 | 280 km/h | 300–450 km/h |
| 교전방식 | **후방 추적 → Terminal 자폭** | **EO/AI 추적 → 측면 차단** |
| 탄두 | 근접 자폭 | 근접 폭발 |
| 단가 | $2,000 | $1,000 |

---

## 교전 물리 모델

### Sting — 후방 추적 Terminal 자폭
```
1. 탐지: 타깃 후방 offset 위치에서 출발
2. 후방접근: 진행방향 벡터 기준 후방각 < 설정값 유지
   - 후방각 = acos(tDir · toI)
   - 후방 유지 보정 바이어스 적용
3. Terminal: 200m 이내 진입 시 PNG 게인 증폭 (3.0 → 4.5)
4. 기폭: Kill radius 이내 도달 시 자폭
   - FPV 지연(latency) 버퍼 시뮬레이션
```

### P1-SUN — EO/AI 측면 차단 요격
```
1. EO탐지: 타깃 경로 앞쪽 측면 출발, EO 탐지거리 진입 시 Phase 1
2. AI확인: AI 신뢰도 기반 확인 시간 (0.5 ~ 3초) 후 ZEM 유도 전환
   - 확인 전: EO LOS 단순 추적
   - 확인 후: ZEM (Zero-Effort-Miss) 최적 유도
3. 차단기동: 전방/측면 차단각 기반 기동
4. 근접폭발: Kill radius 이내 도달 시 폭발
```

---

## 유도 법칙 (Custom 모드)

- **PNG** (Proportional Navigation): `a = N·Vc·λ̇`
- **Pure Pursuit**: 표적 방향으로 직접 추적
- **Deviated PNG**: 중력 보상 포함 편위 비례항법
- **ZEM-Optimal**: Zero-Effort-Miss 기반 최적 유도 (P1-SUN 전용)

---

## 분석 지표

| 지표 | 설명 |
|------|------|
| Miss Distance | 최근접점 거리 (m) |
| Closure Rate | 교전 시 접근속도 (m/s) |
| Time of Flight | 인터셉터 비행시간 (s) |
| Max G | 인터셉터 최대 기동 하중 (g) |
| 교전거리 | 초기 교전 거리 (km) |
| Phase | 최종 도달 교전 단계 (0–3) |
| Pk | 몬테카를로 요격확률 (MC×50) |

---

## 시뮬레이션 노이즈 모델

- 속도 노이즈: ±5 m/s (MC 모드)
- INS drift: 0.5 m/s² (Shahed-136 재밍 시)
- AI 표적 확인 실패율: (1 - aiConf) 확률

---

## 개발 로드맵

- [x] v0.1 기본 3D 시뮬레이터 (PNG 유도)
- [x] v0.2 Shahed-136 실제 제원 반영
- [x] v0.3 Shahed-238 추가 (터보젯 고속/고고도)
- [x] v0.4 Sting / P1-SUN 인터셉터 추가
- [x] **v0.5 교전방식 물리 모델 분리** ← 현재
- [ ] v0.6 레이더 탐지 모델 + 반응 지연
- [ ] v0.7 복수 인터셉터 (포화 방어)
- [ ] v0.8 에너지 관리 (배터리/연료 제한)
- [ ] v0.9 지형 모델 연동

---

## 파일 구조

```
drone-lab-simulator/
├── index.html      # 메인 UI
├── simulator.js    # 물리 엔진 + Three.js 렌더러
└── README.md
```

---

## 연구 참고

- 비례항법 유도: Zarchan, P. "Tactical and Strategic Missile Guidance"
- ZEM 유도: Shaferman & Shima, "Unmanned Aerial Vehicles Cooperative Tracking"
- Shahed 제원: GlobalMilitary, Wikipedia, Open Sources
- Sting/P1-SUN: BАВОВНА, Military Times, Unmanned Airspace

---

*DRONE LAB Research Platform — 안티드론 박사 연구용*
