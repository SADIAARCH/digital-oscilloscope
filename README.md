# DSO-2000 — Digital Storage Oscilloscope

A zero-dependency, browser-based **Dual-Channel Digital Storage Oscilloscope (DSO)** built with vanilla HTML, CSS, and JavaScript. Designed to work straight out of the box locally or hosted on **GitHub Pages** with no build step required.

## Features

- **Dual Independent Channels (`CH1` & `CH2`) + Math Trace**
  - Authentic 1-2-5 vertical (`50 mV/div` to `10 V/div`) and horizontal (`20 µs/div` to `50 ms/div`) scales
  - `DC` / `AC` / `GND` coupling, `1×` / `10×` probe attenuation, and channel inversion (`INV`)
  - Real-time Math channel: `CH1 + CH2`, `CH1 − CH2`, and `CH1 × CH2`
- **Built-in Dual Function Generator + Live Mic**
  - Waveforms: Sine, Square, Triangle, Sawtooth, Pulse (variable PWM duty cycle), AM Carrier, FM Chirp, ECG Pulse, White Noise, and **Live Microphone** (via Web Audio API)
  - Adjustable frequency (`10 Hz`–`10 kHz`), amplitude, phase, DC bias, and injected noise
- **Real Sub-Sample Edge Triggering**
  - Trigger source (`CH1`/`CH2`), Rising/Falling edge slope, `Auto` / `Normal` / `Single-Shot` modes, `50%` midpoint trigger button, and horizontal pre/post-trigger positioning
- **Three Display Modes**
  - **Y-T**: Dual-trace time domain with configurable phosphor persistence and glow
  - **X-Y**: Real-time Lissajous figure plotter with optional phase drift
  - **FFT**: Radix-2 Cooley-Tukey FFT spectrum analyzer (Hann windowed) with automatic peak frequency & dBV readout
- **Interactive On-Screen Controls & Measurements**
  - Drag `T` (trigger level), `1`, and `2` (ground offset) markers along the canvas edges
  - Scroll over the display to zoom the timebase
  - Draggable **Time (`T1`/`T2`)** and **Voltage (`V1`/`V2`)** measurement cursors (`ΔT`, `1/ΔT`, `ΔV`)
  - Live automated readouts for `Vpp`, `Vrms`, `Freq`, `Duty %`, and sample rate
- **Lab Export & Usability**
  - Export captured waveform data as **CSV** (`oscilloscope-waveform.csv`)
  - Save current oscilloscope display as **PNG** (`oscilloscope-capture.png`)
  - Optional Web Audio monitor (`Sound`) to hear CH1
  - Dark Phosphor & Light Lab themes (saved in `localStorage`)

## Project Structure

```text
digital-oscilloscope/
├── index.html          # Main application layout
├── styles.css          # Dark & Light theme instrument UI styles
├── js/
│   ├── dsp.js          # Waveform synthesis, edge trigger, Radix-2 FFT & measurements
│   ├── audio.js        # Live microphone input & Web Audio synth monitor
│   ├── renderer.js     # High-DPI Canvas renderer (Y-T, X-Y, FFT, persistence, cursors)
│   └── app.js          # State management, UI bindings, CSV/PNG export & shortcuts
├── LICENSE
└── README.md
```

## Getting Started

### Run Locally
Just open `index.html` directly in any modern browser, or serve the folder with any static server:

```bash
# Using Python
python -m http.server 8000

# Or using Node.js
npx serve .
```

> **Note:** Live Microphone input requires a secure context (`https://` or `http://localhost`).

### Upload to GitHub & Deploy on GitHub Pages

1. Create a new repository on GitHub (for example, `digital-oscilloscope`).
2. Push this project folder from your terminal:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: DSO-2000 Digital Storage Oscilloscope"
   git branch -M main
   git remote add origin https://github.com/<your-username>/digital-oscilloscope.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
5. Your live oscilloscope will be published at `https://<your-username>.github.io/digital-oscilloscope/`.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Run / Stop acquisition |
| `A` | Auto-Set scales and trigger |
| `S` | Arm Single-Shot capture |
| `C` | Cycle Measurement Cursors (`Off` / `Time` / `Volt`) |
| `1` / `2` | Toggle CH1 / CH2 visibility |
| `T` | Toggle Dark / Light theme |

## License

MIT — see [LICENSE](LICENSE) for details.
