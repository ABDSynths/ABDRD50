#pragma once
// D50PluginAdapter.h — PluginWrapper IPluginEngine adapter wrapping StandaloneLa50SoundEngine.
//
// Threading model:
//   - The audio thread owns the live engine (standaloneEngine_) and never locks a mutex.
//   - Control threads (GUI/RPC/state) stage parameter writes in the atomic paramStore_ and
//     publish presets, patches and banks as heap snapshots through lock-free single-slot atomics.
//   - The audio thread drains those snapshots at block/event boundaries with zero allocations.

#include "DiagnosticProbe/DiagnosticSignalProbe.h"
#include "PluginWrapper/IPluginEngine.h"
#include "PluginWrapper/ParamGrouping.h"
#include "PluginWrapper/PluginBridgeJson.h"
#include "PluginWrapper/PluginEngineBase.h"
#include "PluginWrapper/SpscQueue.h"
#include "PluginWrapper/StandaloneSynthTelemetry.h"
#include "SynthCore/FlatParamStore.h"
#include "SynthEngines/LinearArithmetic/La50Types.h"
#include "SynthEngines/LinearArithmetic/La50SoundEngine.h"
#include "SynthEngines/StructuredRompler/RomplerBankIndex.h"
#include "SynthEngines/StructuredRompler/RomplerWavePool.h"
#include "../Generated/ParameterRegistry.gen.h"
#include "D50MidiRouter.h"

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <type_traits>
#include <vector>

namespace abd::d50::plugin
{

namespace la50 = abd::engines::la50;

struct UiCommand
{
    enum class Type : std::uint8_t { NoteOn, NoteOff, AllNotesOff, PitchBend, ModWheel, SustainPedal, Aftertouch };
    Type type { Type::NoteOn };
    float value { 0.0f };
    bool down { false };
    int note { 60 };
};
static_assert(std::is_trivially_copyable_v<UiCommand>, "UiCommand must be trivially copyable for SPSC queue");

struct LoadRequest
{
    int presetIndex { 0 }; // Preset index to report (-1 keeps current).
    abd::engines::la50::La50Patch patch {};
    char presetName[64] {};
    std::atomic<bool> consumed { false };
};

struct BankTransfer
{
    std::unique_ptr<abd::rompler::RomplerWavePool> pool;
    std::atomic<bool> applied { false };
};

struct RawMidiChunk
{
    std::array<std::uint8_t, 512> bytes {};
    std::uint16_t size { 0 };
};

struct SysExChunk
{
    std::array<std::uint8_t, 2048> bytes {};
    std::uint16_t size { 0 };
};

struct AudioPatchMailbox
{
    struct Slot
    {
        abd::engines::la50::La50Patch patch {};
        std::array<char, 64> presetName {};
        int presetIndex { 0 };
        std::uint32_t controlRev { 0 };
    };
    static constexpr std::uint32_t kDirtyBit = 4u;
    static constexpr std::uint32_t kIndexMask = 3u;
    // Triple buffer: writer writes one slot, reader owns another, middle is exchanged atomically.
    alignas(64) std::atomic<std::uint32_t> middle { 2u };
    std::array<Slot, 3> slots {};
};

inline void copyFixedName(char* dst, std::size_t cap, const char* src) noexcept
{
    for (std::size_t i = 0; i < cap; ++i) dst[i] = '\0';
    if (src == nullptr) return;
    for (std::size_t i = 0; i + 1 < cap && src[i] != '\0'; ++i) dst[i] = src[i];
}

class Abdrd50PluginEngine final : public abd::plugin::PluginEngineBase
{
public:
    static constexpr std::size_t kParamCount = ABDRD50::Registry::kParameterCount;
    static constexpr std::size_t kScopeSize = 128;
    static constexpr std::size_t kMaxBankMemoryBytes = 16u * 1024u * 1024u;

    Abdrd50PluginEngine();
    ~Abdrd50PluginEngine() override = default;

    void prepare(double sampleRate, int maxBlockSize) noexcept override;
    void reset() noexcept override;

    [[nodiscard]] const char* getEngineTypeId() const noexcept override { return "la50_synth"; }
    [[nodiscard]] const char* getEngineDisplayName() const noexcept override { return "ABDRD50"; }
    [[nodiscard]] bool supportsDrumMode() const noexcept override { return false; }
    [[nodiscard]] abd::engines::EngineDescriptor getDescriptor() const noexcept override
    { return { "la50_synth", "ABDRD50 (Roland D-50)", false, true, 16 }; }

    [[nodiscard]] const abd::engines::EngineControlInputDescriptor* getControlInputDescriptors(
        std::size_t& outCount) const noexcept override;
    void setControlInputs(const float* valuesByDestId, std::size_t arraySize) noexcept override;
    void clearControlInputs() noexcept override;
    void setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept override;

    [[nodiscard]] int getFactoryPresetCount() const noexcept override;
    [[nodiscard]] const char* getFactoryPresetName(int index) const noexcept override;
    [[nodiscard]] int getFactoryPresetCategory(int index) const noexcept override;
    bool loadFactoryPreset(int index) noexcept override;
    [[nodiscard]] const char* getCurrentPresetName() const noexcept override;

    [[nodiscard]] bool setParamByKey(std::string_view key, float value) noexcept override;
    [[nodiscard]] bool getParamByKey(std::string_view key, float& outValue) const noexcept override;

    [[nodiscard]] std::string serializeStateJson() const override;
    bool deserializeStateJson(std::string_view jsonText) override;

    void noteOn(int midiNote, float velocity01, float accent01 = 0.0f) noexcept override;
    void noteOff(int midiNote) noexcept override;
    void allNotesOff() noexcept override;
    void setSustainPedal(bool down) noexcept override;
    void handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept override;

    [[nodiscard]] bool renderBlock(float* outL, float* outR, int numSamples) noexcept override;
    void processBlockBypassed(float* outL, float* outR, int numSamples) noexcept;

    [[nodiscard]] std::size_t getParamCount() const noexcept override;
    [[nodiscard]] const abd::plugin::ParamDescriptor* getParamDescriptors() const noexcept override;
    [[nodiscard]] float getParamByIndex(std::uint32_t index) const noexcept override;
    void setParamByIndex(std::uint32_t index, float plainValue) noexcept override;

    [[nodiscard]] std::uint32_t getLatencySamples() const noexcept override { return 0u; }
    [[nodiscard]] std::uint32_t getTailSamples() const noexcept override;

    std::string handleCustomBridgeCall(std::string_view method, std::string_view argsJson) override;
    [[nodiscard]] std::string getTelemetryJson() const override;

    bool mountBankFromFile(const std::string& filePath);
    bool mountBankFromMemory(const void* data, std::size_t sizeBytes);
    bool mountBankMemory(const void* data, std::size_t sizeBytes) override { return mountBankFromMemory(data, sizeBytes); }
    bool bootstrapWorkspaceAndMountBank();
    [[nodiscard]] bool isBankMounted() const noexcept { return bankMounted_.load(std::memory_order_relaxed); }

private:
    // --- Control-thread staging (never called on the audio thread) ---
    void publishLoadRequestLocked(std::unique_ptr<LoadRequest> request) const noexcept;
    void publishBankLocked(std::unique_ptr<abd::rompler::RomplerWavePool> pool, std::size_t waveCount) noexcept;
    void reclaimTransfersLocked() noexcept;
    void syncStoreFromMirrorLocked() const noexcept;
    void updateToneMirrorSlotsLocked(std::size_t idx) noexcept;
    void publishPatchFromControl(const abd::engines::la50::La50Patch& patch, const char* presetName, int presetIndex) const noexcept;
    void drainDeferredSysexLocked() const noexcept;
    void applyPendingProgramChangeLocked() const noexcept;
    void syncMirrorFromAudio() const noexcept;
    [[nodiscard]] std::size_t findDescriptorByEngineKey(std::string_view engineKey) const noexcept;
    bool publishBankFromIndex(abd::rompler::RomplerBankIndex& index);

    // --- Audio-thread paths (no locks, no heap allocations) ---
    std::uint32_t prepareAudioState() noexcept;
    void applyPendingBankAudio() noexcept;
    bool applyPendingLoadAudio() noexcept;
    void drainUiCommandsAudio() noexcept;
    bool syncParamsFromStoreAudio() noexcept;
    float readEngineParamAudio(std::size_t index) noexcept;
    void storeEngineParamAudio(std::size_t index) noexcept;
    void refreshAppliedCacheFromEngineAudio() noexcept;
    void syncStoreAndCacheFromEngineAudio() noexcept;
    void refreshStoreMirrorsFromEngineAudio() noexcept;
    void publishMailboxFromEngineAudio(std::uint32_t rev) noexcept;
    bool applySysExAudio(const std::uint8_t* data, std::size_t size, bool& deferred) noexcept;
    bool processRawMidiAudio(const std::uint8_t* data, std::size_t size) noexcept;

    std::atomic<double> sampleRate_ { 48000.0 };
    mutable std::mutex controlMutex_;
    abd::engines::StandaloneLa50SoundEngine standaloneEngine_ {};
    std::array<abd::plugin::ParamDescriptor, kParamCount> descriptors_ {};
    mutable abd::synth::FlatParamStore<kParamCount> paramStore_ {};
    std::array<std::atomic<float>*, kParamCount> slotAtomics_ {};
    std::array<std::array<char, 48>, kParamCount> engineKeys_ {};
    std::array<std::size_t, 6> mirrorSlotIndices_ {};
    abd::plugin::ParamGroupRegistry groups_ {};
    abd::synth::DiagnosticSignalProbe probe_ {};
    D50MidiRouter midiRouter_ {};
    abd::engines::EngineTransportContext liveTransport_ {};
    abd::plugin::SpscQueue<UiCommand, 256> uiCmdQueue_ {};
    abd::plugin::SpscQueue<RawMidiChunk, 16> rawMidiQueue_ {};
    mutable abd::plugin::SpscQueue<SysExChunk, 8> sysexInbox_ {};

    // Control-side mirror + snapshot transfers.
    mutable abd::engines::la50::La50Patch mirrorPatch_ {};
    mutable std::array<char, 64> mirrorPresetName_ {};
    mutable int mirrorPresetIndex_ { 0 };
    mutable std::uint32_t controlRev_ { 0 };
    mutable std::uint32_t mailboxReadIndex_ { 1u };
    std::uint32_t mailboxWriteIndex_ { 0u };
    mutable std::atomic<std::uint32_t> pendingControlRev_ { 0 };
    mutable std::vector<std::unique_ptr<LoadRequest>> loadRequests_ {};
    std::vector<std::unique_ptr<BankTransfer>> bankTransfers_ {};
    std::unique_ptr<abd::rompler::RomplerWavePool> activePool_ {};
    mutable std::atomic<LoadRequest*> pendingLoad_ { nullptr };
    std::atomic<BankTransfer*> pendingBank_ { nullptr };
    mutable AudioPatchMailbox audioMailbox_ {};

    // Audio-thread cache of the last applied parameter values.
    std::array<float, kParamCount> appliedParams_ {};

    abd::plugin::StandaloneSynthTelemetry<kScopeSize> telemetry_ {};
    std::atomic<bool> bankMounted_ { false };
    std::atomic<std::size_t> mountedWaveCount_ { 0u };
    std::atomic<int> currentPresetIndex_ { 0 };
    mutable std::atomic<int> pendingProgramChange_ { -1 };
};

} // namespace abd::d50::plugin
