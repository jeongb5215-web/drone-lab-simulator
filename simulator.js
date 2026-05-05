/**
 * DRONE LAB — Interceptor Engagement Simulator v0.5
 * Physics engine: Sting (rear-tracking terminal) + P1-SUN (EO/AI intercept)
 *
 * Target specs:
 *   Shahed-136: 피스톤(MD-550), 150-185 km/h, 60-4000m, GPS/GLONASS+INS
 *   Shahed-238: 터보젯(Toloue-10/13), 500-600 km/h, 1-9km
 *
 * Interceptor specs:
 *   Sting:  쿼드콥터/자폭형, 280 km/h max, FPV, 후방 추적 → Terminal 자폭
 *   P1-SUN: 고정익 FPV, 300-450 km/h, EO/IR + AI 반자율 유도 → 측면 차단
 */

'use strict';

const G_ACC = 9.81;

// ─────────────────────────────────────────────
// DATA TABLES
// ─────────────────────────────────────────────
const TARGETS = {
  '136': {
    name: 'Shahed-136', engine: '피스톤(MD-550)',
    speedNom: 46, speedMin: 41.7, speedMax: 51.4,
    altNom: 150, altMin: 60, altMax: 4000,
    payNom: 50, insDrift: 0.5, color: 0xe24b4b,
    specs: [['LENGTH','3.5m'],['WSPAN','2.5m'],['SPEED','150–185km/h'],['ALT','0.06–4km'],['MTOW','200kg']]
  },
  '238': {
    name: 'Shahed-238', engine: '터보젯(Toloue-10/13)',
    speedNom: 152, speedMin: 138.9, speedMax: 166.7,
    altNom: 5000, altMin: 1000, altMax: 9000,
    payNom: 50, insDrift: 0.3, color: 0xcc6600,
    specs: [['LENGTH','3.5m'],['WSPAN','3.0m'],['SPEED','500–600km/h'],['ALT','1–9km'],['MTOW','380kg']]
  }
};

const INTERCEPTORS = {
  sting: {
    name: 'Sting', type: '쿼드콥터/자폭형', mode: 'rear_terminal', country: '🇺🇦',
    speedNom: 42, maxGNom: 4, killRNom: 3, offsetNom: 300,
    specs: [['TYPE','쿼드콥터'],['CRUISE','140–170km/h'],['탄두','근접자폭'],['유도','FPV후방추적'],['단가','$2k']]
  },
  p1sun: {
    name: 'P1-SUN', type: '고정익FPV', mode: 'eo_ai_intercept', country: '🇺🇦',
    speedNom: 100, maxGNom: 7, killRNom: 5, offsetNom: 1000,
    specs: [['TYPE','고정익FPV'],['MAX','450km/h'],['EO/IR','AI추적'],['유도','반자율AI'],['단가','$1k']]
  },
  custom: {
    name: 'Custom', type: '사용자설정', mode: 'png', country: '',
    speedNom: 120, maxGNom: 5, killRNom: 5, offsetNom: 400,
    specs: [['TYPE','Custom'],['—','—'],['—','—'],['—','—'],['—','—']]
  }
};

const DOCTRINE = {
  sting: {
    icon: '🐝',
    title: 'Sting — 후방 추적 → Terminal 자폭 요격',
    desc: 'Shahed 후방 15° 이내 진입, 배기열·형상 FPV 추적 → 3m 근접 시 자폭 기폭',
    phases: ['① 탐지', '② 후방접근', '③ Terminal', '④ 기폭']
  },
  p1sun: {
    icon: '🦅',
    title: 'P1-SUN — EO/AI 추적 → 측면/전방 차단 요격',
    desc: 'EO/IR 센서 2km+ 원거리 탐지, AI 자동 표적 확인 → 전방·측면 차단 후 근접 폭발',
    phases: ['① EO탐지', '② AI확인', '③ 차단기동', '④ 근접폭발']
  },
  custom: {
    icon: '⚙️',
    title: 'Custom — PNG 유도',
    desc: '사용자 설정 파라미터 기반 비례항법 유도',
    phases: ['① 탐지', '② 추적', '③ 교전', '④ 결과']
  }
};

// ─────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────
let curTgt = '136', curInt = 'sting';
let scene, camera, renderer, animId;
let tgtMesh, intMesh, tgtTrail, intTrail, tgtPts = [], intPts = [], killSpheres = [];

// ─────────────────────────────────────────────
// LOGGING
// ─────────────────────────────────────────────
function log(msg, color) {
  const panel = document.getElementById('log-panel');
  const div = document.createElement('div');
  div.style.color = color || 'var(--text-secondary)';
  const ts = new Date().toLocaleTimeString('ko-KR', { hour12: false });
  div.textContent = `[${ts}] ${msg}`;
  panel.appendChild(div);
  panel.scrollTop = panel.scrollHeight;
}

// ─────────────────────────────────────────────
// UI: SPEC BARS, DOCTRINE, PHASE
// ─────────────────────────────────────────────
function renderSpec(barId, specs) {
  const bar = document.getElementById(barId);
  bar.innerHTML = specs.map((s, i) =>
    `<div class="spec-cell" style="${i===4?'border-right:none':''}">
       <div class="spec-key">${s[0]}</div>
       <div class="spec-val">${s[1]}</div>
     </div>`
  ).join('');
}

function updateDoctrine(iid) {
  const D = DOCTRINE[iid] || DOCTRINE.custom;
  document.getElementById('doctrine-icon').textContent = D.icon;
  document.getElementById('doctrine-title').textContent = D.title;
  document.getElementById('doctrine-desc').textContent = D.desc;
  ['ph1','ph2','ph3','ph4'].forEach((id, i) => {
    const el = document.getElementById(id);
    el.textContent = D.phases[i] || '—';
    el.style.background = 'var(--bg-secondary)';
    el.style.color = 'var(--text-secondary)';
  });
}

function setPhase(idx) {
  const colors = [
    { bg: 'var(--bg-secondary)',   fg: 'var(--text-secondary)' },
    { bg: 'var(--warning-bg)',     fg: 'var(--warning-text)' },
    { bg: 'var(--warning-bg)',     fg: 'var(--warning-text)' },
    { bg: 'var(--danger-bg)',      fg: 'var(--danger-text)' },
  ];
  ['ph1','ph2','ph3','ph4'].forEach((id, i) => {
    const el = document.getElementById(id);
    if (i < idx) {
      el.style.background = 'var(--success-bg)';
      el.style.color = 'var(--success-text)';
    } else if (i === idx) {
      el.style.background = colors[Math.min(idx,3)].bg;
      el.style.color = colors[Math.min(idx,3)].fg;
    } else {
      el.style.background = 'var(--bg-secondary)';
      el.style.color = 'var(--text-secondary)';
    }
  });
}

// ─────────────────────────────────────────────
// UI: TARGET / INTERCEPTOR SELECT
// ─────────────────────────────────────────────
function selTgt(tid) {
  curTgt = tid;
  ['136','238'].forEach(t => {
    document.getElementById('tab-t'+t).className = 'tb' + (t===tid ? ' ar' : '');
  });
  renderSpec('tgt-spec-bar', TARGETS[tid].specs);
  document.getElementById('tgt-title').textContent = TARGETS[tid].name.toUpperCase();
  if (tgtMesh) tgtMesh.material.color.setHex(TARGETS[tid].color);
  applyTgtPreset();
}

function selInt(iid) {
  curInt = iid;
  ['sting','p1sun','custom'].forEach(i => {
    document.getElementById('tab-i'+i).className = 'tb' + (i===iid ? ' ab' : '');
  });
  ['sting-params','p1sun-params','custom-params'].forEach(id => {
    document.getElementById(id).style.display = 'none';
  });
  const panelMap = { sting:'sting-params', p1sun:'p1sun-params', custom:'custom-params' };
  document.getElementById(panelMap[iid]).style.display = 'block';
  renderSpec('int-spec-bar', INTERCEPTORS[iid].specs);
  document.getElementById('int-title').textContent =
    INTERCEPTORS[iid].country + ' ' + INTERCEPTORS[iid].name.toUpperCase();
  updateDoctrine(iid);
  applyIntPreset();
}

function applyTgtPreset() {
  const T = TARGETS[curTgt];
  sv('sl-tspd','lbl-tspd', T.speedNom, v => v + ' m/s');
  sv('sl-talt','lbl-talt', T.altNom,   v => v + ' m');
  document.getElementById('sh-tspd').textContent = T.specs[2][1];
  document.getElementById('sh-talt').textContent = T.specs[3][1];
  log(`[${T.name}] 제원 적용: V=${T.speedNom}m/s (${(T.speedNom*3.6).toFixed(0)}km/h), Alt=${T.altNom}m`, 'var(--danger-text)');
}

function applyIntPreset() {
  const I = INTERCEPTORS[curInt];
  if (curInt === 'sting') {
    sv('sl-ispd','lbl-ispd',    I.speedNom, v => v + ' m/s');
    sv('sl-maxt','lbl-maxt',    I.maxGNom,  v => parseFloat(v).toFixed(1) + ' g');
    sv('sl-kr','lbl-kr',        I.killRNom, v => v + ' m');
    sv('sl-off','lbl-off',      I.offsetNom, v => v + ' m');
    sv('sl-latency','lbl-latency', 80,       v => v + ' ms');
  } else if (curInt === 'p1sun') {
    sv('sl-ispd2','lbl-ispd2',  I.speedNom, v => v + ' m/s');
    sv('sl-maxt2','lbl-maxt2',  I.maxGNom,  v => parseFloat(v).toFixed(1) + ' g');
    sv('sl-kr2','lbl-kr2',      I.killRNom, v => v + ' m');
    sv('sl-off2','lbl-off2',    I.offsetNom, v => v + ' m');
  } else {
    sv('sl-ispd3','lbl-ispd3',  I.speedNom, v => v + ' m/s');
    sv('sl-maxt3','lbl-maxt3',  I.maxGNom,  v => parseFloat(v).toFixed(1) + ' g');
    sv('sl-kr3','lbl-kr3',      I.killRNom, v => v + ' m');
    sv('sl-off3','lbl-off3',    I.offsetNom, v => v + ' m');
  }
  log(`[${I.name}] 제원 적용: Vi=${I.speedNom}m/s, MaxG=${I.maxGNom}g, KillR=${I.killRNom}m`, 'var(--info-text)');
}

function sv(slId, lbId, val, fmt) {
  const el = document.getElementById(slId);
  if (el) { el.value = val; document.getElementById(lbId).textContent = fmt(val); }
}

// ─────────────────────────────────────────────
// SLIDER AUTO-BIND
// ─────────────────────────────────────────────
const SLIDER_DEFS = [
  ['sl-tspd','lbl-tspd', v => v + ' m/s'],
  ['sl-talt','lbl-talt', v => v + ' m'],
  ['sl-thead','lbl-thead', v => v + '°'],
  ['sl-ispd','lbl-ispd', v => v + ' m/s'],
  ['sl-rear','lbl-rear', v => v + '°'],
  ['sl-maxt','lbl-maxt', v => parseFloat(v).toFixed(1) + ' g'],
  ['sl-kr','lbl-kr', v => v + ' m'],
  ['sl-off','lbl-off', v => v + ' m'],
  ['sl-latency','lbl-latency', v => v + ' ms'],
  ['sl-ispd2','lbl-ispd2', v => v + ' m/s'],
  ['sl-eorange','lbl-eorange', v => v + ' m'],
  ['sl-aiconf','lbl-aiconf', v => v + '%'],
  ['sl-maxt2','lbl-maxt2', v => parseFloat(v).toFixed(1) + ' g'],
  ['sl-kr2','lbl-kr2', v => v + ' m'],
  ['sl-att2','lbl-att2', v => v + '°'],
  ['sl-off2','lbl-off2', v => v + ' m'],
  ['sl-ispd3','lbl-ispd3', v => v + ' m/s'],
  ['sl-maxt3','lbl-maxt3', v => parseFloat(v).toFixed(1) + ' g'],
  ['sl-n3','lbl-n3', v => parseFloat(v).toFixed(1)],
  ['sl-kr3','lbl-kr3', v => v + ' m'],
  ['sl-off3','lbl-off3', v => v + ' m'],
  ['sl-wind','lbl-wind', v => v + ' m/s'],
];

// ─────────────────────────────────────────────
// PARAMETER READER
// ─────────────────────────────────────────────
function getP() {
  const base = {
    tid: curTgt, iid: curInt,
    Vt:     parseFloat(document.getElementById('sl-tspd').value),
    alt:    parseFloat(document.getElementById('sl-talt').value),
    headDeg: parseFloat(document.getElementById('sl-thead').value),
    navMode: document.getElementById('sel-nav').value,
    evasion: document.getElementById('sel-evasion').value,
    windSpd: parseFloat(document.getElementById('sl-wind').value),
  };
  if (curInt === 'sting') {
    base.Vi       = parseFloat(document.getElementById('sl-ispd').value);
    base.rearAngle = parseFloat(document.getElementById('sl-rear').value) * Math.PI / 180;
    base.maxG     = parseFloat(document.getElementById('sl-maxt').value) * G_ACC;
    base.killR    = parseFloat(document.getElementById('sl-kr').value);
    base.offset   = parseFloat(document.getElementById('sl-off').value);
    base.latency  = parseFloat(document.getElementById('sl-latency').value) / 1000;
  } else if (curInt === 'p1sun') {
    base.Vi          = parseFloat(document.getElementById('sl-ispd2').value);
    base.eoRange     = parseFloat(document.getElementById('sl-eorange').value);
    base.aiConf      = parseFloat(document.getElementById('sl-aiconf').value) / 100;
    base.maxG        = parseFloat(document.getElementById('sl-maxt2').value) * G_ACC;
    base.killR       = parseFloat(document.getElementById('sl-kr2').value);
    base.attackAngle = parseFloat(document.getElementById('sl-att2').value) * Math.PI / 180;
    base.offset      = parseFloat(document.getElementById('sl-off2').value);
  } else {
    base.Vi     = parseFloat(document.getElementById('sl-ispd3').value);
    base.maxG   = parseFloat(document.getElementById('sl-maxt3').value) * G_ACC;
    base.N      = parseFloat(document.getElementById('sl-n3').value);
    base.killR  = parseFloat(document.getElementById('sl-kr3').value);
    base.offset = parseFloat(document.getElementById('sl-off3').value);
    base.law    = document.getElementById('sel-law').value;
  }
  return base;
}

// ─────────────────────────────────────────────
// PHYSICS ENGINE
// ─────────────────────────────────────────────
function simulate(p, noiseScale) {
  const ns = noiseScale || 0;
  const T  = TARGETS[p.tid];
  const Vt = p.Vt + (Math.random() - 0.5) * ns * 5;
  const headRad = (p.headDeg - 90) * Math.PI / 180;

  // Target state
  let Tx = 2000, Ty = p.alt, Tz = 0;
  let TVx = Vt * Math.cos(headRad) + p.windSpd * 0.4;
  let TVy = 0;
  let TVz = Vt * Math.sin(headRad) + p.windSpd * 0.2;

  const insDrift = p.navMode === 'jammed' ? T.insDrift :
                   p.navMode === 'degraded' ? 0.15 : 0;
  let dX = 0, dZ = 0;

  let t = 0, maxGAch = 0, finalPhase = 0;
  let intercepted = false, missD = Infinity, closureAtInt = 0;
  const Vi = p.Vi + (Math.random() - 0.5) * ns * 3;
  const killR = p.killR;
  const dt = 0.05, maxT = 180;
  const traj = [];

  // ── Target evasion helper ──
  function applyEvasion() {
    if (p.evasion === 'weave') {
      TVz += Vt * 0.1 * Math.cos(t * 0.65) * dt;
      TVz = Math.max(-Vt*0.28, Math.min(Vt*0.28, TVz));
    } else if (p.evasion === 'zigzag') {
      TVz += (Math.sin(t*1.1)>0 ? 1 : -1) * 2.2 * dt;
      TVz = Math.max(-40, Math.min(40, TVz));
    } else if (p.evasion === 'dive' && t > maxT*0.45) {
      TVy = Math.max(TVy - 4*dt, -30); TVx *= 1.001;
    } else if (p.evasion === 'pop') {
      if (t>maxT*0.35 && t<maxT*0.42)      TVy = Math.min(TVy + 10*dt, 50);
      else if (t > maxT*0.42)               TVy = Math.max(TVy - 7*dt, 0);
    } else if (p.evasion === 'accel') {
      TVx *= 1 + 0.002*dt; TVz *= 1 + 0.001*dt;
    }
  }

  // ── Interceptor state ──
  let Ix, Iy, Iz, IVx, IVy, IVz;

  // ════════════════════════════════
  // STING: 후방 추적 → Terminal 자폭
  // ════════════════════════════════
  if (p.iid === 'sting') {
    // 출발: 타깃 후방 offset 거리
    Ix = Tx - (TVx/Vt) * p.offset + (Math.random()-0.5)*50;
    Iy = Ty - Math.random()*20;
    Iz = Tz - (TVz/Vt) * p.offset + (Math.random()-0.5)*50;
    IVx = TVx*0.8; IVy = 0; IVz = TVz*0.8;

    let phase = 0;
    let prevLOS = null;
    const latBuf = [];
    const REAR_ANGLE_MAX = p.rearAngle || 0.26; // radians

    for (let i = 0; i < maxT/dt; i++) {
      t += dt;
      applyEvasion();
      if (insDrift > 0) { dX += (Math.random()-0.5)*insDrift*dt; dZ += (Math.random()-0.5)*insDrift*dt; }
      Tx += TVx*dt + dX*dt; Ty = Math.max(0, Ty + TVy*dt); Tz += TVz*dt + dZ*dt;

      // Rear-angle check (타깃 진행방향 기준 후방각)
      const tVmag = Math.sqrt(TVx*TVx + TVz*TVz) || 1;
      const tDirX = TVx/tVmag, tDirZ = TVz/tVmag;
      const toIx = Ix-Tx, toIz = Iz-Tz;
      const toIMag = Math.sqrt(toIx*toIx + toIz*toIz) || 1;
      const cosAng = tDirX*(toIx/toIMag) + tDirZ*(toIz/toIMag);
      const isRear = Math.acos(Math.max(-1, Math.min(1, cosAng))) < REAR_ANGLE_MAX;

      const RTx=Tx-Ix, RTy=Ty-Iy, RTz=Tz-Iz;
      let R = Math.sqrt(RTx*RTx + RTy*RTy + RTz*RTz); if (R < 0.3) R = 0.3;
      const cVx=TVx-IVx, cVy=TVy-IVy, cVz=TVz-IVz;
      const closure = -(RTx*cVx + RTy*cVy + RTz*cVz) / R;

      // Phase transitions
      if (phase===0 && isRear)  phase=1;
      if (phase===1 && R<200)   phase=2;
      if (phase===2 && R<killR) { phase=3; intercepted=true; }
      finalPhase = Math.max(finalPhase, phase);

      // FPV latency buffer
      latBuf.push({ RTx, RTy, RTz, R, closure });
      const dBuf = Math.min(Math.floor(p.latency/dt), latBuf.length-1);
      const delayed = latBuf[latBuf.length-1-dBuf];

      // Guidance (PNG with terminal boost)
      const LOSx=RTx/R, LOSy=RTy/R, LOSz=RTz/R;
      let ax=0, ay=0, az=0;
      if (prevLOS) {
        const dLx=(LOSx-prevLOS.x)/dt, dLy=(LOSy-prevLOS.y)/dt, dLz=(LOSz-prevLOS.z)/dt;
        const Nc = (phase>=2 ? 4.5 : 3.0) * delayed.closure;
        ax = Nc*dLx; ay = Nc*dLy; az = Nc*dLz;
      }
      prevLOS = { x:LOSx, y:LOSy, z:LOSz };

      // Rear-alignment bias in approach phase
      if (phase < 2) { ax += tDirX*Vi*0.05; az += tDirZ*Vi*0.05; }

      const aM = Math.sqrt(ax*ax + ay*ay + az*az), gM = aM/G_ACC;
      if (gM > maxGAch) maxGAch = gM;
      if (aM > p.maxG) { const sc=p.maxG/aM; ax*=sc; ay*=sc; az*=sc; }
      IVx+=ax*dt; IVy+=ay*dt; IVz+=az*dt;
      const IVm = Math.sqrt(IVx*IVx+IVy*IVy+IVz*IVz)||1;
      IVx=IVx/IVm*Vi; IVy=IVy/IVm*Vi; IVz=IVz/IVm*Vi;
      Ix+=IVx*dt; Iy=Math.max(0,Iy+IVy*dt); Iz+=IVz*dt;

      traj.push({ t, Tx, Ty, Tz, Ix, Iy, Iz, R, closure, gM, phase });
      if (R < missD) { missD=R; closureAtInt=closure; }
      if (intercepted) break;
      if ((Ty<=0&&Iy<=0) || Tx<-1500 || Ix<-1500) break;
    }

  // ════════════════════════════════════════════
  // P1-SUN: EO/AI 탐지 → 측면/전방 차단 요격
  // ════════════════════════════════════════════
  } else if (p.iid === 'p1sun') {
    const eoRange     = p.eoRange || 2000;
    const aiConf      = p.aiConf  || 0.9;
    const atkAngle    = p.attackAngle || Math.PI/4;

    // 출발: 타깃 경로 앞쪽 측면 (차단 위치)
    const headRad2 = headRad + Math.PI;
    Ix = Tx + Math.cos(headRad2 - atkAngle) * p.offset;
    Iy = p.alt + p.offset * 0.15;
    Iz = Tz + Math.sin(headRad2 - atkAngle) * p.offset;
    IVx = Math.cos(headRad2) * Vi * 0.5;
    IVy = 0;
    IVz = Math.sin(headRad2) * Vi * 0.5;

    let phase = 0;
    let eoLocked = false, aiLocked = false, aiLockT = 0;
    let prevLOS = null;

    for (let i = 0; i < maxT/dt; i++) {
      t += dt;
      applyEvasion();
      if (insDrift > 0) { dX += (Math.random()-0.5)*insDrift*dt; dZ += (Math.random()-0.5)*insDrift*dt; }
      Tx += TVx*dt + dX*dt; Ty = Math.max(0, Ty + TVy*dt); Tz += TVz*dt + dZ*dt;

      const RTx=Tx-Ix, RTy=Ty-Iy, RTz=Tz-Iz;
      let R = Math.sqrt(RTx*RTx+RTy*RTy+RTz*RTz); if (R<0.3) R=0.3;
      const cVx=TVx-IVx, cVy=TVy-IVy, cVz=TVz-IVz;
      const closure = -(RTx*cVx+RTy*cVy+RTz*cVz)/R;

      // EO detection gate
      if (!eoLocked && R < eoRange) { eoLocked=true; phase=1; aiLockT=t; }
      // AI classification: delay proportional to (1-confidence), min 0.5s, max 3s
      if (eoLocked && !aiLocked && t > aiLockT + (3*(1-aiConf)+0.5)) {
        if (Math.random() < aiConf) { aiLocked=true; phase=2; }
      }
      if (phase>=2 && R<killR) { phase=3; intercepted=true; }
      finalPhase = Math.max(finalPhase, phase);

      const LOSx=RTx/R, LOSy=RTy/R, LOSz=RTz/R;
      let ax=0, ay=0, az=0;
      if (aiLocked) {
        // ZEM-based optimal guidance after AI lock
        if (prevLOS) {
          const tgo = R / Math.max(closure, 0.1);
          ax = 6*(RTx/(tgo*tgo) - cVx/tgo);
          ay = 6*(RTy/(tgo*tgo) - cVy/tgo) + G_ACC*0.1;
          az = 6*(RTz/(tgo*tgo) - cVz/tgo);
        }
        prevLOS = { x:LOSx, y:LOSy, z:LOSz };
      } else if (eoLocked) {
        // EO-only: simple line-of-sight steering
        ax = RTx/R*Vi*0.3 - IVx*0.2;
        ay = RTy/R*Vi*0.2 - IVy*0.2;
        az = RTz/R*Vi*0.3 - IVz*0.2;
      }

      const aM = Math.sqrt(ax*ax+ay*ay+az*az), gM = aM/G_ACC;
      if (gM > maxGAch) maxGAch = gM;
      if (aM > p.maxG) { const sc=p.maxG/aM; ax*=sc; ay*=sc; az*=sc; }
      IVx+=ax*dt; IVy+=ay*dt; IVz+=az*dt;
      const IVm = Math.sqrt(IVx*IVx+IVy*IVy+IVz*IVz)||1;
      IVx=IVx/IVm*Vi; IVy=IVy/IVm*Vi; IVz=IVz/IVm*Vi;
      Ix+=IVx*dt; Iy=Math.max(0,Iy+IVy*dt); Iz+=IVz*dt;

      traj.push({ t, Tx, Ty, Tz, Ix, Iy, Iz, R, closure, gM, phase });
      if (R < missD) { missD=R; closureAtInt=closure; }
      if (intercepted) break;
      if ((Ty<=0&&Iy<=0) || Tx<-1500 || Ix<-1500) break;
    }

  // ════════════════════
  // CUSTOM: PNG
  // ════════════════════
  } else {
    const N = p.N || 3;
    Ix=2000+p.offset*0.3; Iy=p.alt+p.offset*0.2; Iz=-p.offset*0.85;
    IVx=0; IVy=0; IVz=Vi;
    let prevLOS=null;

    for (let i=0; i<maxT/dt; i++) {
      t += dt;
      applyEvasion();
      if (insDrift>0) { dX+=(Math.random()-0.5)*insDrift*dt; dZ+=(Math.random()-0.5)*insDrift*dt; }
      Tx+=TVx*dt+dX*dt; Ty=Math.max(0,Ty+TVy*dt); Tz+=TVz*dt+dZ*dt;
      const RTx=Tx-Ix, RTy=Ty-Iy, RTz=Tz-Iz;
      let R=Math.sqrt(RTx*RTx+RTy*RTy+RTz*RTz); if(R<0.3)R=0.3;
      const LOSx=RTx/R, LOSy=RTy/R, LOSz=RTz/R;
      const cVx=TVx-IVx, cVy=TVy-IVy, cVz=TVz-IVz;
      const closure=-(RTx*cVx+RTy*cVy+RTz*cVz)/R;
      let ax=0,ay=0,az=0;
      if (prevLOS) {
        const dLx=(LOSx-prevLOS.x)/dt, dLy=(LOSy-prevLOS.y)/dt, dLz=(LOSz-prevLOS.z)/dt;
        ax=N*closure*dLx; ay=N*closure*dLy; az=N*closure*dLz;
      }
      prevLOS={x:LOSx,y:LOSy,z:LOSz};
      const aM=Math.sqrt(ax*ax+ay*ay+az*az),gM=aM/G_ACC;
      if(gM>maxGAch)maxGAch=gM;
      if(aM>p.maxG){const sc=p.maxG/aM;ax*=sc;ay*=sc;az*=sc;}
      IVx+=ax*dt;IVy+=ay*dt;IVz+=az*dt;
      const IVm=Math.sqrt(IVx*IVx+IVy*IVy+IVz*IVz)||1;
      IVx=IVx/IVm*Vi;IVy=IVy/IVm*Vi;IVz=IVz/IVm*Vi;
      Ix+=IVx*dt;Iy=Math.max(0,Iy+IVy*dt);Iz+=IVz*dt;
      traj.push({t,Tx,Ty,Tz,Ix,Iy,Iz,R,closure,gM,phase:1});
      if(R<missD){missD=R;closureAtInt=closure;}
      if(R<killR){intercepted=true;finalPhase=3;break;}
      if((Ty<=0&&Iy<=0)||Tx<-1500||Ix<-1500)break;
    }
  }

  const engDist = Math.sqrt(p.offset**2 + (p.alt*0.5)**2);
  return { traj, intercepted, missD, maxGAch, closureAtInt, tof: t, engDist, finalPhase };
}

// ─────────────────────────────────────────────
// THREE.JS RENDERER
// ─────────────────────────────────────────────
function initThree() {
  const canvas = document.getElementById('c3d');
  const W = canvas.parentElement.clientWidth - 370;
  const H = 380;
  canvas.width  = W * devicePixelRatio;
  canvas.height = H * devicePixelRatio;
  canvas.style.width  = W + 'px';
  canvas.style.height = H + 'px';

  scene    = new THREE.Scene();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(W, H);
  renderer.setClearColor(0, 0);

  camera = new THREE.PerspectiveCamera(52, W/H, 1, 35000);
  camera.position.set(-700, 900, 1200);
  camera.lookAt(0, 200, 0);

  const isDark = matchMedia('(prefers-color-scheme: dark)').matches;
  scene.add(new THREE.GridHelper(5000, 40,
    isDark ? 0x3a3a3a : 0xcccccc,
    isDark ? 0x2a2a2a : 0xdddddd));
  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const dl = new THREE.DirectionalLight(0xffffff, 0.4);
  dl.position.set(600, 1400, 600);
  scene.add(dl);

  // Target mesh
  const tg = new THREE.ConeGeometry(12, 32, 6);
  tg.rotateX(Math.PI/2);
  tgtMesh = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: 0xe24b4b }));
  scene.add(tgtMesh);

  // Interceptor mesh
  const ig = new THREE.ConeGeometry(7, 18, 6);
  ig.rotateX(Math.PI/2);
  intMesh = new THREE.Mesh(ig, new THREE.MeshLambertMaterial({ color: 0x3B8BD4 }));
  scene.add(intMesh);

  // Base station
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(10, 10, 18, 8),
    new THREE.MeshLambertMaterial({ color: isDark ? 0x666666 : 0x444444 })
  );
  base.position.set(0, 9, 0);
  scene.add(base);

  tgtMesh.position.set(800, 150, 0);
  intMesh.position.set(0, 150, -250);
  renderer.render(scene, camera);
}

function clearScene() {
  if (tgtTrail) { scene.remove(tgtTrail); tgtTrail = null; }
  if (intTrail) { scene.remove(intTrail); intTrail = null; }
  tgtPts = []; intPts = [];
  killSpheres.forEach(s => scene.remove(s));
  killSpheres = [];
}

const PHASE_COLORS = [0x888888, 0xffaa00, 0xff6600, 0xff2200];

let animTrail = [], playIdx = 0;
function animPlay() {
  const SKIP = 5;
  const view = document.getElementById('sel-view').value;
  if (playIdx >= animTrail.length) { renderer.render(scene, camera); return; }
  const f = animTrail[playIdx];
  playIdx = Math.min(playIdx + SKIP, animTrail.length - 1);
  const OX = 1200;

  tgtMesh.position.set(f.Tx-OX, f.Ty, f.Tz);
  intMesh.position.set(f.Ix-OX, f.Iy, f.Iz);
  intMesh.material.color.setHex(PHASE_COLORS[Math.min(f.phase||0, 3)]);

  const dir = new THREE.Vector3(f.Tx-f.Ix, f.Ty-f.Iy, f.Tz-f.Iz).normalize();
  if (dir.length() > 0.01) intMesh.lookAt(intMesh.position.clone().add(dir));

  tgtPts.push(new THREE.Vector3(f.Tx-OX, f.Ty, f.Tz));
  intPts.push(new THREE.Vector3(f.Ix-OX, f.Iy, f.Iz));

  if (tgtPts.length > 2) {
    if (tgtTrail) scene.remove(tgtTrail);
    tgtTrail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(tgtPts),
      new THREE.LineBasicMaterial({ color: TARGETS[curTgt].color, opacity: 0.75, transparent: true })
    );
    scene.add(tgtTrail);
  }
  if (intPts.length > 2) {
    if (intTrail) scene.remove(intTrail);
    const ic = curInt==='sting' ? 0x3B8BD4 : curInt==='p1sun' ? 0x1D9E75 : 0x888888;
    intTrail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(intPts),
      new THREE.LineBasicMaterial({ color: ic, opacity: 0.85, transparent: true })
    );
    scene.add(intTrail);
  }

  const cx = f.Tx - OX;
  if      (view==='iso')  { camera.position.set(cx-700, f.Ty+700, f.Tz+900); camera.lookAt(cx, f.Ty, f.Tz); }
  else if (view==='top')  { camera.position.set(cx, f.Ty+2200, f.Tz);        camera.lookAt(cx, f.Ty, f.Tz); }
  else if (view==='side') { camera.position.set(cx, f.Ty+600, f.Tz+1600);    camera.lookAt(cx, f.Ty, f.Tz); }
  else if (view==='chase'||view==='rear') {
    const dx=f.Tx-f.Ix, dz=f.Tz-f.Iz, l=Math.sqrt(dx*dx+dz*dz)||1;
    const sg = view==='rear' ? 1 : -1;
    camera.position.set(f.Ix-OX - dx/l*sg*150, f.Iy+50, f.Iz - dz/l*sg*150);
    camera.lookAt(f.Tx-OX, f.Ty, f.Tz);
  }

  renderer.render(scene, camera);
  setPhase(f.phase || 0);
  if (playIdx < animTrail.length-1) animId = requestAnimationFrame(animPlay);
}

// ─────────────────────────────────────────────
// SIMULATION RUNNERS
// ─────────────────────────────────────────────
function runSim() {
  if (!scene) initThree();
  if (animId) { cancelAnimationFrame(animId); animId = null; }
  clearScene();
  tgtMesh.material.color.setHex(TARGETS[curTgt].color);

  const s = document.getElementById('sim-status');
  s.textContent='RUNNING'; s.style.background='var(--warning-bg)'; s.style.color='var(--warning-text)';

  const p = getP();
  const T = TARGETS[p.tid], I = INTERCEPTORS[p.iid];
  log(`▶ [${T.name}] vs [${I.country}${I.name}] Vt=${p.Vt}m/s(${(p.Vt*3.6).toFixed(0)}km/h) Alt=${p.alt}m | Vi=${p.Vi}m/s MaxG=${(p.maxG/G_ACC).toFixed(1)}g`);

  const res = simulate(p);
  animTrail = res.traj; playIdx = 0;

  document.getElementById('md-miss').textContent  = res.missD.toFixed(1);
  document.getElementById('md-clos').textContent  = Math.max(0, res.closureAtInt).toFixed(1);
  document.getElementById('md-tof').textContent   = res.tof.toFixed(1);
  document.getElementById('md-maxg').textContent  = res.maxGAch.toFixed(2);
  document.getElementById('md-eng').textContent   = (res.engDist/1000).toFixed(2);
  const phaseNames = ['탐지','접근중','교전중','기폭'];
  document.getElementById('md-phase').textContent     = 'P' + res.finalPhase;
  document.getElementById('md-phase-sub').textContent = phaseNames[res.finalPhase] || '—';

  const hit = res.intercepted;
  document.getElementById('md-result').textContent = hit ? 'HIT ✓' : 'MISS ✗';
  document.getElementById('md-result').style.color = hit ? 'var(--success-text)' : 'var(--danger-text)';
  document.getElementById('md-sub').textContent    = hit ? `at ${res.tof.toFixed(1)}s` : `${res.missD.toFixed(1)}m off`;

  s.textContent = hit ? 'HIT' : 'MISS';
  s.style.background = hit ? 'var(--success-bg)' : 'var(--danger-bg)';
  s.style.color      = hit ? 'var(--success-text)' : 'var(--danger-text)';

  log(`결과: ${hit?'★ HIT':'✗ MISS'} MissD=${res.missD.toFixed(2)}m MaxG=${res.maxGAch.toFixed(2)}g ToF=${res.tof.toFixed(1)}s`,
    hit ? 'var(--success-text)' : 'var(--danger-text)');

  if (hit) {
    const lf = res.traj[res.traj.length-1];
    const sp = new THREE.Mesh(
      new THREE.SphereGeometry(p.killR*0.9, 12, 12),
      new THREE.MeshLambertMaterial({ color: 0xff5500, transparent: true, opacity: 0.5 })
    );
    sp.position.set(lf.Tx-1200, lf.Ty, lf.Tz);
    scene.add(sp); killSpheres.push(sp);
  }
  animPlay();
}

function runMC() {
  const p = getP(); const N = 50; let hits = 0; const ms = [];
  const T=TARGETS[p.tid], I=INTERCEPTORS[p.iid];
  log(`MC×${N} [${T.name} vs ${I.country}${I.name}] 시작...`);
  for (let i=0; i<N; i++) { const r=simulate(p,1.0); if(r.intercepted)hits++; ms.push(r.missD); }
  const pk   = (hits/N*100).toFixed(1);
  const mean = (ms.reduce((a,b)=>a+b,0)/N).toFixed(1);
  const std  = Math.sqrt(ms.reduce((a,b)=>a+(b-parseFloat(mean))**2,0)/N).toFixed(1);
  document.getElementById('md-pk').textContent = pk;
  document.getElementById('md-pk').style.color = hits/N>0.7 ? 'var(--success-text)' : 'var(--danger-text)';
  log(`MC결과: Pk=${pk}% avgMissD=${mean}m σ=${std}m`, hits/N>0.7?'var(--success-text)':'var(--danger-text)');
}

function runCompare() {
  const p = getP(); const N=40;
  const combos = [['136','sting'],['136','p1sun'],['238','sting'],['238','p1sun']];
  log('━━━ 전체 비교 (4종 매트릭스) 시작 ━━━');
  combos.forEach(([tid,iid]) => {
    const T=TARGETS[tid], I=INTERCEPTORS[iid];
    const pp = Object.assign({},p,{tid,iid,Vt:T.speedNom,alt:T.altNom,Vi:I.speedNom,maxG:I.maxGNom*G_ACC,killR:I.killRNom,offset:I.offsetNom,rearAngle:0.26,latency:0.08,eoRange:2000,aiConf:0.9,attackAngle:Math.PI/4});
    let hits=0, ms=[];
    for(let i=0;i<N;i++){const r=simulate(pp,1.0);if(r.intercepted)hits++;ms.push(r.missD);}
    const pk=(hits/N*100).toFixed(1), mean=(ms.reduce((a,b)=>a+b,0)/N).toFixed(1);
    log(`  ${T.name} vs ${I.name}: Pk=${pk}% avgMiss=${mean}m`, parseFloat(pk)>70?'var(--success-text)':'var(--danger-text)');
  });
}

function resetSim() {
  if (animId) { cancelAnimationFrame(animId); animId=null; }
  if (scene) clearScene();
  ['md-miss','md-clos','md-tof','md-maxg','md-eng','md-phase','md-pk','md-result'].forEach(id => {
    const el=document.getElementById(id); el.textContent='—'; el.style.color='';
  });
  document.getElementById('md-sub').textContent='—';
  document.getElementById('md-phase-sub').textContent='—';
  const s = document.getElementById('sim-status');
  s.textContent='READY'; s.style.background='var(--success-bg)'; s.style.color='var(--success-text)';
  updateDoctrine(curInt);
  if (tgtMesh) tgtMesh.position.set(800, 150, 0);
  if (intMesh) intMesh.position.set(0, 150, -250);
  if (renderer&&scene&&camera) renderer.render(scene, camera);
  log('Reset complete.');
}

// ─────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────
window.addEventListener('load', () => {
  SLIDER_DEFS.forEach(([id, lbl, fmt]) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => { document.getElementById(lbl).textContent = fmt(el.value); });
  });
  renderSpec('tgt-spec-bar', TARGETS['136'].specs);
  renderSpec('int-spec-bar', INTERCEPTORS['sting'].specs);
  initThree();
  setTimeout(() => {
    renderer.render(scene, camera);
    applyTgtPreset();
    applyIntPreset();
    updateDoctrine('sting');
  }, 150);
  log('[v0.5] 시뮬레이터 초기화 완료 | Sting(후방추적자폭) | P1-SUN(EO/AI측면차단)', 'var(--success-text)');
});
