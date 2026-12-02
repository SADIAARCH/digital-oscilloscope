/**
 * DSO-2000 Main Application Controller
 * Manages oscilloscope state, presets, UI bindings, pointer interactions, exports, and keyboard shortcuts.
 */
(() => {
  const {
    V_DIVS,
    T_DIVS,
    H_DIVS,
    V_GRID_DIVS,
    SAMPLES,
    fmtTimeDiv,
    fmtTime,
    fmtFreq,
    fmtSampleRate,
    fmtVDiv,
    computeFFT,
    acquire
  } = window.DSO.DSP;
  const AudioMod = window.DSO.Audio;
  const { createRenderer } = window.DSO.Renderer;

  // --- Initial State ---
  const state = {
    running: true,
    singleArmed: false,
    triggered: true,
    view: 'yt',
    activeTab: 'ch1',
    tDivIdx: 4, // 500 us/div
    horizPos: 0,
    trigSource: 0,
    trigSlope: 'rising',
    trigMode: 'auto',
    trigLevel: 0,
    mathMode: 'off',
    persistence: 25,
    noiseLevel: 0,
    gridOpacity: 55,
    glow: true,
    phaseDrift: false,
    cursorMode: 'off',
    cursors: { t1: 0.25, t2: 0.75, v1: 0.25, v2: 0.75 },
    channels: [
      {
        enabled: true,
        coupling: 'DC',
        vDivIdx: 4, // 1V/div
        probe: 1,
        invert: false,
        vPos: 0,
        wave: 'sine',
        freq: 1000,
        amp: 2.0,
        duty: 25,
        phase: 0,
        dc: 0
      },
      {
        enabled: true,
        coupling: 'DC',
        vDivIdx: 4, // 1V/div
        probe: 1,
        invert: false,
        vPos: 0,
        wave: 'sine',
        freq: 1000,
        amp: 1.5,
        duty: 25,
        phase: 90,
        dc: 0
      }
    ]
  };

  const MAX_HISTORY = 14;
  let historyFrames = [];
  let lastCapture = {
    ch1: new Float32Array(SAMPLES),
    ch2: new Float32Array(SAMPLES),
    math: new Float32Array(SAMPLES),
    fft: new Float32Array(SAMPLES / 2),
    dt: (T_DIVS[state.tDivIdx] * H_DIVS) / SAMPLES,
    sampleRate: SAMPLES / (T_DIVS[state.tDivIdx] * H_DIVS),
    meas1: { vpp: 0, vrms: 0, freq: 0, duty: 0, mean: 0 },
    meas2: { vpp: 0, vrms: 0, freq: 0, duty: 0, mean: 0 }
  };

  // --- DOM References ---
  const $ = (id) => document.getElementById(id);
  const canvasWrap = $('canvasWrap');
  const canvas = $('scopeCanvas');
  const toastMsg = $('toastMsg');
  const renderer = createRenderer(canvas, canvasWrap);

  const statusDot = $('statusDot');
  const statusText = $('statusText');
  const presetSelect = $('presetSelect');
  const cursorBtn = $('cursorBtn');
  const audioBtn = $('audioBtn');
  const exportCsvBtn = $('exportCsvBtn');
  const exportPngBtn = $('exportPngBtn');
  const themeBtn = $('themeBtn');
  const autoBtn = $('autoBtn');
  const singleBtn = $('singleBtn');
  const runBtn = $('runBtn');

  const measCh1 = $('measCh1');
  const measCh2 = $('measCh2');
  const m1Vpp = $('m1Vpp');
  const m1Vrms = $('m1Vrms');
  const m1Freq = $('m1Freq');
  const m1Duty = $('m1Duty');
  const m2Vpp = $('m2Vpp');
  const m2Vrms = $('m2Vrms');
  const m2Freq = $('m2Freq');
  const m2Duty = $('m2Duty');
  const mCursor = $('mCursor');
  const mScale = $('mScale');

  const panelCh = $('panelCh');
  const panelTrig = $('panelTrig');
  const panelOpt = $('panelOpt');

  const chEnabled = $('chEnabled');
  const chTitleLabel = $('chTitleLabel');
  const vDivDown = $('vDivDown');
  const vDivUp = $('vDivUp');
  const vDivVal = $('vDivVal');
  const chInvertBtn = $('chInvertBtn');
  const vPosSlider = $('vPosSlider');
  const vPosVal = $('vPosVal');
  const waveSelect = $('waveSelect');
  const freqSlider = $('freqSlider');
  const freqVal = $('freqVal');
  const ampSlider = $('ampSlider');
  const ampVal = $('ampVal');
  const dutyGroup = $('dutyGroup');
  const dutySlider = $('dutySlider');
  const dutyVal = $('dutyVal');
  const phaseSlider = $('phaseSlider');
  const phaseVal = $('phaseVal');
  const dcSlider = $('dcSlider');
  const dcVal = $('dcVal');

  const tDivDown = $('tDivDown');
  const tDivUp = $('tDivUp');
  const tDivVal = $('tDivVal');
  const hPosSlider = $('hPosSlider');
  const hPosVal = $('hPosVal');
  const tLvlSlider = $('tLvlSlider');
  const tLvlVal = $('tLvlVal');
  const trig50Btn = $('trig50Btn');

  const mathSelect = $('mathSelect');
  const persSlider = $('persSlider');
  const persVal = $('persVal');
  const noiseSlider = $('noiseSlider');
  const noiseVal = $('noiseVal');
  const gridSlider = $('gridSlider');
  const gridVal = $('gridVal');
  const glowToggle = $('glowToggle');
  const driftToggle = $('driftToggle');
  const resetPosBtn = $('resetPosBtn');

  // --- Toast ---
  let toastTimer = null;
  function showToast(msg) {
    toastMsg.textContent = msg;
    toastMsg.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastMsg.classList.add('hidden'), 2200);
  }

  // --- Theme Persistence ---
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    themeBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
    try {
      localStorage.setItem('dso2000_theme', theme);
    } catch (_) {
      // Ignore storage restrictions
    }
    renderer.refreshTheme();
    syncUI();
  }

  // --- Status Badge ---
  function updateStatusBadge() {
    if (state.singleArmed) {
      statusText.textContent = 'ARMED';
      statusDot.style.backgroundColor = 'var(--warning)';
    } else if (!state.running) {
      statusText.textContent = 'STOP';
      statusDot.style.backgroundColor = 'var(--danger)';
    } else if (state.triggered) {
      statusText.textContent = "TRIG'D";
      statusDot.style.backgroundColor = 'var(--success)';
    } else {
      statusText.textContent = state.trigMode === 'normal' ? 'WAIT' : 'AUTO';
      statusDot.style.backgroundColor = 'var(--warning)';
    }
  }

  // --- UI Sync ---
  function activeChIdx() {
    return state.activeTab === 'ch2' ? 1 : 0;
  }

  function syncUI() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.dataset.active = String(btn.dataset.tab === state.activeTab);
    });
    const isChTab = state.activeTab === 'ch1' || state.activeTab === 'ch2';
    panelCh.classList.toggle('hidden', !isChTab);
    panelTrig.classList.toggle('hidden', state.activeTab !== 'trig');
    panelOpt.classList.toggle('hidden', state.activeTab !== 'opt');

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.dataset.active = String(btn.dataset.view === state.view);
    });

    const idx = activeChIdx();
    const ch = state.channels[idx];
    chTitleLabel.textContent = idx === 0 ? 'Channel 1' : 'Channel 2';
    chTitleLabel.style.color = idx === 0 ? 'var(--ch1)' : 'var(--ch2)';
    chEnabled.checked = ch.enabled;

    document.querySelectorAll('.cpl-btn').forEach((btn) => {
      btn.dataset.active = String(btn.dataset.coupling === ch.coupling);
    });
    document.querySelectorAll('.probe-btn').forEach((btn) => {
      btn.dataset.active = String(Number(btn.dataset.probe) === ch.probe);
    });
    chInvertBtn.dataset.active = String(ch.invert);

    vDivVal.textContent = fmtVDiv(V_DIVS[ch.vDivIdx], ch.probe);
    vPosSlider.value = ch.vPos;
    vPosVal.textContent = `${ch.vPos >= 0 ? '+' : ''}${ch.vPos.toFixed(1)} div`;

    waveSelect.value = ch.wave;
    freqSlider.value = Math.log10(Math.max(10, ch.freq));
    freqVal.textContent = fmtFreq(ch.freq);
    ampSlider.value = ch.amp;
    ampVal.textContent = `${(ch.amp * ch.probe).toFixed(1)} V`;
    dutyGroup.classList.toggle('hidden', ch.wave !== 'pulse');
    dutySlider.value = ch.duty;
    dutyVal.textContent = `${ch.duty}%`;
    phaseSlider.value = ch.phase;
    phaseVal.textContent = `${ch.phase}°`;
    dcSlider.value = ch.dc;
    dcVal.textContent = `${ch.dc >= 0 ? '+' : ''}${(ch.dc * ch.probe).toFixed(1)}V`;

    tDivVal.textContent = fmtTimeDiv(T_DIVS[state.tDivIdx]);
    hPosSlider.value = state.horizPos;
    hPosVal.textContent = `${state.horizPos >= 0 ? '+' : ''}${state.horizPos.toFixed(1)} div`;

    document.querySelectorAll('.tsrc-btn').forEach((btn) => {
      btn.dataset.active = String(Number(btn.dataset.tsrc) === state.trigSource);
    });
    document.querySelectorAll('.tslope-btn').forEach((btn) => {
      btn.dataset.active = String(btn.dataset.tslope === state.trigSlope);
    });
    document.querySelectorAll('.tmode-btn').forEach((btn) => {
      btn.dataset.active = String(btn.dataset.tmode === state.trigMode);
    });

    const trigProbe = state.channels[state.trigSource].probe;
    tLvlSlider.value = state.trigLevel;
    tLvlVal.textContent = `${state.trigLevel >= 0 ? '+' : ''}${(state.trigLevel * trigProbe).toFixed(2)} V`;

    mathSelect.value = state.mathMode;
    persSlider.value = state.persistence;
    persVal.textContent = `${state.persistence}%`;
    noiseSlider.value = state.noiseLevel;
    noiseVal.textContent = `${state.noiseLevel}%`;
    gridSlider.value = state.gridOpacity;
    gridVal.textContent = `${state.gridOpacity}%`;
    glowToggle.checked = state.glow;
    driftToggle.checked = state.phaseDrift;

    const cLabels = { off: 'Cursors: Off', time: 'Cursors: Time', volt: 'Cursors: Volt' };
    cursorBtn.textContent = cLabels[state.cursorMode];
    cursorBtn.dataset.active = String(state.cursorMode !== 'off');

    audioBtn.dataset.active = String(AudioMod.isSynthEnabled());
    runBtn.textContent = state.running ? 'Stop' : 'Run';
    singleBtn.dataset.active = String(state.singleArmed);

    updateStatusBadge();
    AudioMod.syncSynth(state.channels[0], state.running);
  }

  // --- Automated Measurements Update ---
  let lastMeasTs = 0;
  function updateMeasurements(now) {
    if (now - lastMeasTs < 100) return;
    lastMeasTs = now;

    const c1 = state.channels[0];
    const c2 = state.channels[1];
    measCh1.style.opacity = c1.enabled ? '1' : '0.38';
    measCh2.style.opacity = c2.enabled ? '1' : '0.38';

    m1Vpp.textContent = c1.enabled ? `${(lastCapture.meas1.vpp * c1.probe).toFixed(2)}V` : 'OFF';
    m1Vrms.textContent = c1.enabled ? `${(lastCapture.meas1.vrms * c1.probe).toFixed(2)}V` : '---';
    m1Freq.textContent = c1.enabled ? fmtFreq(lastCapture.meas1.freq) : '---';
    m1Duty.textContent = c1.enabled && lastCapture.meas1.vpp > 0.05 ? `${Math.round(lastCapture.meas1.duty)}%` : '---';

    m2Vpp.textContent = c2.enabled ? `${(lastCapture.meas2.vpp * c2.probe).toFixed(2)}V` : 'OFF';
    m2Vrms.textContent = c2.enabled ? `${(lastCapture.meas2.vrms * c2.probe).toFixed(2)}V` : '---';
    m2Freq.textContent = c2.enabled ? fmtFreq(lastCapture.meas2.freq) : '---';
    m2Duty.textContent = c2.enabled && lastCapture.meas2.vpp > 0.05 ? `${Math.round(lastCapture.meas2.duty)}%` : '---';

    mScale.textContent = `${fmtTimeDiv(T_DIVS[state.tDivIdx])}/div · ${fmtSampleRate(lastCapture.sampleRate)}`;

    const { height } = renderer.getSize();
    if (state.cursorMode === 'time' && state.view === 'yt') {
      const dt = Math.abs(state.cursors.t2 - state.cursors.t1) * T_DIVS[state.tDivIdx] * H_DIVS;
      const inv = dt > 1e-9 ? fmtFreq(1 / dt) : '---';
      mCursor.textContent = `ΔT ${fmtTime(dt)}  |  1/ΔT ${inv}`;
      mCursor.classList.remove('hidden');
    } else if (state.cursorMode === 'volt' && state.view === 'yt') {
      const refIdx = c1.enabled ? 0 : 1;
      const p = state.channels[refIdx].probe;
      const dv = Math.abs(
        renderer.yToV(state.cursors.v1 * height, state, refIdx) -
        renderer.yToV(state.cursors.v2 * height, state, refIdx)
      ) * p;
      mCursor.textContent = `ΔV ${dv.toFixed(2)}V (CH${refIdx + 1})`;
      mCursor.classList.remove('hidden');
    } else {
      mCursor.classList.add('hidden');
    }
  }

  // --- Presets ---
  function applyPreset(name) {
    historyFrames = [];
    state.running = true;
    state.singleArmed = false;
    state.noiseLevel = 0;
    state.mathMode = 'off';
    state.phaseDrift = false;
    state.horizPos = 0;
    state.trigMode = 'auto';
    state.trigSource = 0;
    state.trigSlope = 'rising';
    state.trigLevel = 0;

    const c1 = state.channels[0];
    const c2 = state.channels[1];
    [c1, c2].forEach((c) => {
      c.coupling = 'DC';
      c.probe = 1;
      c.invert = false;
      c.dc = 0;
      c.vPos = 0;
      c.duty = 25;
    });

    if (name === 'dual_sine') {
      state.view = 'yt'; state.tDivIdx = 4; state.persistence = 25;
      Object.assign(c1, { enabled: true, wave: 'sine', freq: 1000, amp: 2.0, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: true, wave: 'sine', freq: 1000, amp: 1.5, phase: 90, vDivIdx: 4 });
    } else if (name === 'lissajous') {
      state.view = 'xy'; state.tDivIdx = 5; state.persistence = 65; state.phaseDrift = true;
      Object.assign(c1, { enabled: true, wave: 'sine', freq: 600, amp: 3.0, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: true, wave: 'sine', freq: 900, amp: 3.0, phase: 45, vDivIdx: 4 });
    } else if (name === 'am_radio') {
      state.view = 'yt'; state.tDivIdx = 5; state.persistence = 20;
      Object.assign(c1, { enabled: true, wave: 'am', freq: 2400, amp: 2.8, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: true, wave: 'sine', freq: 288, amp: 1.4, phase: 0, vDivIdx: 4 });
    } else if (name === 'harmonic') {
      state.view = 'yt'; state.tDivIdx = 4; state.mathMode = 'add'; state.persistence = 15;
      Object.assign(c1, { enabled: true, wave: 'sine', freq: 500, amp: 2.0, phase: 0, vDivIdx: 5 });
      Object.assign(c2, { enabled: true, wave: 'sine', freq: 1500, amp: 0.7, phase: 0, vDivIdx: 5 });
    } else if (name === 'digital') {
      state.view = 'yt'; state.tDivIdx = 4; state.persistence = 15;
      Object.assign(c1, { enabled: true, wave: 'square', freq: 1000, amp: 1.5, phase: 0, vDivIdx: 4, vPos: 1.6 });
      Object.assign(c2, { enabled: true, wave: 'pulse', freq: 500, amp: 1.5, duty: 25, phase: 0, vDivIdx: 4, vPos: -1.6 });
    } else if (name === 'ecg') {
      state.view = 'yt'; state.tDivIdx = 8; state.persistence = 30; state.trigLevel = 1.2;
      Object.assign(c1, { enabled: true, wave: 'ecg', freq: 18, amp: 2.6, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: false, wave: 'sine', freq: 100, amp: 1.0, phase: 0, vDivIdx: 4 });
    } else if (name === 'noisy') {
      state.view = 'yt'; state.tDivIdx = 4; state.persistence = 70; state.noiseLevel = 24;
      Object.assign(c1, { enabled: true, wave: 'sine', freq: 800, amp: 2.2, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: false, wave: 'sine', freq: 800, amp: 1.0, phase: 0, vDivIdx: 4 });
    } else if (name === 'fft_demo') {
      state.view = 'fft'; state.tDivIdx = 5; state.persistence = 0;
      Object.assign(c1, { enabled: true, wave: 'square', freq: 800, amp: 2.5, phase: 0, vDivIdx: 4 });
      Object.assign(c2, { enabled: false, wave: 'sine', freq: 800, amp: 1.0, phase: 0, vDivIdx: 4 });
    }

    syncUI();
  }

  // --- Auto-Set ---
  function autoSet() {
    const idx = state.channels[0].enabled ? 0 : 1;
    const ch = state.channels[idx];
    const targetVDiv = Math.max(0.05, (ch.amp * 2) / 4.5);
    let bestV = 0;
    for (let i = 0; i < V_DIVS.length; i++) {
      bestV = i;
      if (V_DIVS[i] >= targetVDiv) break;
    }
    state.channels[0].vDivIdx = bestV;
    state.channels[1].vDivIdx = bestV;
    state.channels[0].vPos = 0;
    state.channels[1].vPos = 0;

    const targetTDiv = (3.5 / Math.max(10, ch.freq)) / H_DIVS;
    let bestT = 0;
    for (let i = 0; i < T_DIVS.length; i++) {
      bestT = i;
      if (T_DIVS[i] >= targetTDiv) break;
    }
    state.tDivIdx = bestT;
    state.horizPos = 0;
    state.trigSource = idx;
    state.trigLevel = ch.coupling === 'AC' ? 0 : ch.dc;
    state.trigMode = 'auto';
    state.running = true;
    state.singleArmed = false;
    historyFrames = [];
    syncUI();
    showToast('Auto-Set complete');
  }

  // --- Export CSV & PNG ---
  function exportCSV() {
    const rows = ['sample_index,time_s,ch1_V,ch2_V,math_V'];
    const p1 = state.channels[0].probe;
    const p2 = state.channels[1].probe;
    for (let i = 0; i < lastCapture.ch1.length; i++) {
      const t = (i * lastCapture.dt).toExponential(6);
      const v1 = (lastCapture.ch1[i] * p1).toFixed(5);
      const v2 = (lastCapture.ch2[i] * p2).toFixed(5);
      const vm = lastCapture.math[i].toFixed(5);
      rows.push(`${i},${t},${v1},${v2},${vm}`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'oscilloscope-waveform.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported oscilloscope-waveform.csv');
  }

  function exportPNG() {
    const link = document.createElement('a');
    link.download = 'oscilloscope-capture.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Saved oscilloscope-capture.png');
  }

  // --- Canvas Pointer Interaction ---
  let dragging = null;

  function getPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (state.view !== 'yt') return;
    const p = getPoint(e);
    const { width, height } = renderer.getSize();

    const trigY = renderer.vToY(state.trigLevel, state, state.trigSource);
    if (p.x >= width - 30 && Math.abs(p.y - trigY) <= 15) {
      dragging = 'trig';
    } else if (p.x <= 30) {
      const y1 = renderer.vToY(0, state, 0);
      const y2 = renderer.vToY(0, state, 1);
      if (state.channels[0].enabled && Math.abs(p.y - y1) <= 15) dragging = 'ch1';
      else if (state.channels[1].enabled && Math.abs(p.y - y2) <= 15) dragging = 'ch2';
    } else if (state.cursorMode === 'time') {
      if (Math.abs(p.x - state.cursors.t1 * width) <= 14) dragging = 't1';
      else if (Math.abs(p.x - state.cursors.t2 * width) <= 14) dragging = 't2';
    } else if (state.cursorMode === 'volt') {
      if (Math.abs(p.y - state.cursors.v1 * height) <= 14) dragging = 'v1';
      else if (Math.abs(p.y - state.cursors.v2 * height) <= 14) dragging = 'v2';
    }

    if (dragging) {
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = getPoint(e);
    const { width, height } = renderer.getSize();

    if (dragging === 'trig') {
      const v = Math.max(-8, Math.min(8, renderer.yToV(p.y, state, state.trigSource)));
      state.trigLevel = Math.round(v * 20) / 20;
      syncUI();
    } else if (dragging === 'ch1' || dragging === 'ch2') {
      const idx = dragging === 'ch1' ? 0 : 1;
      const divs = ((height * 0.5 - p.y) / (height * 0.5)) * (V_GRID_DIVS * 0.5);
      state.channels[idx].vPos = Math.max(-3.5, Math.min(3.5, Math.round(divs * 10) / 10));
      syncUI();
    } else if (dragging === 't1') {
      state.cursors.t1 = Math.max(0.02, Math.min(0.98, p.x / width));
    } else if (dragging === 't2') {
      state.cursors.t2 = Math.max(0.02, Math.min(0.98, p.x / width));
    } else if (dragging === 'v1') {
      state.cursors.v1 = Math.max(0.03, Math.min(0.97, p.y / height));
    } else if (dragging === 'v2') {
      state.cursors.v2 = Math.max(0.03, Math.min(0.97, p.y / height));
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (dragging) {
      canvas.releasePointerCapture(e.pointerId);
      dragging = null;
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    state.tDivIdx = Math.max(0, Math.min(T_DIVS.length - 1, state.tDivIdx + dir));
    historyFrames = [];
    syncUI();
  }, { passive: false });

  // --- UI Event Listeners ---
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      syncUI();
    });
  });

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      historyFrames = [];
      if (state.view === 'fft' && !state.running) {
        computeFFT(state.channels[0].enabled ? lastCapture.ch1 : lastCapture.ch2, lastCapture.fft);
      }
      syncUI();
    });
  });

  presetSelect.addEventListener('change', () => applyPreset(presetSelect.value));

  cursorBtn.addEventListener('click', () => {
    const order = ['off', 'time', 'volt'];
    state.cursorMode = order[(order.indexOf(state.cursorMode) + 1) % order.length];
    if (state.cursorMode !== 'off' && state.view !== 'yt') state.view = 'yt';
    syncUI();
  });

  audioBtn.addEventListener('click', () => {
    const on = AudioMod.toggleSynth(state.channels[0], state.running);
    syncUI();
    showToast(on ? 'Audio monitor ON (CH1)' : 'Audio monitor OFF');
  });

  exportCsvBtn.addEventListener('click', exportCSV);
  exportPngBtn.addEventListener('click', exportPNG);

  themeBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  autoBtn.addEventListener('click', autoSet);

  singleBtn.addEventListener('click', () => {
    state.singleArmed = !state.singleArmed;
    if (state.singleArmed) {
      state.running = true;
      historyFrames = [];
    }
    syncUI();
  });

  runBtn.addEventListener('click', () => {
    state.running = !state.running;
    if (state.running) state.singleArmed = false;
    syncUI();
  });

  // Channel controls
  chEnabled.addEventListener('change', () => {
    state.channels[activeChIdx()].enabled = chEnabled.checked;
    syncUI();
  });

  document.querySelectorAll('.cpl-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.channels[activeChIdx()].coupling = btn.dataset.coupling;
      syncUI();
    });
  });

  document.querySelectorAll('.probe-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.channels[activeChIdx()].probe = Number(btn.dataset.probe);
      syncUI();
    });
  });

  chInvertBtn.addEventListener('click', () => {
    const ch = state.channels[activeChIdx()];
    ch.invert = !ch.invert;
    syncUI();
  });

  vDivDown.addEventListener('click', () => {
    const ch = state.channels[activeChIdx()];
    ch.vDivIdx = Math.max(0, ch.vDivIdx - 1);
    historyFrames = [];
    syncUI();
  });

  vDivUp.addEventListener('click', () => {
    const ch = state.channels[activeChIdx()];
    ch.vDivIdx = Math.min(V_DIVS.length - 1, ch.vDivIdx + 1);
    historyFrames = [];
    syncUI();
  });

  vPosSlider.addEventListener('input', () => {
    state.channels[activeChIdx()].vPos = parseFloat(vPosSlider.value);
    syncUI();
  });

  waveSelect.addEventListener('change', async () => {
    const idx = activeChIdx();
    const prev = state.channels[idx].wave;
    const next = waveSelect.value;
    if (next === 'mic') {
      const res = await AudioMod.enableMic();
      if (!res.ok) {
        waveSelect.value = prev;
        showToast(res.reason);
        return;
      }
      showToast('Live Microphone connected');
    }
    state.channels[idx].wave = next;
    historyFrames = [];
    syncUI();
  });

  freqSlider.addEventListener('input', () => {
    state.channels[activeChIdx()].freq = Math.round(Math.pow(10, parseFloat(freqSlider.value)));
    syncUI();
  });

  ampSlider.addEventListener('input', () => {
    state.channels[activeChIdx()].amp = parseFloat(ampSlider.value);
    syncUI();
  });

  dutySlider.addEventListener('input', () => {
    state.channels[activeChIdx()].duty = parseInt(dutySlider.value, 10);
    syncUI();
  });

  phaseSlider.addEventListener('input', () => {
    state.channels[activeChIdx()].phase = parseInt(phaseSlider.value, 10);
    syncUI();
  });

  dcSlider.addEventListener('input', () => {
    state.channels[activeChIdx()].dc = parseFloat(dcSlider.value);
    syncUI();
  });

  // Time & Trigger controls
  tDivDown.addEventListener('click', () => {
    state.tDivIdx = Math.max(0, state.tDivIdx - 1);
    historyFrames = [];
    syncUI();
  });

  tDivUp.addEventListener('click', () => {
    state.tDivIdx = Math.min(T_DIVS.length - 1, state.tDivIdx + 1);
    historyFrames = [];
    syncUI();
  });

  hPosSlider.addEventListener('input', () => {
    state.horizPos = parseFloat(hPosSlider.value);
    syncUI();
  });

  document.querySelectorAll('.tsrc-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trigSource = Number(btn.dataset.tsrc);
      syncUI();
    });
  });

  document.querySelectorAll('.tslope-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trigSlope = btn.dataset.tslope;
      syncUI();
    });
  });

  document.querySelectorAll('.tmode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trigMode = btn.dataset.tmode;
      syncUI();
    });
  });

  tLvlSlider.addEventListener('input', () => {
    state.trigLevel = parseFloat(tLvlSlider.value);
    syncUI();
  });

  trig50Btn.addEventListener('click', () => {
    const meas = state.trigSource === 0 ? lastCapture.meas1 : lastCapture.meas2;
    const mid = (meas.max + meas.min) * 0.5;
    state.trigLevel = isFinite(mid) ? Math.round(mid * 20) / 20 : 0;
    syncUI();
    showToast('Trigger set to 50% midpoint');
  });

  // Math & Options controls
  mathSelect.addEventListener('change', () => {
    state.mathMode = mathSelect.value;
    syncUI();
  });

  persSlider.addEventListener('input', () => {
    state.persistence = parseInt(persSlider.value, 10);
    if (state.persistence === 0) historyFrames = [];
    syncUI();
  });

  noiseSlider.addEventListener('input', () => {
    state.noiseLevel = parseInt(noiseSlider.value, 10);
    syncUI();
  });

  gridSlider.addEventListener('input', () => {
    state.gridOpacity = parseInt(gridSlider.value, 10);
    syncUI();
  });

  glowToggle.addEventListener('change', () => {
    state.glow = glowToggle.checked;
  });

  driftToggle.addEventListener('change', () => {
    state.phaseDrift = driftToggle.checked;
  });

  resetPosBtn.addEventListener('click', () => {
    state.channels[0].vPos = 0;
    state.channels[1].vPos = 0;
    state.horizPos = 0;
    state.trigLevel = 0;
    historyFrames = [];
    syncUI();
  });

  // --- Keyboard Shortcuts ---
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      runBtn.click();
    } else if (e.key === 'a' || e.key === 'A') {
      autoSet();
    } else if (e.key === 's' || e.key === 'S') {
      singleBtn.click();
    } else if (e.key === 'c' || e.key === 'C') {
      cursorBtn.click();
    } else if (e.key === 't' || e.key === 'T') {
      themeBtn.click();
    } else if (e.key === '1') {
      state.channels[0].enabled = !state.channels[0].enabled;
      syncUI();
    } else if (e.key === '2') {
      state.channels[1].enabled = !state.channels[1].enabled;
      syncUI();
    }
  });

  // --- Main Real-Time Loop ---
  let simTime = 0;
  let lastFrameTs = performance.now();

  function frame(now) {
    const dtReal = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
    lastFrameTs = now;

    if (state.running || state.singleArmed) {
      simTime += dtReal;
      const micData =
        state.channels[0].wave === 'mic' || state.channels[1].wave === 'mic'
          ? AudioMod.readMic()
          : null;

      const res = acquire(state, simTime, micData);
      state.triggered = res.didTrigger;

      if (res.updated) {
        lastCapture = res.capture;

        if (state.persistence > 0) {
          historyFrames.push({
            ch1: lastCapture.ch1,
            ch2: lastCapture.ch2,
            math: lastCapture.math
          });
          const maxKeep = Math.max(1, Math.round((state.persistence / 90) * MAX_HISTORY));
          while (historyFrames.length > maxKeep) historyFrames.shift();
        } else {
          historyFrames = [];
        }

        if (res.didTrigger && state.singleArmed) {
          state.singleArmed = false;
          state.running = false;
          syncUI();
        }
      }
      updateStatusBadge();
    }

    renderer.render(state, lastCapture, historyFrames, dragging);
    updateMeasurements(now);
    requestAnimationFrame(frame);
  }

  // --- Bootstrap ---
  let savedTheme = 'dark';
  try {
    savedTheme = localStorage.getItem('dso2000_theme') || 'dark';
  } catch (_) {
    // Ignore storage errors
  }
  applyTheme(savedTheme);

  const ro = new ResizeObserver(() => {
    renderer.resize();
    renderer.render(state, lastCapture, historyFrames, dragging);
  });
  ro.observe(canvasWrap);

  renderer.resize();
  syncUI();
  requestAnimationFrame(frame);
})();
