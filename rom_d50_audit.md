# Auditoría ROM y Banco: Roland D-50 / D-550 (`ABDRD50` / `la50_synth`)

> **Estado:** análisis **solo lectura** sobre `_RESOURCES/roms/` y `_RESOURCES/roland/D-50/`.
> No se copian binarios propietarios de Roland al repositorio.
> **Fecha:** 2026-12-20.

---

## 1. Inventario de ROMs Verificadas (`_RESOURCES/roms/`)

| Archivo | Tamaño en disco | Tamaño plegado | CRC32 (plegado) | Referencia |
|---|---:|---:|---|---|
| `Roland-D50-PCM-ROM-A-IC30.bin` | `524,288` B | `262,144` B | `1461C0FB` | `TC532000P-7469` (IC30, 128K words inferiores) |
| `Roland-D50-PCM-ROM-B-IC29.bin` | `524,288` B | `262,144` B | `E50599BF` | `TC532000P-7470` (IC29, 128K words superiores) |
| `Roland D-50 V2.22.bin` | `65,536` B | `65,536` B | `E92C69F9` | Program EPROM v2.22 |
| `D50 - v.2.10 - IC22 - 27C512.bin` | `65,536` B | `65,536` B | `D1387C54` | Program EPROM v2.10 (IC22) |

---

## 2. Verificación de Tablas PCM, Ley de Pitch y `Roland_D50.abdbank`

1. **Tabla de nombres PCM en EPROM (`0xFC00..0xFE57`):**
   - `100` entradas de 6 caracteres ASCII (`Marmba`, `Vibes `, `Xylo1 `, ..., `Loop24`), idénticas byte a byte entre `v2.22` y `v2.10`.
   - **`0` diferencias** de nombres frente a `wavePool[0..99]` de `ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank` (`1,479,706` B, `bankId: "roland_d50"`).
2. **Estructura de `Roland_D50.abdbank`:**
   - `100/100` ondas PCM a `32,000 Hz` (`47` `oneshot` + `53` `forward` loop).
   - `0` longitudes o límites de bucle (`loopStartFrame` / `loopEndFrame`) fuera de rango respecto al número de frames de cada `.wav`.
   - Decodificación log-PCM directa de `IC30 + IC29` en `w_0001` (`Marmba`, 4096 muestras): `maxAbsDiff = 0.000058` (`~1.91 LSB16`), **`SNR = 79.02 dB`**.
3. **Ley de pitch hardware (`La50PcmPartial.cpp`):**
   - `kPcmPitchRefHz = 32000.0f / 128.0f = 250.0f` Hz (coincide con el escalado de la palabra de pitch LA32, 4 octavas por debajo del oscilador synth).
4. **Banco de fábrica (`PND50-00.syx`):**
   - `_RESOURCES/roland/D-50/banks docs/Roland D50/PND50-00.syx`: `64/64` patches decodificados (`Fantasia` .. `PCM E-Piano`), alineados con `ABDShared/Code/SynthEngines/LinearArithmetic/La50FactoryPresets.cpp`.
