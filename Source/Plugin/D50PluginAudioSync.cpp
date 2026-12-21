#include "D50PluginAdapter.h"

#include <algorithm>
#include <cmath>

namespace abd::d50::plugin
{

void Abdrd50PluginEngine::applyPendingBankAudio() noexcept
{
    if (BankTransfer* bank = pendingBank_.exchange(nullptr, std::memory_order_acquire))
    {
        auto& eng = standaloneEngine_.engine();
        eng.attachWavePool(bank->pool.get());
        eng.setPreferredBankId("roland_d50");
        bank->applied.store(true, std::memory_order_release);
    }
}

bool Abdrd50PluginEngine::applyPendingLoadAudio() noexcept
{
    LoadRequest* req = pendingLoad_.exchange(nullptr, std::memory_order_acquire);
    if (req == nullptr) return false;

    standaloneEngine_.engine().applyPatch(req->patch, req->presetName[0] != '\0' ? req->presetName : nullptr);
    if (req->presetIndex >= 0) currentPresetIndex_.store(req->presetIndex, std::memory_order_relaxed);
    refreshAppliedCacheFromEngineAudio();
    (void)syncParamsFromStoreAudio();
    req->consumed.store(true, std::memory_order_release);
    return true;
}

bool Abdrd50PluginEngine::syncParamsFromStoreAudio() noexcept
{
    auto& eng = standaloneEngine_.engine();
    bool changed = false;
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const float target = paramStore_.getSlot(i);
        if (target == appliedParams_[i]) continue;
        (void)eng.setParamByKey(std::string_view(engineKeys_[i].data()), target);
        appliedParams_[i] = target;
        changed = true;
    }
    return changed;
}

float Abdrd50PluginEngine::readEngineParamAudio(std::size_t index) noexcept
{
    float v = 0.0f;
    if (!standaloneEngine_.engine().getParamByKey(std::string_view(engineKeys_[index].data()), v))
        v = descriptors_[index].defaultValue;
    const auto& d = descriptors_[index];
    float target = std::clamp(v, d.minValue, d.maxValue);
    if (ABDRD50::Registry::kParameters[index].isDiscrete)
        target = std::clamp(std::round(target), d.minValue, d.maxValue);
    return target;
}

void Abdrd50PluginEngine::storeEngineParamAudio(std::size_t index) noexcept
{
    const float target = readEngineParamAudio(index);
    if (auto* slot = slotAtomics_[index])
    {
        float expected = appliedParams_[index];
        (void)slot->compare_exchange_strong(expected, target, std::memory_order_acq_rel, std::memory_order_acquire);
    }
    appliedParams_[index] = target;
}

void Abdrd50PluginEngine::refreshAppliedCacheFromEngineAudio() noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i) appliedParams_[i] = readEngineParamAudio(i);
}

void Abdrd50PluginEngine::syncStoreAndCacheFromEngineAudio() noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i) storeEngineParamAudio(i);
}

void Abdrd50PluginEngine::refreshStoreMirrorsFromEngineAudio() noexcept
{
    for (const std::size_t i : mirrorSlotIndices_)
        if (i < kParamCount) storeEngineParamAudio(i);
}

void Abdrd50PluginEngine::publishMailboxFromEngineAudio(std::uint32_t rev) noexcept
{
    AudioPatchMailbox& mb = audioMailbox_;
    AudioPatchMailbox::Slot& slot = mb.slots[mailboxWriteIndex_];
    slot.patch = standaloneEngine_.engine().patch();
    copyFixedName(slot.presetName.data(), slot.presetName.size(), standaloneEngine_.engine().getCurrentPresetName());
    slot.presetIndex = currentPresetIndex_.load(std::memory_order_relaxed);
    slot.controlRev = rev;
    const std::uint32_t prev = mb.middle.exchange(mailboxWriteIndex_ | AudioPatchMailbox::kDirtyBit,
                                                   std::memory_order_acq_rel);
    mailboxWriteIndex_ = prev & AudioPatchMailbox::kIndexMask;
}

std::uint32_t Abdrd50PluginEngine::prepareAudioState() noexcept
{
    applyPendingBankAudio();
    bool changed = applyPendingLoadAudio();

    RawMidiChunk chunk {};
    while (rawMidiQueue_.pop(chunk))
        if (processRawMidiAudio(chunk.bytes.data(), chunk.size)) changed = true;

    drainUiCommandsAudio();
    const std::uint32_t rev = pendingControlRev_.load(std::memory_order_acquire);
    if (syncParamsFromStoreAudio()) changed = true;
    if (changed) publishMailboxFromEngineAudio(rev);
    return rev;
}

} // namespace abd::d50::plugin
