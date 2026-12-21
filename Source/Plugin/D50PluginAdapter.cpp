#include "D50PluginAdapter.h"
#include "D50ParamBridge.h"
#include "SynthEngines/LinearArithmetic/La50FactoryPresets.h"

#include <algorithm>

namespace abd::d50::plugin
{

Abdrd50PluginEngine::Abdrd50PluginEngine()
{
    groups_.addGroup({ 1u, "Oscillators", 0u });
    groups_.addGroup({ 2u, "Filter", 0u });
    groups_.addGroup({ 3u, "Envelopes", 0u });
    groups_.addGroup({ 4u, "LFO", 0u });
    groups_.addGroup({ 5u, "Pitch", 0u });
    groups_.addGroup({ 6u, "Voice", 0u });
    groups_.addGroup({ 7u, "Effects", 0u });
    groups_.addGroup({ 8u, "Master", 0u });

    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const auto& s = ABDRD50::Registry::kParameters[i];
        std::uint32_t flags = abd::plugin::kParamAutomatable;
        if (s.valueType == 3u) flags |= abd::plugin::kParamBoolean;
        else if (s.isDiscrete) flags |= abd::plugin::kParamStepped;
        descriptors_[i] = { s.index, s.id, s.name, s.group, s.minValue, s.maxValue, s.defaultValue, flags };
        paramStore_.registerSlot(abd::synth::FlatParamSlotMeta {
            s.id, s.minValue, s.maxValue, s.defaultValue, s.isDiscrete
        });
        groups_.assignParam(s.index, groupIdForName(s.group));
    }

    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        engineKeys_[i].fill('\0');
        char buf[48];
        const std::string_view ek = toEngineKey(ABDRD50::Registry::kParameters[i].id, buf);
        for (std::size_t c = 0; c < ek.size() && c + 1 < engineKeys_[i].size(); ++c) engineKeys_[i][c] = ek[c];
        slotAtomics_[i] = paramStore_.getAtomicPtr(ABDRD50::Registry::kParameters[i].id);
    }

    static constexpr const char* kMirrorIds[6] = {
        "u_partialMute", "u_p1_enabled", "u_p2_enabled",
        "l_partialMute", "l_p1_enabled", "l_p2_enabled"
    };
    mirrorSlotIndices_.fill(kParamCount);
    for (std::size_t m = 0; m < 6; ++m)
    {
        for (std::size_t i = 0; i < kParamCount; ++i)
        {
            if (std::string_view(ABDRD50::Registry::kParameters[i].id) == kMirrorIds[m])
            {
                mirrorSlotIndices_[m] = i;
                break;
            }
        }
    }

    activePool_ = std::make_unique<abd::rompler::RomplerWavePool>();
    auto& eng = standaloneEngine_.engine();
    eng.attachWavePool(activePool_.get());
    eng.setPreferredBankId("roland_d50");
    eng.prepare(48000.0, 512);
    probe_.prepare(48000.0);

    la50::loadFactoryPresetPatch(0, mirrorPatch_);
    copyFixedName(mirrorPresetName_.data(), mirrorPresetName_.size(), la50::getFactoryPresetMeta(0).name);
    syncStoreFromMirrorLocked();
    for (std::size_t i = 0; i < kParamCount; ++i) appliedParams_[i] = paramStore_.getSlot(i);

    (void)bootstrapWorkspaceAndMountBank();
}

void Abdrd50PluginEngine::prepare(double sampleRate, int maxBlockSize) noexcept
{
    const double sr = (sampleRate > 1000.0) ? sampleRate : 48000.0;
    sampleRate_.store(sr, std::memory_order_relaxed);
    standaloneEngine_.engine().prepare(sr, maxBlockSize);
    probe_.setSampleRate(sr);
}

void Abdrd50PluginEngine::reset() noexcept
{
    standaloneEngine_.engine().reset();
    probe_.reset();
    midiRouter_.reset();
    uiCmdQueue_.clear();
    rawMidiQueue_.clear();
    sysexInbox_.clear();
    liveTransport_.pitchBendSemitones = 0.0f;
    liveTransport_.modWheel01 = 0.0f;
    liveTransport_.aftertouch01 = 0.0f;
    scopeRing_.fill(0.0f);
    scopeWritePos_ = 0u;
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
}

const abd::engines::EngineControlInputDescriptor*
Abdrd50PluginEngine::getControlInputDescriptors(std::size_t& outCount) const noexcept
{
    return standaloneEngine_.engine().getControlInputDescriptors(outCount);
}

void Abdrd50PluginEngine::setControlInputs(const float* v, std::size_t n) noexcept
{
    standaloneEngine_.engine().setControlInputs(v, n);
}

void Abdrd50PluginEngine::clearControlInputs() noexcept
{
    standaloneEngine_.engine().clearControlInputs();
}

void Abdrd50PluginEngine::setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept
{
    if (ctx.bpm > 10.0) liveTransport_.bpm = ctx.bpm;
    liveTransport_.masterTuneSemitones = ctx.masterTuneSemitones;
    standaloneEngine_.engine().setTransportContext(liveTransport_);
}

int Abdrd50PluginEngine::getFactoryPresetCount() const noexcept
{
    return standaloneEngine_.engine().getFactoryPresetCount();
}

const char* Abdrd50PluginEngine::getFactoryPresetName(int i) const noexcept
{
    return standaloneEngine_.engine().getFactoryPresetName(i);
}

int Abdrd50PluginEngine::getFactoryPresetCategory(int i) const noexcept
{
    return standaloneEngine_.engine().getFactoryPresetCategory(i);
}

bool Abdrd50PluginEngine::loadFactoryPreset(int index) noexcept
{
    if (index < 0 || index >= static_cast<int>(la50::kFactoryPresetCount)) return false;

    const auto idx = static_cast<std::size_t>(index);
    la50::La50Patch patch {};
    la50::loadFactoryPresetPatch(idx, patch);
    std::lock_guard<std::mutex> lk(controlMutex_);
    publishPatchFromControl(patch, la50::getFactoryPresetMeta(idx).name, index);
    return true;
}

const char* Abdrd50PluginEngine::getCurrentPresetName() const noexcept
{
    return mirrorPresetName_.data();
}

std::size_t Abdrd50PluginEngine::getParamCount() const noexcept { return descriptors_.size(); }
const abd::plugin::ParamDescriptor* Abdrd50PluginEngine::getParamDescriptors() const noexcept { return descriptors_.data(); }

} // namespace abd::d50::plugin

namespace abd::plugin
{

const PluginDescriptor& getPluginDescriptor()
{
    static const PluginDescriptor kDesc {
        "com.abdsynths.abdrd50",
        "ABDRD50",
        "ABD Synths",
        "https://abdsynths.com",
        "0.1.0",
        "Roland D-50 / D-550 Linear Arithmetic Synthesizer",
        'RD50',
        1024,
        768,
        true,
        true,
        0u,
    };
    return kDesc;
}

std::unique_ptr<IPluginEngine> createPluginEngine()
{
    return std::make_unique<abd::d50::plugin::Abdrd50PluginEngine>();
}

} // namespace abd::plugin
