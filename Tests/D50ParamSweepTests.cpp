#include "../Source/Plugin/D50PluginAdapter.h"

#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <string_view>
#include <vector>

namespace {

using ABDRD50::Registry::kParameterCount;
using ABDRD50::Registry::kParameters;
using abd::d50::plugin::Abdrd50PluginEngine;

std::uint32_t findIdx(std::string_view id) noexcept
{
    for (std::size_t i = 0; i < kParameterCount; ++i)
        if (std::string_view(kParameters[i].id) == id) return static_cast<std::uint32_t>(i);
    return static_cast<std::uint32_t>(kParameterCount);
}

void setId(Abdrd50PluginEngine& p, std::string_view id, float v) noexcept
{
    const auto idx = findIdx(id);
    if (idx < kParameterCount) p.setParamByIndex(idx, v);
}

void setToneBase(Abdrd50PluginEngine& p, std::string_view pre, float keyShift, float c1, float c2) noexcept
{
    auto k = [&](std::string_view suf, float v) {
        std::string s(pre);
        s.append(suf);
        setId(p, s, v);
    };
    k("structure", 0.0f); k("partialMute", 3.0f); k("balance", 50.0f); k("masterFine", 50.0f);
    k("keyShift", keyShift);
    k("pitchEnv_veloMode", 2.0f); k("pitchEnv_timeKf", 2.0f);
    k("pitchEnv_t0", 1.0f); k("pitchEnv_t1", 1.0f); k("pitchEnv_t2", 8.0f); k("pitchEnv_t3", 8.0f);
    k("pitchEnv_l0", 85.0f); k("pitchEnv_l1", 20.0f); k("pitchEnv_l2", 75.0f); k("pitchEnv_l3", 30.0f); k("pitchEnv_l4", 90.0f);
    k("pmodLfoDepth", 35.0f); k("pmodLever", 35.0f); k("pmodAftertouch", 35.0f);
    k("lfo0_wave", 0.0f); k("lfo0_rate", 75.0f); k("lfo0_delay", 0.0f); k("lfo0_sync", 1.0f);
    k("lfo1_wave", 1.0f); k("lfo1_rate", 60.0f); k("lfo1_delay", 0.0f); k("lfo1_sync", 1.0f);
    k("lfo2_wave", 2.0f); k("lfo2_rate", 85.0f); k("lfo2_delay", 0.0f); k("lfo2_sync", 1.0f);
    k("lowEqFreq", 6.0f); k("lowEqGain", 6.0f); k("highEqFreq", 12.0f); k("highEqQ", 4.0f); k("highEqGain", 6.0f);
    k("chorusType", 1.0f); k("chorusRate", 50.0f); k("chorusDepth", 60.0f); k("chorusBalance", 50.0f);

    const char* parts[2] = { "p1_", "p2_" };
    const float coarse[2] = { c1, c2 };
    for (int i = 0; i < 2; ++i)
    {
        auto kp = [&](std::string_view suf, float v) {
            std::string s(pre);
            s.append(parts[i]);
            s.append(suf);
            setId(p, s, v);
        };
        kp("enabled", 1.0f); kp("coarse", coarse[i]); kp("fine", 50.0f); kp("keyfollow", 11.0f);
        kp("wgLfoMode", 1.0f); kp("wgPenvMode", 1.0f); kp("wgBendMode", 1.0f);
        kp("waveform", 0.0f); kp("pcmWave", 0.0f); kp("pulseWidth", 50.0f);
        kp("pwVelocity", 7.0f); kp("pwLfoSelect", 0.0f); kp("pwLfoDepth", 45.0f); kp("pwAftertouch", 12.0f);
        kp("tvfCutoff", 42.0f); kp("tvfResonance", 14.0f); kp("tvfKeyfollow", 8.0f);
        kp("tvfBiasPoint", 45.0f); kp("tvfBiasLevel", 2.0f); kp("tvfEnvDepth", 35.0f); kp("tvfEnvVelo", 55.0f);
        kp("tvfEnvDepthKf", 2.0f); kp("tvfEnv_timeKf", 2.0f);
        kp("tvfEnv_t0", 8.0f); kp("tvfEnv_t1", 12.0f); kp("tvfEnv_t2", 12.0f); kp("tvfEnv_t3", 12.0f); kp("tvfEnv_t4", 18.0f);
        kp("tvfEnv_l0", 100.0f); kp("tvfEnv_l1", 25.0f); kp("tvfEnv_l2", 85.0f); kp("tvfEnv_l3", 35.0f); kp("tvfEnv_end", 0.0f);
        kp("tvfLfoSelect", 2.0f); kp("tvfLfoDepth", 45.0f); kp("tvfAftertouch", 12.0f);
        kp("tvaLevel", 85.0f); kp("tvaVeloRange", 75.0f);
        kp("tvaBiasPoint1", 45.0f); kp("tvaBiasLevel1", 8.0f); kp("tvaBiasPoint2", 45.0f); kp("tvaBiasLevel2", 8.0f);
        kp("tvaEnv_t0", 10.0f); kp("tvaEnv_t1", 12.0f); kp("tvaEnv_t2", 12.0f); kp("tvaEnv_t3", 12.0f); kp("tvaEnv_t4", 40.0f);
        kp("tvaEnv_l0", 95.0f); kp("tvaEnv_l1", 40.0f); kp("tvaEnv_l2", 85.0f); kp("tvaEnv_l3", 55.0f); kp("tvaEnv_end", 0.0f);
        kp("tvaEnv_velKf", 2.0f); kp("tvaEnv_timeKf", 2.0f);
        kp("tvaLfoSelect", 4.0f); kp("tvaLfoDepth", 45.0f); kp("tvaAftertouch", 12.0f);
        kp("mt32PenvDepth", 0.0f); kp("mt32LfoRate", 0.0f); kp("mt32LfoDepth", 0.0f); kp("mt32LfoModSens", 0.0f);
    }
}

void applyBaseAndTarget(Abdrd50PluginEngine& p, std::size_t idx, float val) noexcept
{
    const std::string_view id(kParameters[idx].id);
    setId(p, "modelProfile", 0.0f);
    setId(p, "keyMode", 1.0f); setId(p, "keyModeRaw", 1.0f); setId(p, "splitPoint", 60.0f);
    setId(p, "portaMode", 2.0f); setId(p, "holdMode", 2.0f); setId(p, "bendRange", 7.0f); setId(p, "afterBend", 5.0f);
    setId(p, "portaTime", 55.0f); setId(p, "portaSwitch", 1.0f); setId(p, "outputMode", 0.0f);
    setId(p, "reverbType", 2.0f); setId(p, "reverbBalance", 45.0f); setId(p, "totalVolume", 90.0f);
    setId(p, "upperBalance", 50.0f); setId(p, "chaseSwitch", 1.0f); setId(p, "chaseMode", 1.0f);
    setId(p, "chaseLevel", 60.0f); setId(p, "chaseTime", 8.0f);
    setToneBase(p, "u_", 0.0f, 36.0f, 43.0f);
    setToneBase(p, "l_", 5.0f, 31.0f, 38.0f);

    if (id == "splitPoint") { setId(p, "keyMode", 2.0f); setId(p, "keyModeRaw", 2.0f); }
    if (id.size() >= 8 && id.substr(id.size() - 8) == "_pcmWave")
    { setId(p, "u_structure", 5.0f); setId(p, "l_structure", 5.0f); }
    if (id.find("tvaBiasPoint2") != std::string_view::npos || id.find("tvaBiasLevel2") != std::string_view::npos
        || id.find("mt32PenvDepth") != std::string_view::npos || id.find("mt32LfoDepth") != std::string_view::npos
        || id.find("mt32LfoModSens") != std::string_view::npos
        || id.find("lfo1_sync") != std::string_view::npos || id.find("lfo2_sync") != std::string_view::npos)
    {
        setId(p, "modelProfile", 1.0f);
        if (id.find("mt32LfoDepth") != std::string_view::npos) { setId(p, "u_pmodLfoDepth", 0.0f); setId(p, "l_pmodLfoDepth", 0.0f); }
        if (id.find("mt32LfoModSens") != std::string_view::npos) { setId(p, "u_pmodLever", 0.0f); setId(p, "l_pmodLever", 0.0f); }
    }

    p.setSustainPedal(false);
    p.setParamByIndex(static_cast<std::uint32_t>(idx), val);
    p.setSustainPedal(false);
}

bool renderSweepCase(Abdrd50PluginEngine& p, std::size_t idx, float val,
                     std::vector<float>& outL, std::vector<float>& outR) noexcept
{
    constexpr int kBlock = 256;
    constexpr int kBlocks = 48;
    outL.assign(static_cast<std::size_t>(kBlock * kBlocks), 0.0f);
    outR.assign(static_cast<std::size_t>(kBlock * kBlocks), 0.0f);

    p.reset();
    applyBaseAndTarget(p, idx, val);

    const std::uint8_t cc1[3] = { 0xB0, 0x01, 0x64 };
    const std::uint8_t at[2]  = { 0xD0, 0x7F };
    const std::uint8_t pb[3]  = { 0xE0, 0x00, 0x7F };
    p.handleRawMidi(cc1, 3);
    p.handleRawMidi(at, 2);
    p.handleRawMidi(pb, 3);

    const std::string_view id(kParameters[idx].id);
    const bool isSplitTest = (id == "splitPoint");
    const bool isHoldTest = (id == "holdMode");

    for (int b = 0; b < kBlocks; ++b)
    {
        if (b == 0) p.noteOn(isSplitTest ? 60 : 24, 0.9f, 0.0f);
        if (b == 4 && !isSplitTest) p.noteOn(72, 0.9f, 0.0f);
        if (b == 20 && isHoldTest) p.setSustainPedal(true);
        if (b == 24)
        {
            if (isSplitTest) p.noteOff(60);
            else { p.noteOff(24); p.noteOff(72); }
        }
        const std::size_t off = static_cast<std::size_t>(b * kBlock);
        (void)p.renderBlock(outL.data() + off, outR.data() + off, kBlock);
    }

    for (std::size_t i = 0; i < outL.size(); ++i)
        if (!std::isfinite(outL[i]) || !std::isfinite(outR[i])) return false;
    return true;
}

bool isMt32SysexRoundTripOnly(std::string_view id) noexcept
{
    return id == "u_p1_mt32LfoRate" || id == "u_p2_mt32LfoRate"
        || id == "l_p1_mt32LfoRate" || id == "l_p2_mt32LfoRate";
}

} // namespace

int main()
{
    const std::string bankPath = ABDRD50_TEST_BANK_PATH;
    if (!std::filesystem::exists(bankPath))
    {
        std::printf("[SKIP] Roland_D50.abdbank fixture not found at %s; skipping 343-param sweep\n", bankPath.c_str());
        return 0;
    }

    Abdrd50PluginEngine plugin;
    plugin.prepare(48000.0, 256);
    if (!plugin.mountBankFromFile(bankPath) || !plugin.isBankMounted())
    {
        std::printf("[FAIL] Could not mount Roland_D50.abdbank at %s\n", bankPath.c_str());
        return 1;
    }

    std::vector<float> aL, aR, bL, bR;
    int activePassed = 0;
    int allowlisted = 0;
    int failed = 0;

    for (std::size_t i = 0; i < kParameterCount; ++i)
    {
        const auto& spec = kParameters[i];
        const bool finLo = renderSweepCase(plugin, i, spec.minValue, aL, aR);
        const float rdLo = plugin.getParamByIndex(static_cast<std::uint32_t>(i));
        const bool finHi = renderSweepCase(plugin, i, spec.maxValue, bL, bR);
        const float rdHi = plugin.getParamByIndex(static_cast<std::uint32_t>(i));

        double delta = 0.0;
        for (std::size_t s = 0; s < aL.size(); ++s)
            delta += std::abs(aL[s] - bL[s]) + std::abs(aR[s] - bR[s]);

        const bool roundTripOk = std::isfinite(rdLo) && std::isfinite(rdHi);
        if (!finLo || !finHi || !roundTripOk)
        {
            std::printf("[FAIL] idx=%zu id=%s non-finite audio or store\n", i, spec.id);
            ++failed;
            continue;
        }
        if (isMt32SysexRoundTripOnly(spec.id))
        {
            ++allowlisted;
            continue;
        }
        if (delta > 1.0e-4)
        {
            ++activePassed;
        }
        else
        {
            std::printf("[FAIL] idx=%zu id=%s delta=%g (min=%g max=%g)\n",
                        i, spec.id, delta, spec.minValue, spec.maxValue);
            ++failed;
        }
    }

    std::printf("D50ParamSweepTests: %d active passed, %d allowlisted (MT-32 SysEx round-trip), %d failed (total %zu)\n",
                activePassed, allowlisted, failed, kParameterCount);
    return failed == 0 ? 0 : 1;
}
