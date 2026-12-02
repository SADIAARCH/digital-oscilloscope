/**
 * DSO-2000 Web Audio Module
 * Handles live microphone capture and optional audio waveform monitor.
 */
window.DSO = window.DSO || {};

window.DSO.Audio = (() => {
  let micStream = null;
  let micCtx = null;
  let micAnalyser = null;
  let micBuffer = null;
  let micReady = false;

  let synthCtx = null;
  let synthOsc = null;
  let synthGain = null;
  let synthEnabled = false;

  async function enableMic() {
    if (micReady && micAnalyser) return { ok: true };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, reason: 'Microphone API unavailable in this browser' };
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      micCtx = new AudioCtx();
      const source = micCtx.createMediaStreamSource(micStream);
      micAnalyser = micCtx.createAnalyser();
      micAnalyser.fftSize = 4096;
      micBuffer = new Float32Array(micAnalyser.fftSize);
      source.connect(micAnalyser);
      micReady = true;
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'Microphone access denied or unavailable' };
    }
  }

  function readMic() {
    if (!micReady || !micAnalyser || !micBuffer) return null;
    micAnalyser.getFloatTimeDomainData(micBuffer);
    return { buffer: micBuffer, sampleRate: micCtx.sampleRate };
  }

  function syncSynth(ch1, isRunning) {
    if (!synthEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!synthCtx) {
      synthCtx = new AudioCtx();
      synthGain = synthCtx.createGain();
      synthGain.gain.value = 0.05;
      synthGain.connect(synthCtx.destination);
    }
    if (synthCtx.state === 'suspended') {
      synthCtx.resume();
    }
    if (!synthOsc) {
      synthOsc = synthCtx.createOscillator();
      synthOsc.connect(synthGain);
      synthOsc.start();
    }

    const oscMap = { sine: 'sine', square: 'square', triangle: 'triangle', sawtooth: 'sawtooth' };
    synthOsc.type = oscMap[ch1.wave] || 'sine';
    const clampedFreq = Math.min(4000, Math.max(40, ch1.freq));
    synthOsc.frequency.setTargetAtTime(clampedFreq, synthCtx.currentTime, 0.02);

    const active = ch1.enabled && isRunning && ch1.wave !== 'mic' && ch1.coupling !== 'GND';
    const gain = active ? Math.min(0.09, 0.02 + ch1.amp * 0.008) : 0;
    synthGain.gain.setTargetAtTime(gain, synthCtx.currentTime, 0.03);
  }

  function toggleSynth(ch1, isRunning) {
    synthEnabled = !synthEnabled;
    if (synthEnabled) {
      syncSynth(ch1, isRunning);
    } else if (synthGain && synthCtx) {
      synthGain.gain.setTargetAtTime(0, synthCtx.currentTime, 0.02);
    }
    return synthEnabled;
  }

  function isSynthEnabled() {
    return synthEnabled;
  }

  return {
    enableMic,
    readMic,
    syncSynth,
    toggleSynth,
    isSynthEnabled
  };
})();
