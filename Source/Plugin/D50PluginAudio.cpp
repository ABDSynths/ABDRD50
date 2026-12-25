#include "D50PluginAdapter.h"
#include "SynthEngines/LinearArithmetic/La50SysexCodec.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace abd::d50::plugin
{
namespace
{
std::uint8_t rolandChecksum(const std::uint8_t* body, std::size_t len) noexcept
{
    int sum = 0;
    for (std::size_t i = 0; i < len; ++i) sum += body[i] & 0x7F;
    return static_cast<std::uint8_t>((128 - (sum % 128)) & 0x7F);
}
} // namespace

void Abdrd50PluginEngine::drainUiCommandsAudio() noexcept
{
    auto& eng = standaloneEngine_.engine();
    UiCommand cmd {};
    while (uiCmdQueue_.pop(cmd))
    {
        if (cmd.type == UiCommand::Type::NoteOn) eng.noteOn(cmd.note, cmd.value, 0.0f);
        else if (cmd.type == UiCommand::Type::NoteOff) eng.noteOff(cmd.note);
        else if (cmd.type == UiCommand::Type::AllNotesOff) eng.allNotesOff();
        else if (cmd.type == UiCommand::Type::PitchBend)
        {
            liveTransport_.pitchBendSemitones = cmd.value;
            eng.setTransportContext(liveTransport_);
        }
        else if (cmd.type == UiCommand::Type::ModWheel)
        {
            liveTransport_.modWheel01 = std::clamp(cmd.value, 0.0f, 1.0f);
            eng.setTransportContext(liveTransport_);
        }
        else if (cmd.type == UiCommand::Type::SustainPedal) eng.setSustainPedal(cmd.down);
        else if (cmd.type == UiCommand::Type::Aftertouch)
        {
            liveTransport_.aftertouch01 = std::clamp(cmd.value, 0.0f, 1.0f);
            eng.setTransportContext(liveTransport_);
        }
    }
}

bool Abdrd50PluginEngine::applySysExAudio(const std::uint8_t* data, std::size_t size, bool& deferred) noexcept
{
    deferred = false;
    std::array<std::uint8_t, 448> raw {};
    la50::encodeD50Patch448(standaloneEngine_.engine().patch(), raw.data());
    bool touched = false;

    for (std::size_t i = 0; i < size;)
    {
        if (data[i] != 0xF0u) { ++i; continue; }
        std::size_t j = i + 1;
        while (j < size && data[j] != 0xF7u) ++j;
        if (j >= size) break;
        const std::size_t len = j - i + 1;
        const std::uint8_t* frame = data + i;
        i = j + 1;
        if (len < 11 || frame[1] != 0x41u) continue;
        const bool isD50 = (frame[3] == 0x14u && frame[4] == 0x12u);
        const bool isMt32 = (frame[3] == 0x16u && frame[4] == 0x12u);
        if (!isD50 && !isMt32) continue;
        if (frame[len - 2] != rolandChecksum(frame + 5, len - 7)) continue;
        const std::size_t addr = (static_cast<std::size_t>(frame[5]) << 14)
                               | (static_cast<std::size_t>(frame[6]) << 7)
                               | static_cast<std::size_t>(frame[7]);
        if (!isD50 || addr >= 448u) { deferred = true; return false; }
        const std::size_t plen = len - 10;
        for (std::size_t k = 0; k < plen && addr + k < 448u; ++k) raw[addr + k] = frame[8 + k] & 0x7Fu;
        touched = true;
    }

    if (!touched) return false;
    la50::La50Patch patch {};
    la50::decodeD50Patch448(raw.data(), patch);
    standaloneEngine_.engine().applyPatch(patch, nullptr);
    return true;
}

bool Abdrd50PluginEngine::processRawMidiAudio(const std::uint8_t* data, std::size_t size) noexcept
{
    if (data == nullptr || size == 0) return false;
    auto& eng = standaloneEngine_.engine();

    if (size >= 6 && data[0] == 0xF0u && data[1] == 0x41u && (data[3] == 0x14u || data[3] == 0x16u))
    {
        bool deferred = false;
        if (applySysExAudio(data, size, deferred))
        {
            syncStoreAndCacheFromEngineAudio();
            return true;
        }
        if (deferred && size <= sizeof(SysExChunk::bytes))
        {
            SysExChunk chunk {};
            std::memcpy(chunk.bytes.data(), data, size);
            chunk.size = static_cast<std::uint16_t>(size);
            (void)sysexInbox_.push(chunk);
        }
        return false;
    }

    const std::uint8_t status = data[0] & 0xF0u;
    if (status == 0x90u && size >= 3)
    {
        const int note = static_cast<int>(data[1] & 0x7Fu);
        const int vel = static_cast<int>(data[2] & 0x7Fu);
        if (vel > 0) eng.noteOn(note, static_cast<float>(vel) / 127.0f, 0.0f);
        else eng.noteOff(note);
    }
    else if (status == 0x80u && size >= 2)
    {
        eng.noteOff(static_cast<int>(data[1] & 0x7Fu));
    }
    else if (status == 0xB0u && size >= 3)
    {
        const int cc = static_cast<int>(data[1] & 0x7Fu);
        const int val = static_cast<int>(data[2] & 0x7Fu);
        midiRouter_.handleControlChange(cc, val, eng, paramStore_, descriptors_.data(), liveTransport_);
        (void)syncParamsFromStoreAudio();
        refreshStoreMirrorsFromEngineAudio();
        return true;
    }
    else if (status == 0xD0u && size >= 2)
    {
        liveTransport_.aftertouch01 = static_cast<float>(data[1] & 0x7Fu) / 127.0f;
        eng.setTransportContext(liveTransport_);
    }
    else if (status == 0xE0u && size >= 3)
    {
        const int raw14 = static_cast<int>(data[1] & 0x7Fu) | (static_cast<int>(data[2] & 0x7Fu) << 7);
        const float norm = static_cast<float>(raw14 - 8192) / 8192.0f;
        const float range = static_cast<float>(std::min<std::uint8_t>(12u, eng.patch().bendRange));
        liveTransport_.pitchBendSemitones = std::clamp(norm * range, -24.0f, 24.0f);
        eng.setTransportContext(liveTransport_);
    }
    else if (status == 0xC0u && size >= 2)
    {
        const int prog = static_cast<int>(data[1] & 0x7Fu);
        if (prog >= 0 && prog < eng.getFactoryPresetCount())
            pendingProgramChange_.store(prog, std::memory_order_release);
    }
    return false;
}

void Abdrd50PluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (data == nullptr || size == 0) return;
    const std::uint32_t rev = prepareAudioState();
    if (processRawMidiAudio(data, size)) publishMailboxFromEngineAudio(rev);
}

void Abdrd50PluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    (void)prepareAudioState();
    standaloneEngine_.engine().noteOn(std::clamp(midiNote, 0, 127), std::clamp(velocity01, 0.0f, 1.0f), accent01);
}

void Abdrd50PluginEngine::noteOff(int midiNote) noexcept
{
    (void)prepareAudioState();
    standaloneEngine_.engine().noteOff(std::clamp(midiNote, 0, 127));
}

void Abdrd50PluginEngine::allNotesOff() noexcept
{
    (void)prepareAudioState();
    standaloneEngine_.engine().allNotesOff();
}

void Abdrd50PluginEngine::setSustainPedal(bool down) noexcept
{
    (void)prepareAudioState();
    standaloneEngine_.engine().setSustainPedal(down);
}

std::uint32_t Abdrd50PluginEngine::getTailSamples() const noexcept
{
    const double sr = sampleRate_.load(std::memory_order_relaxed);
    return static_cast<std::uint32_t>(std::max(1.0, sr) * 2.5);
}

bool Abdrd50PluginEngine::renderBlock(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return false;
    float* right = outR ? outR : outL;

    (void)prepareAudioState();
    auto& eng = standaloneEngine_.engine();
    const bool active = eng.renderBlock(outL, right, numSamples);
    if (right == outL)
    {
        std::array<float, 2048> tmpR {};
        const int n = std::min(numSamples, 2048);
        std::memcpy(tmpR.data(), outL, static_cast<std::size_t>(n) * sizeof(float));
        return telemetry_.processOutputAndCapture(outL, tmpR.data(), n, probe_, eng.activeVoiceCount(), active);
    }
    return telemetry_.processOutputAndCapture(outL, right, numSamples, probe_, eng.activeVoiceCount(), active);
}

void Abdrd50PluginEngine::processBlockBypassed(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return;
    float* right = outR ? outR : outL;
    (void)prepareAudioState();
    auto& eng = standaloneEngine_.engine();
    eng.allNotesOff();
    (void)eng.renderBlock(outL, right, numSamples);
    telemetry_.clearOnBypass(outL, right, numSamples);
}

} // namespace abd::d50::plugin
