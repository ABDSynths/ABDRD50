#include "../Source/Plugin/D50PluginAdapter.h"
#include "DspEffects/adapters/RolandLa50FxAdapters.h"
#include "Testing/RtAllocationGuard.h"

#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

int main()
{
    int passed = 0;
    int failed = 0;
    auto check = [&](bool cond, const char* msg) {
        if (cond) { ++passed; std::printf("[PASS] %s\n", msg); }
        else      { ++failed; std::printf("[FAIL] %s\n", msg); }
    };

    abd::d50::plugin::Abdrd50PluginEngine plugin;
    plugin.prepare(48000.0, 256);

    const std::string bankPath = ABDRD50_TEST_BANK_PATH;
    if (std::filesystem::exists(bankPath)) {
        check(plugin.mountBankFromFile(bankPath) && plugin.isBankMounted(), "Mounts 100 PCM waves from Roland_D50.abdbank");
    } else {
        std::printf("[SKIP] Roland_D50.abdbank fixture not found at %s; skipping bank mount checks\n", bankPath.c_str());
    }

    const std::string badBase64 = plugin.handleCustomBridgeCall("mountBankFromMemory", "{\"dataBase64\":\"@@@\"}");
    check(badBase64.find("\"ok\":false") != std::string::npos && badBase64.find("invalid_base64") != std::string::npos,
          "RPC mountBankFromMemory rejects invalid base64 with clear error");
    const std::string emptyBase64 = plugin.handleCustomBridgeCall("mountBankFromMemory", "{\"dataBase64\":\"\"}");
    check(emptyBase64.find("invalid_base64") != std::string::npos, "RPC mountBankFromMemory rejects empty base64");
    const std::size_t maxB64Chars = ((abd::d50::plugin::Abdrd50PluginEngine::kMaxBankMemoryBytes + 2u) / 3u) * 4u;
    const std::string hugeB64(maxB64Chars + 4u, 'A');
    const std::string tooLarge = plugin.handleCustomBridgeCall("mountBankFromMemory",
        "{\"dataBase64\":\"" + hugeB64 + "\"}");
    check(tooLarge.find("\"ok\":false") != std::string::npos && tooLarge.find("bank_too_large") != std::string::npos,
          "RPC mountBankFromMemory rejects oversized bank payloads");

    // Multi-sample-rate & multi-block-size render stability (NaN/Inf-free)
    bool allFinite = true;
    for (const double sr : { 44100.0, 48000.0, 96000.0 })
    {
        for (const int bs : { 64, 256, 1024 })
        {
            plugin.prepare(sr, bs);
            plugin.loadFactoryPreset(0);
            plugin.noteOn(60, 0.9f, 0.0f);
            std::vector<float> tmpL(static_cast<std::size_t>(bs), 0.0f);
            std::vector<float> tmpR(static_cast<std::size_t>(bs), 0.0f);
            (void)plugin.renderBlock(tmpL.data(), tmpR.data(), bs);
            for (int i = 0; i < bs; ++i)
            {
                if (!std::isfinite(tmpL[static_cast<std::size_t>(i)]) || !std::isfinite(tmpR[static_cast<std::size_t>(i)]))
                    allFinite = false;
            }
            plugin.allNotesOff();
        }
    }
    check(allFinite, "Multi-SR (44.1/48/96k) and multi-block (64/256/1024) render finite audio");

    plugin.prepare(48000.0, 256);
    plugin.loadFactoryPreset(0);
    plugin.noteOn(60, 0.9f, 0.0f);

    std::vector<float> bufL(256, 0.0f), bufR(256, 0.0f);
    std::uint64_t rtAllocs = 0u;
    {
        abd::testing::RtAllocationGuard guard;
        for (int b = 0; b < 500; ++b)
            (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
        rtAllocs = guard.allocCount();
    }
    check(rtAllocs == 0u, "500 renderBlock calls perform 0 heap allocations");

    plugin.processBlockBypassed(bufL.data(), bufR.data(), 256);
    float bypassPeak = 0.0f;
    for (int i = 0; i < 256; ++i) bypassPeak = std::max(bypassPeak, std::abs(bufL[i]) + std::abs(bufR[i]));
    check(bypassPeak == 0.0f, "processBlockBypassed zeros output");

    bool allPresetsOk = (plugin.getFactoryPresetCount() == 64);
    for (int p = 0; p < 64 && allPresetsOk; ++p)
        allPresetsOk = plugin.loadFactoryPreset(p);
    check(allPresetsOk, "All 64 factory presets load cleanly");

    // SysEx DT1 single-byte write test: model 0x14, cmd 0x12, addr 00 00 10 (TVF Cutoff) = 0x50 (80)
    std::array<std::uint8_t, 11> dt1 {{ 0xF0, 0x41, 0x00, 0x14, 0x12, 0x00, 0x00, 0x10, 0x50, 0x00, 0xF7 }};
    const int sum = (dt1[5] + dt1[6] + dt1[7] + dt1[8]) & 0x7F;
    dt1[9] = static_cast<std::uint8_t>((128 - sum) & 0x7F);
    plugin.handleRawMidi(dt1.data(), dt1.size());
    const std::string stateJson = plugin.serializeStateJson();
    check(stateJson.find("syxHex") != std::string::npos && plugin.deserializeStateJson(stateJson),
          "DAW JSON state round-trip with syxHex succeeds");

#ifdef D50_GOLDEN_STATE_V1
    {
        std::ifstream ifs(D50_GOLDEN_STATE_V1);
        std::ostringstream oss;
        oss << ifs.rdbuf();
        const std::string golden = oss.str();
        float gCut = 0.0f, gRes = 0.0f, gRev = 0.0f;
        const bool gOk = !golden.empty() && plugin.deserializeStateJson(golden)
            && plugin.getParamByKey("u_p1_tvfCutoff", gCut) && std::abs(gCut - 74.0f) < 0.1f
            && plugin.getParamByKey("u_p1_tvfResonance", gRes) && std::abs(gRes - 8.0f) < 0.1f
            && plugin.getParamByKey("reverbBalance", gRev) && std::abs(gRev - 42.0f) < 0.1f;
        check(gOk, "Frozen v1 golden_init_state.json deserializes with exact parameter fidelity");
    }
#endif

    int fxCount = 0;
    const auto* fxCat = abd::dsp::adapters::roland_la50::catalogue(fxCount);
    bool fxOk = (fxCount == 3 && fxCat != nullptr);
    for (int i = 0; i < fxCount && fxOk; ++i)
    {
        void* inst = fxCat[i].create(48000.0);
        if (!inst) { fxOk = false; break; }
        std::array<float, 16> inBuf {}; inBuf[0] = 0.5f;
        std::array<float, 16> outL {}, outR {};
        fxCat[i].setParam(inst, 0, 0.5f);
        fxCat[i].process(inst, inBuf.data(), inBuf.data(), outL.data(), outR.data(), 16);
        fxCat[i].reset(inst);
        fxCat[i].destroy(inst);
        fxOk = std::isfinite(outL[0]) && std::isfinite(outR[0]);
    }
    check(fxOk, "RolandLa50FxAdapters catalogue (3 FX) creates, processes, resets, and destroys cleanly");

    std::printf("D50PluginAdapterTests: %d passed, %d failed\n", passed, failed);
    return failed == 0 ? 0 : 1;
}
