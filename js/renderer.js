/**
 * DSO-2000 High-DPI Canvas Renderer
 * Renders Y-T waveforms, X-Y Lissajous plots, FFT spectrum, persistence trails, and interactive cursors.
 */
window.DSO = window.DSO || {};

window.DSO.Renderer = (() => {
  const { V_DIVS, H_DIVS, V_GRID_DIVS, fmtVDiv, fmtFreq } = window.DSO.DSP;

  function getPalette() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    if (isLight) {
      return {
        isLight: true,
        screenBg: '#f8fafc',
        gridMajor: 'rgba(15, 23, 42, 0.24)',
        gridMinor: 'rgba(15, 23, 42, 0.10)',
        axisText: 'rgba(15, 23, 42, 0.72)',
        ch1: '#059669',
        ch1Glow: 'rgba(5, 150, 105, 0.25)',
        ch2: '#2563eb',
        ch2Glow: 'rgba(37, 99, 235, 0.25)',
        math: '#d97706',
        mathGlow: 'rgba(217, 119, 6, 0.25)',
        trig: '#dc2626',
        cursor: '#7c3aed',
        xyTrace: '#0284c7',
        fftFill: 'rgba(5, 150, 105, 0.14)',
        markerText: '#ffffff'
      };
    }
    return {
      isLight: false,
      screenBg: '#070e11',
      gridMajor: 'rgba(148, 210, 189, 0.24)',
      gridMinor: 'rgba(148, 210, 189, 0.10)',
      axisText: 'rgba(203, 213, 225, 0.72)',
      ch1: '#34d399',
      ch1Glow: 'rgba(52, 211, 153, 0.55)',
      ch2: '#38bdf8',
      ch2Glow: 'rgba(56, 189, 248, 0.50)',
      math: '#fbbf24',
      mathGlow: 'rgba(251, 191, 36, 0.45)',
      trig: '#f87171',
      cursor: '#c084fc',
      xyTrace: '#34d399',
      fftFill: 'rgba(52, 211, 153, 0.16)',
      markerText: '#070e11'
    };
  }

  function createRenderer(canvas, wrapEl) {
    const ctx = canvas.getContext('2d');
    let width = 640;
    let height = 360;
    let palette = getPalette();

    function refreshTheme() {
      palette = getPalette();
    }

    function resize() {
      const rect = wrapEl.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(240, rect.width);
      height = Math.max(200, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function vToY(volts, state, chIdx) {
      const ch = state.channels[chIdx];
      const vDiv = V_DIVS[ch.vDivIdx];
      const divs = volts / vDiv + ch.vPos;
      return height * 0.5 - (divs / (V_GRID_DIVS * 0.5)) * (height * 0.5);
    }

    function yToV(y, state, chIdx) {
      const ch = state.channels[chIdx];
      const vDiv = V_DIVS[ch.vDivIdx];
      const divs = ((height * 0.5 - y) / (height * 0.5)) * (V_GRID_DIVS * 0.5);
      return (divs - ch.vPos) * vDiv;
    }

    function drawGraticule(gridOpacity) {
      ctx.fillStyle = palette.screenBg;
      ctx.fillRect(0, 0, width, height);

      const dx = width / H_DIVS;
      const dy = height / V_GRID_DIVS;

      ctx.save();
      ctx.globalAlpha = gridOpacity / 100;
      ctx.lineWidth = 1;

      for (let i = 1; i < H_DIVS; i++) {
        const x = Math.round(i * dx) + 0.5;
        ctx.strokeStyle = i === H_DIVS / 2 ? palette.gridMajor : palette.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      for (let j = 1; j < V_GRID_DIVS; j++) {
        const y = Math.round(j * dy) + 0.5;
        ctx.strokeStyle = j === V_GRID_DIVS / 2 ? palette.gridMajor : palette.gridMinor;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Center axis subdivisions
      ctx.strokeStyle = palette.gridMajor;
      const midX = Math.round(width * 0.5) + 0.5;
      const midY = Math.round(height * 0.5) + 0.5;
      ctx.beginPath();
      for (let i = 0; i <= H_DIVS * 5; i++) {
        const x = (i / (H_DIVS * 5)) * width;
        ctx.moveTo(x, midY - 3);
        ctx.lineTo(x, midY + 3);
      }
      for (let j = 0; j <= V_GRID_DIVS * 5; j++) {
        const y = (j / (V_GRID_DIVS * 5)) * height;
        ctx.moveTo(midX - 3, y);
        ctx.lineTo(midX + 3, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    function strokeTrace(buf, state, chIdx, color, glowColor, alpha, lw) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      if (state.glow && alpha > 0.5) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = palette.isLight ? 4 : 8;
      }
      ctx.beginPath();
      const stepX = width / (buf.length - 1);
      for (let i = 0; i < buf.length; i++) {
        const x = i * stepX;
        const y = vToY(buf[i], state, chIdx);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawMarkerTag(x, y, label, bgColor, alignRight) {
      ctx.save();
      const w = 19;
      const h = 16;
      const clampedY = Math.max(h * 0.5 + 2, Math.min(height - h * 0.5 - 2, y));
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      if (alignRight) {
        ctx.moveTo(x - w, clampedY);
        ctx.lineTo(x - w + 5, clampedY - h * 0.5);
        ctx.lineTo(x, clampedY - h * 0.5);
        ctx.lineTo(x, clampedY + h * 0.5);
        ctx.lineTo(x - w + 5, clampedY + h * 0.5);
      } else {
        ctx.moveTo(x + w, clampedY);
        ctx.lineTo(x + w - 5, clampedY - h * 0.5);
        ctx.lineTo(x, clampedY - h * 0.5);
        ctx.lineTo(x, clampedY + h * 0.5);
        ctx.lineTo(x + w - 5, clampedY + h * 0.5);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = palette.markerText;
      ctx.font = 'bold 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, alignRight ? x - w * 0.42 : x + w * 0.42, clampedY + 0.5);
      ctx.restore();
    }

    function drawCursors(state) {
      if (state.cursorMode === 'off' || state.view !== 'yt') return;
      ctx.save();
      ctx.strokeStyle = palette.cursor;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 3]);
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = palette.cursor;

      if (state.cursorMode === 'time') {
        const x1 = state.cursors.t1 * width;
        const x2 = state.cursors.t2 * width;
        ctx.beginPath();
        ctx.moveTo(x1, 0); ctx.lineTo(x1, height);
        ctx.moveTo(x2, 0); ctx.lineTo(x2, height);
        ctx.stroke();
        ctx.fillText('T1', x1 + 4, height - 8);
        ctx.fillText('T2', x2 + 4, height - 8);
      } else if (state.cursorMode === 'volt') {
        const y1 = state.cursors.v1 * height;
        const y2 = state.cursors.v2 * height;
        ctx.beginPath();
        ctx.moveTo(0, y1); ctx.lineTo(width, y1);
        ctx.moveTo(0, y2); ctx.lineTo(width, y2);
        ctx.stroke();
        ctx.fillText('V1', width - 40, y1 - 5);
        ctx.fillText('V2', width - 40, y2 - 5);
      }
      ctx.restore();
    }

    function drawYT(state, capture, history, dragging) {
      drawGraticule(state.gridOpacity);

      // Persistence trails
      const histLen = history.length;
      if (state.persistence > 0 && histLen > 1) {
        for (let h = 0; h < histLen - 1; h++) {
          const frac = (h + 1) / histLen;
          const alpha = frac * frac * (state.persistence / 100) * 0.48;
          const f = history[h];
          if (state.channels[1].enabled) strokeTrace(f.ch2, state, 1, palette.ch2, palette.ch2Glow, alpha, 1.3);
          if (state.channels[0].enabled) strokeTrace(f.ch1, state, 0, palette.ch1, palette.ch1Glow, alpha, 1.3);
          if (state.mathMode !== 'off') strokeTrace(f.math, state, 0, palette.math, palette.mathGlow, alpha, 1.2);
        }
      }

      // Live traces
      if (state.channels[1].enabled) strokeTrace(capture.ch2, state, 1, palette.ch2, palette.ch2Glow, 1, 1.9);
      if (state.channels[0].enabled) strokeTrace(capture.ch1, state, 0, palette.ch1, palette.ch1Glow, 1, 2.05);
      if (state.mathMode !== 'off') strokeTrace(capture.math, state, 0, palette.math, palette.mathGlow, 0.95, 1.65);

      // Trigger level line & marker
      const trigY = vToY(state.trigLevel, state, state.trigSource);
      ctx.save();
      ctx.strokeStyle = palette.trig;
      ctx.globalAlpha = dragging === 'trig' ? 0.85 : 0.35;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, trigY);
      ctx.lineTo(width, trigY);
      ctx.stroke();
      ctx.restore();
      drawMarkerTag(width, trigY, 'T', palette.trig, true);

      // Top trigger time position triangle
      const trigX = (0.5 + state.horizPos / H_DIVS) * width;
      ctx.save();
      ctx.fillStyle = palette.trig;
      ctx.beginPath();
      ctx.moveTo(trigX, 8);
      ctx.lineTo(trigX - 5, 0);
      ctx.lineTo(trigX + 5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Left edge ground tags
      if (state.channels[1].enabled) drawMarkerTag(0, vToY(0, state, 1), '2', palette.ch2, false);
      if (state.channels[0].enabled) drawMarkerTag(0, vToY(0, state, 0), '1', palette.ch1, false);

      drawCursors(state);

      // Top-left scale HUD
      ctx.save();
      ctx.font = '11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'top';
      let ox = 26;
      state.channels.forEach((ch, idx) => {
        if (!ch.enabled) return;
        ctx.fillStyle = idx === 0 ? palette.ch1 : palette.ch2;
        const inv = ch.invert ? ' INV' : '';
        const lbl = `CH${idx + 1} ${fmtVDiv(V_DIVS[ch.vDivIdx], ch.probe)} ${ch.coupling}${inv}`;
        ctx.fillText(lbl, ox, 8);
        ox += ctx.measureText(lbl).width + 14;
      });
      if (state.mathMode !== 'off') {
        ctx.fillStyle = palette.math;
        const map = { add: 'CH1+CH2', sub: 'CH1−CH2', mul: 'CH1×CH2' };
        ctx.fillText(`MATH ${map[state.mathMode]}`, ox, 8);
      }
      ctx.restore();
    }

    function drawXY(state, capture, history) {
      drawGraticule(state.gridOpacity);

      const plot = (c1, c2, alpha, lw) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = palette.xyTrace;
        ctx.lineWidth = lw;
        if (state.glow && alpha > 0.5) {
          ctx.shadowColor = palette.ch1Glow;
          ctx.shadowBlur = palette.isLight ? 5 : 10;
        }
        const vDiv1 = V_DIVS[state.channels[0].vDivIdx];
        const vDiv2 = V_DIVS[state.channels[1].vDivIdx];
        const radius = Math.min(width, height) * 0.44;
        const cx = width * 0.5;
        const cy = height * 0.5;

        ctx.beginPath();
        for (let i = 0; i < c1.length; i++) {
          const x = cx + ((c1[i] / vDiv1 + state.channels[0].vPos) / 4) * radius;
          const y = cy - ((c2[i] / vDiv2 + state.channels[1].vPos) / 4) * radius;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      const histLen = history.length;
      if (state.persistence > 0 && histLen > 1) {
        for (let h = 0; h < histLen - 1; h++) {
          const frac = (h + 1) / histLen;
          const alpha = frac * frac * (state.persistence / 100) * 0.5;
          plot(history[h].ch1, history[h].ch2, alpha, 1.3);
        }
      }
      plot(capture.ch1, capture.ch2, 1, 2.0);

      ctx.save();
      ctx.fillStyle = palette.axisText;
      ctx.font = '11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(
        `X-Y LISSAJOUS  |  X: CH1 (${fmtVDiv(V_DIVS[state.channels[0].vDivIdx], state.channels[0].probe)})  Y: CH2 (${fmtVDiv(V_DIVS[state.channels[1].vDivIdx], state.channels[1].probe)})`,
        12,
        18
      );
      ctx.restore();
    }

    function drawFFT(state, capture) {
      drawGraticule(state.gridOpacity);

      const fft = capture.fft;
      const bins = fft.length;
      const nyquist = capture.sampleRate * 0.5;
      const maxFreq = Math.min(nyquist, Math.max(5000, state.channels[0].freq * 8));
      const maxBin = Math.min(bins - 1, Math.max(32, Math.floor((maxFreq / nyquist) * bins)));

      const padTop = 26;
      const padBot = 24;
      const padLeft = 42;
      const padRight = 14;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBot;
      const dbToY = (db) => padTop + ((20 - db) / 100) * plotH;

      ctx.save();
      ctx.beginPath();
      let peakBin = 1;
      let peakDb = -999;

      for (let i = 0; i <= maxBin; i++) {
        const x = padLeft + (i / maxBin) * plotW;
        const y = dbToY(fft[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        if (i >= 1 && fft[i] > peakDb) {
          peakDb = fft[i];
          peakBin = i;
        }
      }

      ctx.strokeStyle = palette.ch1;
      ctx.lineWidth = 1.9;
      if (state.glow) {
        ctx.shadowColor = palette.ch1Glow;
        ctx.shadowBlur = palette.isLight ? 4 : 8;
      }
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.lineTo(padLeft + plotW, padTop + plotH);
      ctx.lineTo(padLeft, padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = palette.fftFill;
      ctx.fill();

      // Peak marker
      const peakFreq = (peakBin / bins) * nyquist;
      const px = padLeft + (peakBin / maxBin) * plotW;
      const py = dbToY(peakDb);
      ctx.fillStyle = palette.trig;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = palette.axisText;
      ctx.textAlign = 'left';
      ctx.fillText(`FFT SPECTRUM (Hann)  |  Peak: ${fmtFreq(peakFreq)} (${peakDb.toFixed(1)} dBV)`, padLeft, 16);

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const db of [0, -20, -40, -60, -80]) {
        ctx.fillText(`${db}dB`, padLeft - 6, dbToY(db));
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let k = 0; k <= 5; k++) {
        const f = (k / 5) * maxFreq;
        const x = padLeft + (k / 5) * plotW;
        ctx.fillText(f === 0 ? '0' : fmtFreq(f), x, height - padBot + 6);
      }
      ctx.restore();
    }

    function render(state, capture, history, dragging) {
      if (state.view === 'yt') drawYT(state, capture, history, dragging);
      else if (state.view === 'xy') drawXY(state, capture, history);
      else drawFFT(state, capture);
    }

    return {
      resize,
      refreshTheme,
      render,
      vToY,
      yToV,
      getSize: () => ({ width, height })
    };
  }

  return { createRenderer };
})();
