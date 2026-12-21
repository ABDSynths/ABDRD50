#include "D50PluginAdapter.h"
#include "D50ParamBridge.h"
#include "SynthEngines/LinearArithmetic/La50ParamCodec.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <cmath>
#include <string>
#include <string_view>

namespace abd::d50::plugin
{

bool Abdrd50PluginEngine::setParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::lock_guard<std::mutex> lk(controlMutex_);
    char buf[48];
    const std::string_view engineKey = toEngineKey(key, buf);
    if (!la50::setLa50ParamByKey(mirrorPatch_, engineKey, value)) return false;
    const std::size_t idx = findDescriptorByEngineKey(engineKey);
    if (idx < kParamCount)
    {
        const auto& d = descriptors_[idx];
        paramStore_.setSlot(idx, std::clamp(value, d.minValue, d.maxValue));
        updateToneMirrorSlotsLocked(idx);
    }
    ++controlRev_;
    pendingControlRev_.store(controlRev_, std::memory_order_release);
    return true;
}

bool Abdrd50PluginEngine::getParamByKey(std::string_view key, float& outValue) const noexcept
{
    syncMirrorFromAudio();
    std::lock_guard<std::mutex> lk(controlMutex_);
    char buf[48];
    return la50::getLa50ParamByKey(mirrorPatch_, toEngineKey(key, buf), outValue);
}

float Abdrd50PluginEngine::getParamByIndex(std::uint32_t index) const noexcept
{
    if (index >= kParamCount) return 0.0f;
    return paramStore_.getSlot(index);
}

void Abdrd50PluginEngine::setParamByIndex(std::uint32_t index, float plainValue) noexcept
{
    if (index >= kParamCount || !std::isfinite(plainValue)) return;
    paramStore_.setSlot(index, plainValue);
}

std::string Abdrd50PluginEngine::serializeStateJson() const
{
    syncMirrorFromAudio();
    std::lock_guard<std::mutex> lk(controlMutex_);
    std::string out = la50::serializeLa50StateJson(mirrorPatch_, mirrorPresetName_.data());
    if (out.size() >= 2 && out.back() == '}')
        out = out.substr(0, out.size() - 1) + ",\"presetIndex\":" + std::to_string(mirrorPresetIndex_) + "}";
    return out;
}

bool Abdrd50PluginEngine::deserializeStateJson(std::string_view jsonText)
{
    if (jsonText.empty()) return false;

    la50::La50Patch patch {};
    std::string presetName;
    if (!la50::deserializeLa50StateJson(jsonText, patch, presetName)) return false;

    bool hasPresetIndex = false;
    int presetIndex = 0;
    try
    {
        const auto parsed = choc::json::parse(jsonText);
        if (parsed.isObject() && parsed.hasObjectMember("presetIndex"))
        {
            presetIndex = static_cast<int>(parsed["presetIndex"].getWithDefault<double>(0.0));
            hasPresetIndex = true;
        }
    }
    catch (...) {}

    std::lock_guard<std::mutex> lk(controlMutex_);
    publishPatchFromControl(patch, presetName.empty() ? nullptr : presetName.c_str(), hasPresetIndex ? presetIndex : -1);
    return true;
}

} // namespace abd::d50::plugin
