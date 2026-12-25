#include "../Source/Plugin/D50PluginAdapter.h"
#include "D50MidiFxSmoke.h"

#include <cmath>
#include <cstdio>
#include <filesystem>
#include <string>
#include <vector>

int main()
{
    int passed = 0;
    int failed = 0;
    auto check = [&](bool cond, const char* msg) {
        if (cond) { ++passed; std::printf("[PASS] %s\n", msg); }
        else      { ++failed; std::printf("[FAIL] %s\n", msg); }
    };

    abd::d50::plugin::Abdrd50PluginEngine plugin;
    check(std::string(plugin.getEngineTypeId()) == "la50_synth", "typeId == la50_synth");
    check(std::string(plugin.getEngineDisplayName()) == "ABDRD50", "displayName == ABDRD50");
    check(plugin.getParamCount() == 343u, "paramCount == 343");
    check(plugin.getFactoryPresetCount() == 64, "factoryPresetCount == 64");
    check(std::string(plugin.getFactoryPresetName(0)) == "Fantasia", "preset 0 == Fantasia");

    plugin.prepare(48000.0, 256);

    const std::string bankPath = ABDRD50_TEST_BANK_PATH;
    if (std::filesystem::exists(bankPath)) {
        check(plugin.mountBankFromFile(bankPath) && plugin.isBankMounted(), "Mounts Roland_D50.abdbank (100 PCM waves)");
    } else {
        std::printf("[SKIP] Roland_D50.abdbank fixture not found at %s; skipping bank mount checks\n", bankPath.c_str());
    }

    plugin.loadFactoryPreset(0);
    plugin.noteOn(60, 0.9f, 0.0f);
    std::vector<float> bufL(256, 0.0f), bufR(256, 0.0f);
    double energy = 0.0;
    bool finite = true;
    for (int b = 0; b < 12; ++b)
    {
        (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
        for (int i = 0; i < 256; ++i)
        {
            if (!std::isfinite(bufL[i]) || !std::isfinite(bufR[i])) finite = false;
            energy += static_cast<double>(bufL[i]) * bufL[i] + static_cast<double>(bufR[i]) * bufR[i];
        }
    }
    check(finite && energy > 1.0e-5, "Renders finite non-silent stereo audio");

    const bool setOk = plugin.setParamByKey("u_p1_tvfCutoff", 77.0f);
    float cutoff = 0.0f;
    const bool getOk = plugin.getParamByKey("u_p1_tvfCutoff", cutoff);
    check(setOk && getOk && std::abs(cutoff - 77.0f) < 0.1f, "Flat param key maps to La50SoundEngine");

    float pv = 0.0f, ls = 0.0f, pwl = 0.0f;
    check(plugin.setParamByKey("u_pitchEnv_l1", 68.0f) && plugin.getParamByKey("u_pitchEnv_l1", pv) && std::abs(pv - 68.0f) < 0.1f, "PitchEnv L1 maps cleanly");
    check(plugin.setParamByKey("l_lfo2_sync", 2.0f) && plugin.getParamByKey("l_lfo2_sync", ls) && std::abs(ls - 2.0f) < 0.1f, "Lower LFO3 sync maps cleanly");
    check(plugin.setParamByKey("u_p2_pwLfoSelect", 4.0f) && plugin.getParamByKey("u_p2_pwLfoSelect", pwl) && std::abs(pwl - 4.0f) < 0.1f, "U-P2 PW LFO select maps cleanly");

    // 14-bit NRPN (param index 0..N: u_p1_tvfCutoff via NRPN or CC 74, plus incremental DT1 SysEx)
    const std::uint8_t cc74[3] = { 0xB0u, 74u, 64u };
    plugin.handleRawMidi(cc74, 3u);
    (void)plugin.getParamByKey("u_p1_tvfCutoff", cutoff);
    check(cutoff > 49.0f && cutoff < 52.0f, "CC 74 updates u_p1_tvfCutoff aseptically");

    const std::uint8_t dt1Cut[11] = { 0xF0u, 0x41u, 0x00u, 0x14u, 0x12u, 0x00u, 0x00u, 0x0Du, 0x55u, 0x1Eu, 0xF7u };
    plugin.handleRawMidi(dt1Cut, 11u);
    (void)plugin.getParamByKey("u_p1_tvfCutoff", cutoff);
    check(std::abs(cutoff - 85.0f) < 0.1f, "Incremental DT1 SysEx updates u_p1_tvfCutoff to 85");

    const auto* pCutSpec = ABDRD50::Registry::findParameterById("u_p1_tvfCutoff");
    if (pCutSpec) {
        const std::uint8_t nrpn[12] = {
            0xB0u, 99u, static_cast<std::uint8_t>((pCutSpec->index >> 7) & 0x7Fu),
            0xB0u, 98u, static_cast<std::uint8_t>(pCutSpec->index & 0x7Fu),
            0xB0u, 6u, 0x20u, 0xB0u, 38u, 0x00u
        };
        for (int k = 0; k < 4; ++k) plugin.handleRawMidi(nrpn + k * 3, 3u);
        (void)plugin.getParamByKey("u_p1_tvfCutoff", cutoff);
        check(cutoff > 24.0f && cutoff < 27.0f, "14-bit NRPN updates u_p1_tvfCutoff aseptically");
    }

    // partialMute <-> enabled sync
    (void)plugin.setParamByKey("u_p1_enabled", 0.0f);
    (void)plugin.setParamByKey("u_p2_enabled", 0.0f);
    float pm = 99.0f;
    (void)plugin.getParamByKey("u_partialMute", pm);
    check(std::abs(pm) < 0.1f, "u_p1_enabled & u_p2_enabled sync to u_partialMute == 0");
    (void)plugin.setParamByKey("u_p1_enabled", 1.0f);
    (void)plugin.setParamByKey("u_p2_enabled", 1.0f);

    const std::string stateJson = plugin.serializeStateJson();
    check(stateJson.find("la50_synth") != std::string::npos && plugin.deserializeStateJson(stateJson),
          "State JSON round-trip succeeds");

    const std::string rpcPresets = plugin.handleCustomBridgeCall("getFactoryPresets", "");
    check(rpcPresets.find("\"presets\":[{\"index\":0,") != std::string::npos
          && rpcPresets.find("\"name\":\"Fantasia\"") != std::string::npos, "RPC getFactoryPresets returns canonical preset list");
    const std::string rpcBank = plugin.handleCustomBridgeCall("getBankStatus", "");
    const std::string rpcTelemetry = plugin.handleCustomBridgeCall("getTelemetryJson", "");
    const std::string rpcState = plugin.handleCustomBridgeCall("getStateJson", "");
    const std::string rpcUnknown = plugin.handleCustomBridgeCall("noSuchMethod", "");
    float reverbBefore = 0.0f;
    (void)plugin.getParamByKey("reverbBalance", reverbBefore);
    const std::string rpcSetState = plugin.handleCustomBridgeCall("setStateJson", R"({"stateJson":"{\"reverbBalance\":55}"})");
    float reverbAfter = 0.0f;
    check(rpcSetState == "{\"ok\":true}" && plugin.getParamByKey("reverbBalance", reverbAfter)
          && std::abs(reverbAfter - 55.0f) < 0.5f, "RPC setStateJson applies state JSON");
    const std::string rpcGetParam = plugin.handleCustomBridgeCall("getParamByKey", R"({"key":"reverbBalance"})");
    check(rpcGetParam.find("\"ok\":true") != std::string::npos && rpcGetParam.find("\"value\":55") != std::string::npos,
          "RPC getParamByKey returns reverbBalance 55");
    (void)plugin.setParamByKey("reverbBalance", reverbBefore);
    check(rpcBank.find("\"presetCount\":64") != std::string::npos, "RPC getBankStatus reports presetCount 64");
    check(rpcTelemetry.find("\"peakL\":") != std::string::npos && rpcTelemetry.find("\"peakR\":") != std::string::npos,
          "RPC getTelemetryJson returns peak telemetry");
    check(rpcState.find("\"typeId\":\"la50_synth\"") != std::string::npos, "RPC getStateJson returns la50_synth state");
    check(rpcUnknown == "{\"ok\":false,\"error\":\"unknown_method\"}", "RPC unknown method returns canonical error");

    // Verify MidiChaseDelay produces delayed echo audio after noteOff
    plugin.allNotesOff();
    for (int b = 0; b < 8; ++b) (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
    (void)plugin.setParamByKey("chaseSwitch", 1.0f);
    (void)plugin.setParamByKey("chaseMode", 1.0f); // U-L
    (void)plugin.setParamByKey("chaseTime", 5.0f); // ~69 ms (~3312 samples @ 48 kHz)
    (void)plugin.setParamByKey("chaseLevel", 80.0f);
    plugin.noteOn(60, 0.9f, 0.0f);
    plugin.noteOff(60);
    double lateEnergy = 0.0;
    for (int b = 0; b < 24; ++b)
    {
        (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
        if (b >= 13)
        {
            for (int i = 0; i < 256; ++i)
                lateEnergy += static_cast<double>(bufL[i]) * bufL[i] + static_cast<double>(bufR[i]) * bufR[i];
        }
    }
    check(lateEnergy > 1.0e-5, "MidiChaseDelay schedules and renders delayed Lower echo");

    // Verify TVA Bias invariance across WG Coarse (BUG-1) and hard mute zeroing (BUG-3)
    auto measureRms = [&](float coarse, float biasPt, float biasLv, int note) {
        plugin.allNotesOff(); plugin.reset(); plugin.loadFactoryPreset(0);
        (void)plugin.setParamByKey("chaseSwitch", 0.0f); (void)plugin.setParamByKey("keyMode", 0.0f);
        (void)plugin.setParamByKey("reverbBalance", 0.0f); (void)plugin.setParamByKey("u_chorusBalance", 0.0f);
        (void)plugin.setParamByKey("u_lowEqGain", 0.0f); (void)plugin.setParamByKey("u_highEqGain", 0.0f);
        (void)plugin.setParamByKey("u_structure", 0.0f); (void)plugin.setParamByKey("u_partialMute", 1.0f);
        (void)plugin.setParamByKey("u_p1_tvfCutoff", 100.0f); (void)plugin.setParamByKey("u_p1_tvfKeyfollow", 3.0f);
        (void)plugin.setParamByKey("u_p1_tvaLevel", 100.0f); (void)plugin.setParamByKey("u_p1_tvaVeloRange", 50.0f);
        (void)plugin.setParamByKey("u_p1_tvaLfoDepth", 0.0f); (void)plugin.setParamByKey("u_p1_tvaAftertouch", 7.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_t0", 0.0f); (void)plugin.setParamByKey("u_p1_tvaEnv_l0", 100.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_l1", 100.0f); (void)plugin.setParamByKey("u_p1_tvaEnv_l2", 100.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_l3", 100.0f);
        (void)plugin.setParamByKey("u_p1_coarse", coarse); (void)plugin.setParamByKey("u_p1_tvaBiasPoint1", biasPt);
        (void)plugin.setParamByKey("u_p1_tvaBiasLevel1", biasLv);
        plugin.noteOn(note, 0.8f, 0.0f);
        double e = 0.0;
        for (int b = 0; b < 16; ++b) {
            (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
            if (b >= 6) for (int i = 0; i < 256; ++i) e += static_cast<double>(bufL[i]) * bufL[i];
        }
        return std::sqrt(e / (10.0 * 256.0));
    };
    const double rmsCrs36 = measureRms(36.0f, 40.0f, 3.0f, 60);
    const double rmsCrs24 = measureRms(24.0f, 40.0f, 3.0f, 60);
    const double rmsRatioDb = 20.0 * std::log10(std::max(1.0e-12, rmsCrs24) / std::max(1.0e-12, rmsCrs36));
    check(rmsCrs36 > 0.01 && std::abs(rmsRatioDb) < 0.5, "TVA Bias is invariant to WG Coarse pitch transpose (BUG-1)");
    const double rmsHardMute = measureRms(36.0f, 55.0f, 0.0f, 36);
    check(rmsHardMute == 0.0, "TVA Bias hard mute outputs exact zero (BUG-3)");

    // Verify Pitch Bend + Aftertouch Bend survive per-block host setTransportContext (BUG-5 + BUG-6)
    auto measureZcHz = [&](const std::uint8_t* midiMsg, std::size_t midiLen, float afterBendVal) {
        plugin.allNotesOff(); plugin.reset(); plugin.loadFactoryPreset(0);
        (void)plugin.setParamByKey("chaseSwitch", 0.0f); (void)plugin.setParamByKey("keyMode", 0.0f);
        (void)plugin.setParamByKey("reverbBalance", 0.0f); (void)plugin.setParamByKey("u_chorusBalance", 0.0f);
        (void)plugin.setParamByKey("u_structure", 0.0f); (void)plugin.setParamByKey("u_partialMute", 1.0f);
        (void)plugin.setParamByKey("u_p1_waveform", 0.0f); (void)plugin.setParamByKey("u_p1_pulseWidth", 0.0f);
        (void)plugin.setParamByKey("u_p1_tvfCutoff", 30.0f); (void)plugin.setParamByKey("u_p1_tvfResonance", 0.0f);
        (void)plugin.setParamByKey("u_p1_tvfEnvDepth", 0.0f); (void)plugin.setParamByKey("u_p1_coarse", 36.0f);
        (void)plugin.setParamByKey("u_p1_wgBendMode", 1.0f); (void)plugin.setParamByKey("bendRange", 7.0f);
        (void)plugin.setParamByKey("afterBend", afterBendVal);
        (void)plugin.setParamByKey("u_p1_tvaLevel", 100.0f); (void)plugin.setParamByKey("u_p1_tvaVeloRange", 50.0f);
        (void)plugin.setParamByKey("u_p1_tvaBiasLevel1", 12.0f); (void)plugin.setParamByKey("u_p1_tvaAftertouch", 7.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_t0", 0.0f); (void)plugin.setParamByKey("u_p1_tvaEnv_l0", 100.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_l1", 100.0f); (void)plugin.setParamByKey("u_p1_tvaEnv_l2", 100.0f);
        (void)plugin.setParamByKey("u_p1_tvaEnv_l3", 100.0f);
        plugin.noteOn(60, 0.8f, 0.0f);
        if (midiMsg && midiLen > 0) plugin.handleRawMidi(midiMsg, midiLen);
        int zc = 0; float prev = 0.0f;
        for (int b = 0; b < 24; ++b) {
            plugin.setTransportContext(abd::engines::EngineTransportContext { 120.0, 0.0f, 0.0f, 0.0f, 0.0f });
            (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
            if (b >= 8) for (int i = 0; i < 256; ++i) { if (prev <= 0.0f && bufL[i] > 0.0f) ++zc; prev = bufL[i]; }
        }
        return static_cast<double>(zc) * 48000.0 / (16.0 * 256.0);
    };
    const double hzBase = measureZcHz(nullptr, 0, 0.0f);
    const std::uint8_t pbMax[3] = { 0xE0u, 0x7Fu, 0x7Fu };
    const double hzPb = measureZcHz(pbMax, 3, 0.0f);
    const std::uint8_t atMax[2] = { 0xD0u, 0x7Fu };
    const double hzAt = measureZcHz(atMax, 2, 5.0f);
    check(hzPb > hzBase * 1.45 && hzPb < hzBase * 1.55, "Pitch Bend +7st survives host transport updates (BUG-5)");
    check(hzAt > hzBase * 1.30 && hzAt < hzBase * 1.37, "Aftertouch Bend +5st tracks Channel Pressure (BUG-6)");

    abd::d50::test::runMidiFxSmokeTests(check);

    std::printf("ABDRD50_DrySmoke: %d passed, %d failed\n", passed, failed);
    return failed == 0 ? 0 : 1;
}
