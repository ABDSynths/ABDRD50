#include "../Source/Plugin/D50PluginAdapter.h"

#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <string>

namespace
{
constexpr int kBlock = 256;
constexpr int kBlocks = 16;

std::uint32_t bits(float value)
{
    std::uint32_t out = 0;
    std::memcpy(&out, &value, sizeof(out));
    return out;
}

void emitSample(float value)
{
    std::printf("%08x", static_cast<unsigned>(bits(value)));
}
} // namespace

int main()
{
    abd::d50::plugin::Abdrd50PluginEngine plugin;
    plugin.prepare(48000.0, kBlock);

    const std::string bankPath = ABDRD50_TEST_BANK_PATH;
    if (std::filesystem::exists(bankPath))
        (void)plugin.mountBankFromFile(bankPath);
    else
        std::printf("[SKIP] Roland_D50.abdbank fixture not found at %s; parity run without bank\n", bankPath.c_str());

    const std::uint8_t programChange[2] = { 0xC0u, 0u };
    plugin.handleRawMidi(programChange, 2u);
    const std::uint8_t cc74[3] = { 0xB0u, 74u, 64u };
    plugin.handleRawMidi(cc74, 3u);
    plugin.noteOn(60, 0.9f, 0.0f);

    std::array<float, kBlock> outL {};
    std::array<float, kBlock> outR {};
    std::printf("SAMPLES_HEX ");
    for (int block = 0; block < kBlocks; ++block)
    {
        if (block == 8)
        {
            const std::uint8_t pitchBend[3] = { 0xE0u, 0x40u, 0x60u };
            plugin.handleRawMidi(pitchBend, 3u);
        }
        if (block == 10)
        {
            const std::uint8_t aftertouch[2] = { 0xD0u, 0x50u };
            plugin.handleRawMidi(aftertouch, 2u);
        }
        if (block == 12)
            plugin.noteOff(60);
        if (!plugin.renderBlock(outL.data(), outR.data(), kBlock))
            return 1;
        for (int i = 0; i < kBlock; ++i)
        {
            emitSample(outL[static_cast<std::size_t>(i)]);
            emitSample(outR[static_cast<std::size_t>(i)]);
        }
    }
    std::printf("\n");
    return 0;
}
