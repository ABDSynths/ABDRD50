# Roadmap — ABDRD50

| Fase | Alcance | Estado | Evidencia / DoD |
| :--- | :--- | :--- | :--- |
| **Fase 0 — Auditoría & Motor LA** | Auditoría ROM `IC30/IC29` + `Roland_D50.abdbank` + `PND50-00.syx`, contrato CDD v2.0 y adaptador `PluginWrapper` C++20 | **COMPLETADA** | [rom_d50_audit.md](file:///D:/desarrollos/ABDSynths/ABDRD50/rom_d50_audit.md), `cli.mjs --check` OK, `D50PluginAdapterTests` `1/1` PASS (`0` RT allocs) |
| **Fase 1 — Dual-Host WebUI & WASM** | Upgrade `La50EnginePanel.js` en `ABDShared`, WebUI `UnitKit v2` + `SynthNavBar` + `UnifiedBankModal`, I18n ES/EN, `abdrd50_dsp.wasm` y Vitest | **COMPLETADA** | `ABDShared` `7/7` PASS, `ABDRD50` Vitest `5/5` ficheros (`14/14` tests) PASS, `vite build` OK |
| **Fase 2 — Binarios Nativos & Certificación** | `build-dry/Release/` (`CLAP`, `VST3`, `VST2`, `Standalone`), `verify_embedded_bundle.mjs`, `security_scan.mjs`, `dumpbin`, `ABDAudioLab_Cli` | **COMPLETADA** | Ver [Acta_T7.5.md](file:///D:/desarrollos/ABDSynths/ABDRD50/docs/Acta_T7.5.md) |
| **Fase 3 — Track H (Hardware)** | Captura A/B contra Roland D-50 / D-550 físico con `ABDAudioLab` | **PENDIENTE** | Requiere hardware físico conectado en rig |
