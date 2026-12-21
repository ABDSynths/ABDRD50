# HANDOFF — ABDRD50 (v0.1.1)

> **Auditoría (2026-12-21):** Corregido `aboutDialog.repo`, localización de `Compare A/B`, portada `_covers/Roland_D50.webp` en `WORKING FOLDER`, `.gitignore` (`build_headless/`), `build.bat` completo.

## 1. Arquitectura Dual-Host Zero-Fork
- **Motor DSP compartido (`ABDShared`):** `ABDShared/Code/SynthEngines/LinearArithmetic/La50SoundEngine.{h,cpp}` envuelto por `ABDRD50/Source/Plugin/D50PluginAdapter.{h,cpp}` y `D50Plugin{Audio,Bootstrap,State,Rpc}.cpp`.
- **Panel UI compartido (`ABDShared`):** `ABDShared/Components/SynthEngines/LinearArithmetic/La50EnginePanel.js` (con `La50ToneView`, `La50EffectsView` y `La50VectorView` / `TrajectoryStick2D` `nuke-orb`) montado dentro de `createStandaloneSynthShell` con tema oficial `d50`, `displayBus` inyectado, `externalTelemetry: true`, `createBlockDrawer`, `TopLcdBar` y `SynthNavBar`.
- **WASM PCM & Scripts:** `abd_wasm_mount_bank` monta `Roland_D50.abdbank` (`100` ondas PCM) en el heap WASM; `build.bat` y `start.bat` siguen el estándar de la suite (`PORT=5355`).
- **Capa Aséptica:** `Source/State/parameters_schema.json` -> `Source/Generated/ParameterRegistry.gen.h` + `WebUI/src/contracts/registry.gen.js`, más `WebUI/src/bridge/d50HardwareMidiOut.js` guiado por `roland_d50.json`.

## 2. Mapa de Directorios
- `Source/Plugin/`: Adaptador `PluginWrapper` C++20 (`< 300` líneas/archivo).
- `WebUI/src/bridge/`: `d50Bridge.js`, `d50BridgeState.js`, `d50BridgeMidi.js`, `d50HardwareMidiOut.js`, `d50HardwareDiscovery.js`.
- `WebUI/src/ui/`: `navBarSetup.js`, `topLcdBar.js`, `drawerSetup.js`, `bankSetup.js`, `d50BankData.js`, `patchHistory.js`, `toolsModals.js`, `d50ToolsController.js`, `d50ChordModal.js`, `settingsWiring.js`, `keyboardMount.js`, `menuActions.js`, `standaloneSubscriptions.js`, `workspaceFlow.js`, `d50Randomize.js`.
- `WebUI/src/wasm/`: `d50Worklet.js` + `abdrd50_dsp.wasm` (`build_wasm.bat`).
- `Tests/`: `D50PluginAdapterTests.cpp`, `D50DrySmoke.cpp`, `suiteCompliance.test.js`, `i18n.test.js`, `accessibility.test.js`, `midiMapping.test.js`, `d50WasmParity.test.js`.

## 3. Verificación y Artefactos
- `build_headless/Release/D50PluginAdapterTests.exe` (`ctest`)
- `build-dry/Release/ABDRD50.exe`, `ABDRD50.vst3`, `ABDRD50.clap`, `ABDRD50.dll` (VST2), `ABDRD50_DrySmoke.exe`
- Auditoría ROM/Banco: [rom_d50_audit.md](file:///D:/desarrollos/ABDSynths/ABDRD50/rom_d50_audit.md)
- Acta de certificación: [Acta_T7.5.md](file:///D:/desarrollos/ABDSynths/ABDRD50/docs/Acta_T7.5.md)
