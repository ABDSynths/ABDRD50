#include "D50PluginAdapter.h"
#include "SynthEngines/LinearArithmetic/La50FactoryPresets.h"
#include "SynthEngines/LinearArithmetic/La50ParamCodec.h"
#include "SynthEngines/LinearArithmetic/La50SysexCodec.h"

#include <algorithm>
#include <cstring>

namespace abd::d50::plugin
{

std::size_t Abdrd50PluginEngine::findDescriptorByEngineKey(std::string_view engineKey) const noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
        if (engineKey == std::string_view(engineKeys_[i].data())) return i;
    return kParamCount;
}

void Abdrd50PluginEngine::syncStoreFromMirrorLocked() const noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        float v = 0.0f;
        if (la50::getLa50ParamByKey(mirrorPatch_, engineKeys_[i].data(), v))
            paramStore_.setSlot(i, v);
    }
}

void Abdrd50PluginEngine::updateToneMirrorSlotsLocked(std::size_t idx) noexcept
{
    if (idx >= kParamCount) return;
    const std::string_view id = ABDRD50::Registry::kParameters[idx].id;
    if (!id.ends_with("_p1_enabled") && !id.ends_with("_p2_enabled") && !id.ends_with("_partialMute")) return;
    const std::size_t base = (id.size() > 1 && id[0] == 'l' && id[1] == '_') ? 3u : 0u;
    for (std::size_t m = 0; m < 3; ++m)
    {
        const std::size_t slot = mirrorSlotIndices_[base + m];
        if (slot >= kParamCount) continue;
        float v = 0.0f;
        if (la50::getLa50ParamByKey(mirrorPatch_, engineKeys_[slot].data(), v)) paramStore_.setSlot(slot, v);
    }
}

void Abdrd50PluginEngine::publishLoadRequestLocked(std::unique_ptr<LoadRequest> request) const noexcept
{
    LoadRequest* raw = request.get();
    loadRequests_.push_back(std::move(request));
    if (LoadRequest* replaced = pendingLoad_.exchange(raw, std::memory_order_acq_rel))
        loadRequests_.erase(std::remove_if(loadRequests_.begin(), loadRequests_.end(),
            [replaced](const std::unique_ptr<LoadRequest>& p) { return p.get() == replaced; }), loadRequests_.end());
    const LoadRequest* pending = pendingLoad_.load(std::memory_order_acquire);
    loadRequests_.erase(std::remove_if(loadRequests_.begin(), loadRequests_.end(),
        [pending](const std::unique_ptr<LoadRequest>& p)
        {
            return p.get() != pending && p->consumed.load(std::memory_order_acquire);
        }), loadRequests_.end());
}

void Abdrd50PluginEngine::reclaimTransfersLocked() noexcept
{
    const BankTransfer* pending = pendingBank_.load(std::memory_order_acquire);
    for (auto it = bankTransfers_.begin(); it != bankTransfers_.end();)
    {
        BankTransfer* bank = it->get();
        if (bank != pending && bank->applied.load(std::memory_order_acquire))
        {
            activePool_ = std::move(bank->pool);
            it = bankTransfers_.erase(it);
        }
        else
        {
            ++it;
        }
    }
}

void Abdrd50PluginEngine::publishBankLocked(std::unique_ptr<abd::rompler::RomplerWavePool> pool, std::size_t waveCount) noexcept
{
    reclaimTransfersLocked();
    auto transfer = std::make_unique<BankTransfer>();
    transfer->pool = std::move(pool);
    BankTransfer* raw = transfer.get();
    bankTransfers_.push_back(std::move(transfer));
    if (BankTransfer* replaced = pendingBank_.exchange(raw, std::memory_order_acq_rel))
        bankTransfers_.erase(std::remove_if(bankTransfers_.begin(), bankTransfers_.end(),
            [replaced](const std::unique_ptr<BankTransfer>& p) { return p.get() == replaced; }), bankTransfers_.end());
    reclaimTransfersLocked();
    bankMounted_.store(true, std::memory_order_relaxed);
    mountedWaveCount_.store(waveCount, std::memory_order_relaxed);
}

void Abdrd50PluginEngine::publishPatchFromControl(const abd::engines::la50::La50Patch& patch,
                                                   const char* presetName, int presetIndex) const noexcept
{
    mirrorPatch_ = patch;
    const char* name = (presetName != nullptr && presetName[0] != '\0') ? presetName : patch.name.data();
    copyFixedName(mirrorPresetName_.data(), mirrorPresetName_.size(), name);
    if (presetIndex >= 0) mirrorPresetIndex_ = presetIndex;
    syncStoreFromMirrorLocked();
    ++controlRev_;
    pendingControlRev_.store(controlRev_, std::memory_order_release);

    auto req = std::make_unique<LoadRequest>();
    req->patch = patch;
    copyFixedName(req->presetName, sizeof(req->presetName), mirrorPresetName_.data());
    req->presetIndex = presetIndex;
    publishLoadRequestLocked(std::move(req));
}

void Abdrd50PluginEngine::drainDeferredSysexLocked() const noexcept
{
    SysExChunk chunk {};
    while (sysexInbox_.pop(chunk))
    {
        std::vector<la50::La50Patch> parsed;
        bool ok = la50::parseD50SyxStream(chunk.bytes.data(), chunk.size, parsed, &mirrorPatch_);
        if (!ok || parsed.empty()) ok = la50::parseMt32SyxStream(chunk.bytes.data(), chunk.size, parsed);
        if (!ok || parsed.empty()) continue;
        const auto& first = parsed.front();
        publishPatchFromControl(first, first.name.data(), -1);
    }
}

void Abdrd50PluginEngine::applyPendingProgramChangeLocked() const noexcept
{
    const int pc = pendingProgramChange_.exchange(-1, std::memory_order_acq_rel);
    if (pc < 0 || pc >= static_cast<int>(la50::kFactoryPresetCount)) return;
    const auto idx = static_cast<std::size_t>(pc);
    la50::La50Patch patch {};
    la50::loadFactoryPresetPatch(idx, patch);
    publishPatchFromControl(patch, la50::getFactoryPresetMeta(idx).name, pc);
}

void Abdrd50PluginEngine::syncMirrorFromAudio() const noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    applyPendingProgramChangeLocked();
    drainDeferredSysexLocked();

    AudioPatchMailbox& mb = audioMailbox_;
    if ((mb.middle.load(std::memory_order_acquire) & AudioPatchMailbox::kDirtyBit) == 0u) return;
    const std::uint32_t prev = mb.middle.exchange(mailboxReadIndex_, std::memory_order_acq_rel);
    mailboxReadIndex_ = prev & AudioPatchMailbox::kIndexMask;
    const AudioPatchMailbox::Slot& slot = mb.slots[mailboxReadIndex_];
    if (slot.controlRev < controlRev_) return;
    mirrorPatch_ = slot.patch;
    mirrorPresetName_ = slot.presetName;
    mirrorPresetIndex_ = slot.presetIndex;
    syncStoreFromMirrorLocked();
}

} // namespace abd::d50::plugin
