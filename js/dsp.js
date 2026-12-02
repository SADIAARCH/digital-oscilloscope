/**
 * DSO-2000 Digital Signal Processing & Measurement Engine
 * Handles waveform synthesis, edge triggering, Radix-2 FFT, and automated measurements.
 */
window.DSO = window.DSO || {};

window.DSO.DSP = (() => {
  const V_DIVS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
  const T_DIVS = [
    20e-6, 50e-6, 100e-6, 200e-6, 500e-6,
    1e-3, 2e-3, 5e-3, 10e-3, 20e-3, 50e-3
  ];
  const H_DIVS = 10;
  const V_GRID_DIVS = 8;
  const SAMPLES = 1024;

  function fmtTimeDiv(sec) {
    if (sec < 1e-3) return `${Math.round(sec * 1e6)}µs`;
    if (sec < 1) return `${+(sec * 1e3).toFixed(1)}ms`;
    return `${+sec.toFixed(2)}s`;
  }

  function fmtTime(sec) {
    const a = Math.abs(sec);
    if (a < 1e-6) return `${(sec * 1e9).toFixed(0)}ns`;
    if (a < 1e-3) return `${(sec * 1e6).toFixed(1)}µs`;
    if (a < 1) return `${(sec * 1e3).toFixed(2)}ms`;
    return `${sec.toFixed(3)}s`;
  }

  function fmtFreq(hz) {
    if (!isFinite(hz) || hz <= 0) return '---';
    if (hz >= 1e6) return `${(hz / 1e6).toFixed(2)}MHz`;
    if (hz >= 1000) return `${(hz / 1000).toFixed(2)}kHz`;
    return `${hz.toFixed(1)}Hz`;
  }

  function fmtSampleRate(sr) {
    if (sr >= 1e6) return `${(sr / 1e6).toFixed(2)} MSa/s`;
    if (sr >= 1000) return `${(sr / 1000).toFixed(1)} kSa/s`;
    return `${Math.round(sr)} Sa/s`;
  }

  function fmtVDiv(v, probe = 1) {
    const eff = v * probe;
    if (eff < 1) return `${Math.round(eff * 1000)}mV/div`;
    return `${eff >= 10 ? eff.toFixed(0) : eff.toFixed(1)}V/div`;
  }

  function ecgSample(u) {
    const g = (c, w, a) => a * Math.exp(-Math.pow((u - c) / w, 2));
    return (
      g(0.18, 0.032, 0.14) +
      g(0.32, 0.011, -0.16) +
      g(0.355, 0.013, 1.00) +
      g(0.39, 0.012, -0.26) +
      g(0.58, 0.055, 0.28)
    );
  }

  function sampleChannel(ch, t, driftRad, noiseLevel) {
    const w = 2 * Math.PI * ch.freq * t + (ch.phase * Math.PI) / 180 + driftRad;
    const u = ((w / (2 * Math.PI)) % 1 + 1) % 1;
    let val = 0;

    switch (ch.wave) {
      case 'sine':
        val = Math.sin(w);
        break;
      case 'square':
        val = Math.sin(w) >= 0 ? 1 : -1;
        break;
      case 'triangle':
        val = 1 - 4 * Math.abs(Math.round(u - 0.25) - (u - 0.25));
        break;
      case 'sawtooth':
        val = 2 * u - 1;
        break;
      case 'pulse':
        val = u < (ch.duty / 100) ? 1 : -1;
        break;
      case 'am': {
        const modFreq = Math.max(10, ch.freq * 0.12);
        const env = 0.55 + 0.45 * Math.sin(2 * Math.PI * modFreq * t);
        val = env * Math.sin(w);
        break;
      }
      case 'fm': {
        const modFreq = Math.max(10, ch.freq * 0.15);
        val = Math.sin(w + 3.2 * Math.sin(2 * Math.PI * modFreq * t));
        break;
      }
      case 'ecg':
        val = ecgSample(u) * 1.15 - 0.1;
        break;
      case 'noise':
        val = Math.random() * 2 - 1;
        break;
      default:
        val = Math.sin(w);
    }

    let v = val * ch.amp + ch.dc;
    if (noiseLevel > 0 && ch.wave !== 'noise') {
      const n = (Math.random() + Math.random() - 1) * (noiseLevel / 100) * Math.max(ch.amp, 0.5);
      v += n;
    }
    return ch.invert ? -v : v;
  }

  /**
   * Radix-2 Cooley-Tukey FFT with Hann windowing. Outputs dBV magnitude array (length N/2).
   */
  function computeFFT(signal, outDb) {
    const N = signal.length;
    const re = new Float32Array(N);
    const im = new Float32Array(N);

    let mean = 0;
    for (let i = 0; i < N; i++) mean += signal[i];
    mean /= N;

    for (let i = 0; i < N; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      re[i] = (signal[i] - mean) * w;
    }

    // Bit-reversal
    let j = 0;
    for (let i = 1; i < N; i++) {
      let bit = N >> 1;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
      }
    }

    // Butterflies
    for (let len = 2; len <= N; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wlenR = Math.cos(ang);
      const wlenI = Math.sin(ang);
      for (let i = 0; i < N; i += len) {
        let wR = 1;
        let wI = 0;
        const half = len >> 1;
        for (let k = 0; k < half; k++) {
          const uR = re[i + k];
          const uI = im[i + k];
          const vR = re[i + k + half] * wR - im[i + k + half] * wI;
          const vI = re[i + k + half] * wI + im[i + k + half] * wR;
          re[i + k] = uR + vR;
          im[i + k] = uI + vI;
          re[i + k + half] = uR - vR;
          im[i + k + half] = uI - vI;
          const nextWR = wR * wlenR - wI * wlenI;
          wI = wR * wlenI + wI * wlenR;
          wR = nextWR;
        }
      }
    }

    const halfN = N >> 1;
    for (let i = 0; i < halfN; i++) {
      const mag = (2 * Math.hypot(re[i], im[i])) / (N * 0.5);
      const db = 20 * Math.log10(Math.max(mag, 1e-4));
      outDb[i] = Math.max(-80, Math.min(20, db));
    }
  }

  /**
   * Computes Vpp, Vrms, Vmax, Vmin, Mean, Frequency, and Duty Cycle directly from samples.
   */
  function measureSignal(buf, dt) {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let sq = 0;
    const n = buf.length;

    for (let i = 0; i < n; i++) {
      const v = buf[i];
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      sq += v * v;
    }

    const mean = sum / n;
    const vpp = max - min;
    const vrms = Math.sqrt(sq / n);
    let freq = 0;
    let duty = 0;

    if (vpp > 0.05) {
      const mid = (max + min) * 0.5;
      const hyst = vpp * 0.12;
      let aboveCount = 0;
      for (let i = 0; i < n; i++) {
        if (buf[i] >= mid) aboveCount++;
      }
      duty = (aboveCount / n) * 100;

      let armed = buf[0] < mid - hyst;
      let firstIdx = -1;
      let lastIdx = -1;
      let crossings = 0;

      for (let i = 1; i < n; i++) {
        if (!armed && buf[i] < mid - hyst) {
          armed = true;
        } else if (armed && buf[i - 1] < mid && buf[i] >= mid) {
          const frac = (mid - buf[i - 1]) / (buf[i] - buf[i - 1] + 1e-12);
          const idx = i - 1 + frac;
          if (firstIdx < 0) firstIdx = idx;
          lastIdx = idx;
          crossings++;
          armed = false;
        }
      }

      if (crossings >= 2 && lastIdx > firstIdx) {
        const avgPeriodSamples = (lastIdx - firstIdx) / (crossings - 1);
        freq = 1 / (avgPeriodSamples * dt);
      }
    }

    return { vpp, vrms, min, max, mean, freq, duty };
  }

  /**
   * Captures a full triggered (or auto free-running) acquisition frame.
   */
  function acquire(state, simTime, micData) {
    const tSpan = T_DIVS[state.tDivIdx] * H_DIVS;
    const dt = tSpan / SAMPLES;
    const sampleRate = 1 / dt;

    const rawLen = SAMPLES * 3;
    const rawCh = [new Float32Array(rawLen), new Float32Array(rawLen)];
    const driftRad = state.phaseDrift ? simTime * 1.4 : 0;

    for (let c = 0; c < 2; c++) {
      const ch = state.channels[c];
      const arr = rawCh[c];
      if (ch.coupling === 'GND') {
        arr.fill(0);
        continue;
      }

      if (ch.wave === 'mic' && micData && micData.buffer) {
        const micRate = micData.sampleRate;
        const micBuf = micData.buffer;
        const gain = ch.amp * 2.5 * (ch.invert ? -1 : 1);
        for (let i = 0; i < rawLen; i++) {
          const micIdx = Math.floor(i * dt * micRate) % micBuf.length;
          arr[i] = micBuf[micIdx] * gain + ch.dc;
        }
      } else {
        const dRad = c === 1 ? driftRad : 0;
        for (let i = 0; i < rawLen; i++) {
          arr[i] = sampleChannel(ch, simTime + i * dt, dRad, state.noiseLevel);
        }
      }

      if (ch.coupling === 'AC') {
        let sum = 0;
        for (let i = 0; i < rawLen; i++) sum += arr[i];
        const mean = sum / rawLen;
        for (let i = 0; i < rawLen; i++) arr[i] -= mean;
      }
    }

    // Sub-sample interpolated edge trigger search in middle third
    const trigBuf = rawCh[state.trigSource];
    const lvl = state.trigLevel;
    const rising = state.trigSlope === 'rising';
    let trigIdx = -1;

    for (let i = SAMPLES; i < SAMPLES * 2; i++) {
      const a = trigBuf[i - 1];
      const b = trigBuf[i];
      if (rising ? (a < lvl && b >= lvl) : (a > lvl && b <= lvl)) {
        const frac = (lvl - a) / (b - a + 1e-12);
        trigIdx = i - 1 + Math.max(0, Math.min(1, frac));
        break;
      }
    }

    const didTrigger = trigIdx >= 0;
    if (!didTrigger && (state.trigMode === 'normal' || state.singleArmed)) {
      return { didTrigger: false, updated: false };
    }

    const anchor = didTrigger ? trigIdx : SAMPLES * 1.5;
    const centerOffset = SAMPLES * 0.5 + state.horizPos * (SAMPLES / H_DIVS);
    const startF = anchor - centerOffset;

    const ch1 = new Float32Array(SAMPLES);
    const ch2 = new Float32Array(SAMPLES);
    const math = new Float32Array(SAMPLES);

    for (let i = 0; i < SAMPLES; i++) {
      const pos = startF + i;
      const idx0 = Math.max(0, Math.min(rawLen - 2, Math.floor(pos)));
      const f = Math.max(0, Math.min(1, pos - idx0));
      const v1 = rawCh[0][idx0] * (1 - f) + rawCh[0][idx0 + 1] * f;
      const v2 = rawCh[1][idx0] * (1 - f) + rawCh[1][idx0 + 1] * f;
      ch1[i] = v1;
      ch2[i] = v2;
      if (state.mathMode === 'add') math[i] = v1 + v2;
      else if (state.mathMode === 'sub') math[i] = v1 - v2;
      else if (state.mathMode === 'mul') math[i] = v1 * v2;
    }

    const fft = new Float32Array(SAMPLES / 2);
    if (state.view === 'fft') {
      computeFFT(state.channels[0].enabled ? ch1 : ch2, fft);
    }

    return {
      didTrigger,
      updated: true,
      capture: {
        ch1,
        ch2,
        math,
        fft,
        dt,
        sampleRate,
        meas1: measureSignal(ch1, dt),
        meas2: measureSignal(ch2, dt)
      }
    };
  }

  return {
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
    measureSignal,
    acquire
  };
})();
