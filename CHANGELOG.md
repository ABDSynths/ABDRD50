# Changelog — ABDRD50

## [0.1.1] — 2026-12-28

### Added
- **Template del sintetizador (`b8cf43c`):** Adopción de `ABDRSynthTemplate.cmake`, versión del manifiesto como SSOT y README de Paso 0.
- **Baseline de audio dorada, Paso 0.1 (`2543570`):** Métricas de baseline capturadas (`Tests/fixtures/audio_baseline.json`).
- **Importador KoaBank (`cc3fd6d`):** Importador de `Roland D-50 KoaBankFile00003 (.bin)` y conversor local `.syx`.

### Fixed
- **Audit Remediation & Packaging**: Corrected `aboutDialog.repo` (`ajabadia/ABDRD50`), localized `Compare A/B` button across `setLocaleAll()`, seeded `_covers/Roland_D50.webp` in `WORKING FOLDER`, ignored `build_headless/` in `.gitignore`, and verified `pnpm test` (`59/59`) + full `build.bat`.
- **Alineación O7/O10/O11 (`352b7b8`):** WASM reconstruido y re-sellado tras alinear el typeId `la50_synth`, el manifiesto/CMake de RS760 y 36 `.syx` de JV880.

### Changed
- **Pin de versión del core (`dc4ef30`):** El manifiesto declara `workspace.abdSharedVersion` 1.0.0.

## [0.1.0] — 2026-12-20

### Added
- **ROM & Sidecar Audit (`rom_d50_audit.md`):** Validación byte-a-byte de `Roland_D50.abdbank` (`1,479,706` bytes, `100/100` ondas PCM @ `32,000 Hz`, `SNR = 79.02 dB` vs decodificación log-PCM de `IC30+IC29`) y `64/64` patches de `PND50-00.syx`.
- **Contratos & CDD v2.0 (`24` parámetros):** Registro de alias `abdrd50` / `abd-rd50` en `ABDShared/Contracts/roland_d50.json` (bloque vectorial `la50_vector`, `theme: "d50"`, direcciones DT1 byte-exactas) y `roland_d50_parameter_spec.json`; codegen verificado de `Source/State/parameters_schema.json` hacia `ParameterRegistry.gen.h` y `WebUI/src/contracts/registry.gen.js`.
- **Joystick Vectorial 2D Nuke (`TrajectoryStick2D`) & Tema Oficial `d50`:** Integración de `La50VectorView.js` en `La50EnginePanel.js` (`variant: 'nuke-orb'`, 3 capas `BALANCE`/`TVF`/`SPACE` + grabador + acceso `VEC` en `TopLcdBar`), nueva familia `d50` (`d50.css` / `d50-light.css`) en `ABDShared`, overlay DT1 parcial en vivo y montaje PCM `abd_wasm_mount_bank` en WASM.
- **Scripts de Suite:** `build.bat` y `start.bat` alineados con `ABDRMC303` / `ABDPro008`.
- **C++20 `PluginWrapper` Adapter (`Source/Plugin/`):** Adaptador RT-safe sobre `StandaloneLa50SoundEngine` con soporte MIDI (Pitch Bend, Mod Wheel CC#1, Channel Pressure, Sustain CC#64, DT1 SysEx `0x14`/`0x16`), `DiagnosticSignalProbe` y telemetría de voces activas.
- **Dual-Host WebUI (`WebUI/src/`):** Integración de `La50EnginePanel` (`UnitKit v2`), `SynthNavBar`, `TopLcdBar`, `UnifiedBankModal` Zero-Iframe, `LiveSysExInspector`, `PerformanceDeck`, `GrooveArpeggiatorModal`, `PianoRollModal`, `MpcPadModal`, `ChordModal`, `@abdsynths/midi-keyb` y encoder MIDI/SysEx DT1 guiado por contrato (`d50HardwareMidiOut.js`).
- **WASM & Suite QA (`Tests/`):** Módulo `abdrd50_dsp.wasm` + `d50Worklet.js`, batería Vitest (`suiteCompliance`, `i18n`, `accessibility`, `midiMapping`, `d50WasmParity`), CTest headless `D50PluginAdapterTests` y certificación `build-dry/Release/` (`CLAP`, `VST3`, `VST2`, `Standalone`).
