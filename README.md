# ABDRD50 — Roland D-50 / D-550 Linear Arithmetic Synthesizer

**Version:** `0.1.0` | **Plugin ID:** `com.abdsynths.abdrd50` | **Engine:** `la50_synth` (`ABDShared::LinearArithmetic`)

`ABDRD50` es la implementación Dual-Host Zero-Fork del sintetizador **Roland D-50 / D-550** dentro de la suite **ABDSynths**:

- **0% JUCE:** Compilado sobre `ABDShared::PluginWrapper` (`CLAP`, `VST3`, `VST2`, `Standalone` con `miniaudio` + `libremidi` + `CHOC`) y `WasmWrapper` (`abdrd50_dsp.wasm`).
- **Motor DSP C++20:** Reutiliza `ABDShared::engines::StandaloneLa50SoundEngine` (`16` voces duales Upper/Lower, 4 parciales por voz con síntesis PolyBLEP + reproducción PCM de `100` ondas de `Roland_D50.abdbank`, filtro TVF, EQ paramétrica y Chorus/Reverb LA-32), con 64 presets de fábrica (`Fantasia`..`PCM E-Piano`) y soporte nativo DT1/RQ1 `.syx` de 448 bytes.
- **WebUI Dual-Host `UnitKit v2`:** Reutiliza `La50EnginePanel`, `createStandaloneSynthShell`, `SynthNavBar`, `TopLcdBar`, `createBlockDrawer`, `UnifiedBankModal` (CAS + `openWorkspaceBackupModal`), `THEME_FAMILIES` L/D (`13` familias), `I18n` 2 capas ES/EN, `HistoryManager` (`50` pasos + `Compare A/B`), `PerformanceDeck`, `LiveSysExInspector`, `GrooveArpeggiatorModal`, `PianoRollModal`, `MpcPadModal`, `ChordModal` y teclado `@abdsynths/midi-keyb`.

## Comandos Rápidos

```powershell
# Compilar módulo WASM
cmd /c wasm\build_wasm.bat

# Tests WebUI / Compliance / I18n / MIDI / WASM Parity
npx vitest run
npx vite build

# Tests headless C++20 (0 heap allocations RT)
cmake -S . -B build_headless
cmake --build build_headless --config Release --target D50PluginAdapterTests --parallel
ctest --test-dir build_headless -C Release --output-on-failure

# Pipeline completo (WebUI + WASM + CLAP/VST3/VST2/Standalone)
.\build.bat nopause
```

## Paso 0 — SDKs y Bancos (`WORKING FOLDER`)

1. En un clon limpio de `ABDShared`, poblar los 7 SDKs fijados:
   ```bash
   node ../ABDShared/Scripts/ci/bootstrap_ci_workspace.mjs --skip-workspace
   ```
2. Hidratar bancos en `WORKING FOLDER`:
   ```bash
   node ../ABDShared/Scripts/abd-tools.mjs banks:hydrate --product abdrd50
   ```
