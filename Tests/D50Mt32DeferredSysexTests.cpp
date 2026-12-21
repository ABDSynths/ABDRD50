#include "../Source/Plugin/D50PluginAdapter.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

namespace
{
float blockPeak(const std::vector<float>& l, const std::vector<float>& r)
{
    float peak = 0.0f;
    for (std::size_t i = 0; i < l.size(); ++i)
        peak = std::max(peak, std::abs(l[i]) + std::abs(r[i]));
    return peak;
}

float blockDiff(const std::vector<float>& aL, const std::vector<float>& aR,
                const std::vector<float>& bL, const std::vector<float>& bR)
{
    float diff = 0.0f;
    for (std::size_t i = 0; i < aL.size(); ++i)
        diff += std::abs(aL[i] - bL[i]) + std::abs(aR[i] - bR[i]);
    return diff;
}

std::array<std::uint8_t, 266> buildMt32TempTimbre(std::uint8_t cutoff)
{
    std::array<std::uint8_t, 266> frame {};
    frame[0] = 0xF0;
    frame[1] = 0x41;
    frame[2] = 0x10;
    frame[3] = 0x16;
    frame[4] = 0x12;
    frame[5] = 0x04;
    frame[6] = 0x00;
    frame[7] = 0x00;
    const char name[] = "MT32 TEST ";
    for (std::size_t i = 0; i < 10; ++i) frame[8 + i] = static_cast<std::uint8_t>(name[i]);
    frame[8 + 10] = 0;   // upper structure
    frame[8 + 11] = 0;   // lower structure
    frame[8 + 12] = 0;   // all partials muted -> silent patch
    frame[8 + 37] = cutoff; // upper partial 1 TVF cutoff (partial payload offset 23)
    int sum = 0;
    for (std::size_t i = 5; i < 8 + 256; ++i) sum += frame[i] & 0x7F;
    frame[8 + 256] = static_cast<std::uint8_t>((128 - (sum % 128)) & 0x7F);
    frame[9 + 256] = 0xF7;
    return frame;
}
} // namespace

int main()
{
    int passed = 0;
    int failed = 0;
    auto check = [&](bool cond, const char* msg) {
        if (cond) { ++passed; std::printf("[PASS] %s\n", msg); }
        else      { ++failed; std::printf("[FAIL] %s\n", msg); }
    };

    abd::d50::plugin::Abdrd50PluginEngine plugin;
    abd::d50::plugin::Abdrd50PluginEngine reference;
    auto init = [](abd::d50::plugin::Abdrd50PluginEngine& p) {
        p.prepare(48000.0, 256);
        p.loadFactoryPreset(0);
        p.noteOn(60, 0.9f, 0.0f);
    };
    init(plugin);
    init(reference);
    std::vector<float> l(128, 0.0f), r(128, 0.0f), refL(128, 0.0f), refR(128, 0.0f);
    (void)plugin.renderBlock(l.data(), r.data(), 128);
    (void)reference.renderBlock(refL.data(), refR.data(), 128);
    const float before = blockPeak(l, r);
    check(before > 1.0e-4f, "Deferred SysEx MT-32: audio sounds before timbre");

    const auto timbre = buildMt32TempTimbre(73);
    plugin.handleRawMidi(timbre.data(), timbre.size());

    (void)plugin.renderBlock(l.data(), r.data(), 128);
    (void)reference.renderBlock(refL.data(), refR.data(), 128);
    const float queuedDiff = blockDiff(l, r, refL, refR);
    check(queuedDiff < 1.0e-7f, "Deferred SysEx MT-32: timbre waits in queue before control drain");

    float cutoff = -1.0f;
    check(plugin.getParamByKey("u_p1_tvfCutoff", cutoff) && std::abs(cutoff - 73.0f) < 0.1f,
          "Deferred SysEx MT-32: control queue decodes timbre into mirror");
    check(std::string(plugin.getCurrentPresetName()) == "MT32 TEST",
          "Deferred SysEx MT-32: preset name comes from timbre");

    float maxDiff = 0.0f;
    for (int b = 0; b < 2; ++b) {
        (void)plugin.renderBlock(l.data(), r.data(), 128);
        (void)reference.renderBlock(refL.data(), refR.data(), 128);
        maxDiff = std::max(maxDiff, blockDiff(l, r, refL, refR));
    }
    check(maxDiff > 1.0e-4f,
          "Deferred SysEx MT-32: queued timbre applies to the engine on the next render");

    std::printf("D50Mt32DeferredSysexTests: %d passed, %d failed\n", passed, failed);
    return failed == 0 ? 0 : 1;
}
