#include "D50PluginAdapter.h"
#include "PluginWrapper/StandaloneSynthRpc.h"
#include "SynthEngines/LinearArithmetic/La50SysexCodec.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <string>
#include <string_view>

namespace abd::d50::plugin
{
namespace
{
int hexVal(char c) noexcept
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}
} // namespace

std::string Abdrd50PluginEngine::handleCustomBridgeCall(std::string_view method, std::string_view argsJson)
{
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        applyPendingProgramChangeLocked();
    }
    abd::plugin::CanonicalSynthRpcHooks hooks {};
    hooks.isBankMounted = [this]() { return isBankMounted(); };
    hooks.mountedWaveCount = [this]() { return mountedWaveCount_.load(std::memory_order_relaxed); };
    hooks.mountBankFromFile = [this](const std::string& fp) { return mountBankFromFile(fp); };
    hooks.mountBankFromMemory = [this](const void* d, std::size_t n) { return mountBankFromMemory(d, n); };
    hooks.bootstrapWorkspace = [this]() { return bootstrapWorkspaceAndMountBank(); };
    hooks.customMethod = [this](std::string_view m, const choc::value::Value& args, bool parsed, std::string_view) -> std::string {
        if (m == "getParamGroups" && groups_.validate())
            return std::string("{\"groupCount\":") + std::to_string(groups_.groups().size()) + "}";
        if (m == "loadSysexHex" && parsed && args.isObject())
        {
            const std::string hex = args["syxHex"].getWithDefault<std::string>("");
            if (hex.size() < 896) return "{\"ok\":false}";
            std::array<std::uint8_t, 448> raw {};
            for (std::size_t i = 0; i < 448; ++i)
            {
                const int hi = hexVal(hex[i * 2]), lo = hexVal(hex[i * 2 + 1]);
                if (hi < 0 || lo < 0) return "{\"ok\":false}";
                raw[i] = static_cast<std::uint8_t>((hi << 4) | lo);
            }
            la50::La50Patch patch {};
            la50::decodeD50Patch448(raw.data(), patch);
            { std::lock_guard<std::mutex> lk(controlMutex_); publishPatchFromControl(patch, patch.name.data(), -1); }
            return serializeStateJson();
        }
        if (m == "noteOn" && parsed && args.isObject())
        { uiCmdQueue_.push({ UiCommand::Type::NoteOn, std::clamp(static_cast<float>(args["velocity"].getWithDefault<double>(0.85)), 0.0f, 1.0f), true, std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127) }); return "{\"ok\":true}"; }
        if (m == "noteOff" && parsed && args.isObject())
        { uiCmdQueue_.push({ UiCommand::Type::NoteOff, 0.0f, false, std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127) }); return "{\"ok\":true}"; }
        if (m == "allNotesOff") { uiCmdQueue_.push({ UiCommand::Type::AllNotesOff, 0.0f, false, 0 }); return "{\"ok\":true}"; }
        if (m == "setPitchBend" && parsed && args.isObject())
        {
            const auto sVal = args["semitones"];
            float semis = 0.0f;
            if (sVal.isFloat() || sVal.isInt()) semis = static_cast<float>(sVal.getWithDefault<double>(0.0));
            else { float br = 2.0f; (void)getParamByKey("bendRange", br); semis = static_cast<float>(args["value"].getWithDefault<double>(0.0)) * std::clamp(br, 1.0f, 12.0f); }
            uiCmdQueue_.push({ UiCommand::Type::PitchBend, std::clamp(semis, -24.0f, 24.0f), false, 0 });
            return "{\"ok\":true}";
        }
        if (m == "setModWheel" && parsed && args.isObject())
        { uiCmdQueue_.push({ UiCommand::Type::ModWheel, std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f), false, 0 }); return "{\"ok\":true}"; }
        if (m == "setSustainPedal" && parsed && args.isObject())
        { uiCmdQueue_.push({ UiCommand::Type::SustainPedal, 0.0f, args["down"].getWithDefault<bool>(false), 0 }); return "{\"ok\":true}"; }
        if (m == "setAftertouch" && parsed && args.isObject())
        { uiCmdQueue_.push({ UiCommand::Type::Aftertouch, std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f), false, 0 }); return "{\"ok\":true}"; }
        if (m == "handleRawMidi" && parsed && args.isObject())
        {
            const auto bv = args["bytes"];
            if (!bv.isArray() || bv.size() == 0 || bv.size() > 512) return "{\"ok\":false}";
            RawMidiChunk chunk {}; chunk.size = static_cast<std::uint16_t>(bv.size());
            for (std::size_t i = 0; i < bv.size(); ++i) chunk.bytes[i] = static_cast<std::uint8_t>(std::clamp(static_cast<int>(bv[static_cast<std::uint32_t>(i)].getWithDefault<double>(0.0)), 0, 255));
            return rawMidiQueue_.push(chunk) ? "{\"ok\":true}" : "{\"ok\":false}";
        }
        return {};
    };
    return abd::plugin::handleCanonicalSynthRpc(*this, probe_, hooks, method, argsJson);
}

std::string Abdrd50PluginEngine::getTelemetryJson() const
{
    return telemetry_.buildTelemetryJson(
        isBankMounted(),
        mountedWaveCount_.load(std::memory_order_relaxed),
        getCurrentPresetName(),
        currentPresetIndex_.load(std::memory_order_relaxed));
}

} // namespace abd::d50::plugin
