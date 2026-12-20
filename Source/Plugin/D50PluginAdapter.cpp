#include "D50PluginAdapter.h"
#include "D50ParamBridge.h"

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

    auto& eng = standaloneEngine_.engine();
    eng.setPreferredBankId("roland_d50");
    eng.prepare(48000.0, 512);
    probe_.prepare(48000.0);
    (void)bootstrapWorkspaceAndMountBank();
    syncStoreFromEngine();
}

void Abdrd50PluginEngine::prepare(double sampleRate, int maxBlockSize) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    sampleRate_ = (sampleRate > 1000.0) ? sampleRate : 48000.0;
    standaloneEngine_.engine().prepare(sampleRate_, maxBlockSize);
    probe_.setSampleRate(sampleRate_);
}

void Abdrd50PluginEngine::reset() noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    standaloneEngine_.engine().reset();
    probe_.reset();
    midiRouter_.reset();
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
    std::lock_guard<std::mutex> lk(engineMutex_);
    standaloneEngine_.engine().setControlInputs(v, n);
}

void Abdrd50PluginEngine::clearControlInputs() noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    standaloneEngine_.engine().clearControlInputs();
}

void Abdrd50PluginEngine::setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    if (ctx.bpm > 10.0) liveTransport_.bpm = ctx.bpm;
    liveTransport_.masterTuneSemitones = ctx.masterTuneSemitones;
    standaloneEngine_.engine().setTransportContext(liveTransport_);
}

int Abdrd50PluginEngine::getFactoryPresetCount() const noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    return standaloneEngine_.engine().getFactoryPresetCount();
}

const char* Abdrd50PluginEngine::getFactoryPresetName(int i) const noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    return standaloneEngine_.engine().getFactoryPresetName(i);
}

int Abdrd50PluginEngine::getFactoryPresetCategory(int i) const noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    return standaloneEngine_.engine().getFactoryPresetCategory(i);
}

bool Abdrd50PluginEngine::loadFactoryPreset(int index) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    pendingProgramChange_.store(-1, std::memory_order_relaxed);
    const bool ok = standaloneEngine_.engine().loadFactoryPreset(index);
    if (ok)
    {
        currentPresetIndex_.store(index, std::memory_order_relaxed);
        syncStoreFromEngine();
    }
    return ok;
}

const char* Abdrd50PluginEngine::getCurrentPresetName() const noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    return standaloneEngine_.engine().getCurrentPresetName();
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
