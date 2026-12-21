#include "D50PluginAdapter.h"
#include "SynthEngines/LinearArithmetic/La50SysexCodec.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstring>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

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
constexpr std::size_t kMaxBase64Chars = ((Abdrd50PluginEngine::kMaxBankMemoryBytes + 2u) / 3u) * 4u;

bool isBase64Space(char c) noexcept { return c == '\r' || c == '\n' || c == ' '; }

bool base64Decode(std::string_view in, std::vector<std::uint8_t>& out)
{
    static constexpr const char* kAlpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    out.clear();
    std::size_t chars = 0;
    std::size_t padding = 0;
    bool sawPadding = false;
    for (const char c : in)
    {
        if (isBase64Space(c)) continue;
        ++chars;
        if (c == '=') { sawPadding = true; if (++padding > 2u) return false; continue; }
        if (sawPadding) return false;
        if (std::strchr(kAlpha, c) == nullptr) return false;
    }
    if (chars == 0 || (chars & 3u) != 0u) return false;
    out.reserve((chars / 4u) * 3u);
    int val = 0, bits = -8;
    for (const char c : in)
    {
        if (isBase64Space(c)) continue;
        if (c == '=') break;
        const char* p = std::strchr(kAlpha, c);
        val = (val << 6) + static_cast<int>(p - kAlpha);
        bits += 6;
        if (bits >= 0) { out.push_back(static_cast<std::uint8_t>((val >> bits) & 0xFF)); bits -= 8; }
    }
    return !out.empty();
}
} // namespace

std::string Abdrd50PluginEngine::handleCustomBridgeCall(std::string_view method, std::string_view argsJson)
{
    choc::value::Value args;
    bool parsed = false;
    try
    {
        if (!argsJson.empty()) { args = choc::json::parse(argsJson); parsed = true; }
    }
    catch (...) { parsed = false; }

    if (method == "getParamGroups" && groups_.validate())
        return std::string("{\"groupCount\":") + std::to_string(groups_.groups().size()) + "}";

    if (method == "bootstrapWorkspace")
        return std::string("{\"ok\":") + (bootstrapWorkspaceAndMountBank() ? "true" : "false")
            + ",\"bankMounted\":" + (isBankMounted() ? "true" : "false") + "}";

    if (method == "loadFactoryPreset")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const int idx = static_cast<int>(args["index"].getWithDefault<double>(0));
        return loadFactoryPreset(idx) ? serializeStateJson() : "{\"ok\":false}";
    }

    if (method == "setStateJson" || method == "setEngineStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string sj = args["stateJson"].getWithDefault<std::string>("");
        return deserializeStateJson(sj) ? "{\"ok\":true}" : "{\"ok\":false}";
    }
    if (method == "getStateJson" || method == "getSynthState" || method == "getEngineStateJson")
        return serializeStateJson();

    if (method == "setParamByKey" || method == "setEngineParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        const float val = static_cast<float>(args["value"].getWithDefault<double>(0.0));
        return setParamByKey(key, val) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        float val = 0.0f;
        if (!getParamByKey(key, val)) return "{\"ok\":false}";
        std::ostringstream os; os.imbue(std::locale::classic());
        os << "{\"ok\":true,\"value\":" << val << "}";
        return os.str();
    }

    if (method == "loadSysexHex" && parsed && args.isObject())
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
        {
            std::lock_guard<std::mutex> lk(controlMutex_);
            publishPatchFromControl(patch, patch.name.data(), -1);
        }
        return serializeStateJson();
    }

    if (method == "noteOn" && parsed && args.isObject())
    {
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        const float vel = std::clamp(static_cast<float>(args["velocity"].getWithDefault<double>(0.85)), 0.0f, 1.0f);
        uiCmdQueue_.push({ UiCommand::Type::NoteOn, vel, true, note });
        return "{\"ok\":true}";
    }
    if (method == "noteOff" && parsed && args.isObject())
    {
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        uiCmdQueue_.push({ UiCommand::Type::NoteOff, 0.0f, false, note });
        return "{\"ok\":true}";
    }
    if (method == "allNotesOff")
    {
        uiCmdQueue_.push({ UiCommand::Type::AllNotesOff, 0.0f, false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setPitchBend" && parsed && args.isObject())
    {
        const auto sVal = args["semitones"];
        float semis = 0.0f;
        if (sVal.isFloat() || sVal.isInt())
        {
            semis = static_cast<float>(sVal.getWithDefault<double>(0.0));
        }
        else
        {
            float bendRange = 2.0f;
            (void)getParamByKey("bendRange", bendRange);
            const float range = std::clamp(bendRange, 1.0f, 12.0f);
            semis = static_cast<float>(args["value"].getWithDefault<double>(0.0)) * range;
        }
        uiCmdQueue_.push({ UiCommand::Type::PitchBend, std::clamp(semis, -24.0f, 24.0f), false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setModWheel" && parsed && args.isObject())
    {
        const float mw = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ UiCommand::Type::ModWheel, mw, false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setSustainPedal" && parsed && args.isObject())
    {
        uiCmdQueue_.push({ UiCommand::Type::SustainPedal, 0.0f, args["down"].getWithDefault<bool>(false), 0 });
        return "{\"ok\":true}";
    }
    if (method == "setAftertouch" && parsed && args.isObject())
    {
        const float at = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ UiCommand::Type::Aftertouch, at, false, 0 });
        return "{\"ok\":true}";
    }

    if ((method == "setDiagnosticProbe" || method == "setProbe") && parsed && args.isObject())
    {
        probe_.setInjectionPoint(args["enabled"].getWithDefault<bool>(false) ? 1 : 0);
        probe_.setFrequencyHz(static_cast<float>(args["freqHz"].getWithDefault<double>(440.0)));
        probe_.setLevel(static_cast<float>(args["level"].getWithDefault<double>(0.25)));
        probe_.setWaveform(static_cast<abd::synth::ProbeWaveform>(
            std::clamp(static_cast<int>(args["waveform"].getWithDefault<double>(0.0)), 0, 3)));
        return "{\"ok\":true}";
    }

    if (method == "mountBankFromFile" && parsed && args.isObject())
    {
        const std::string fp = args["filePath"].getWithDefault<std::string>("");
        return mountBankFromFile(fp) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "mountBankFromMemory" && parsed && args.isObject())
    {
        const std::string encoded = args["dataBase64"].getWithDefault<std::string>("");
        if (encoded.size() > kMaxBase64Chars) return "{\"ok\":false,\"error\":\"bank_too_large\"}";
        std::vector<std::uint8_t> bytes;
        if (!base64Decode(encoded, bytes)) return "{\"ok\":false,\"error\":\"invalid_base64\"}";
        if (bytes.size() > Abdrd50PluginEngine::kMaxBankMemoryBytes) return "{\"ok\":false,\"error\":\"bank_too_large\"}";
        return mountBankFromMemory(bytes.data(), bytes.size()) ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"mount_failed\"}";
    }

    if (method == "getBankStatus")
    {
        return std::string("{\"bankMounted\":") + (isBankMounted() ? "true" : "false")
            + ",\"waveCount\":" + std::to_string(mountedWaveCount_.load(std::memory_order_relaxed))
            + ",\"presetCount\":" + std::to_string(getFactoryPresetCount()) + "}";
    }

    if (method == "getTelemetryJson")
        return getTelemetryJson();

    if (method == "handleRawMidi" && parsed && args.isObject())
    {
        const auto bytesVal = args["bytes"];
        if (!bytesVal.isArray()) return "{\"ok\":false}";
        RawMidiChunk chunk {};
        const std::size_t count = bytesVal.size();
        if (count == 0 || count > chunk.bytes.size()) return "{\"ok\":false}";
        chunk.size = static_cast<std::uint16_t>(count);
        for (std::size_t i = 0; i < count; ++i)
            chunk.bytes[i] = static_cast<std::uint8_t>(std::clamp(static_cast<int>(bytesVal[static_cast<uint32_t>(i)].getWithDefault<double>(0.0)), 0, 255));
        return rawMidiQueue_.push(chunk) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getFactoryPresets")
    {
        auto& eng = standaloneEngine_.engine();
        const int count = eng.getFactoryPresetCount();
        std::ostringstream os;
        os << "{\"bankMounted\":" << (isBankMounted() ? "true" : "false") << ",\"presets\":[";
        for (int i = 0; i < count; ++i)
        {
            if (i > 0) os << ',';
            const char* nm = eng.getFactoryPresetName(i);
            os << "{\"index\":" << i
               << ",\"name\":\"" << abd::plugin::jsonEscape(nm ? nm : "") << "\""
               << ",\"categoryId\":" << eng.getFactoryPresetCategory(i) << "}";
        }
        os << "]}";
        return os.str();
    }

    return "{\"ok\":false,\"error\":\"unknown_method\"}";
}

std::string Abdrd50PluginEngine::getTelemetryJson() const
{
    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << "{\"peakL\":" << peakL_.load(std::memory_order_relaxed)
       << ",\"peakR\":" << peakR_.load(std::memory_order_relaxed)
       << ",\"activeVoices\":" << activeVoices_.load(std::memory_order_relaxed)
       << ",\"presetIndex\":" << currentPresetIndex_.load(std::memory_order_relaxed)
       << ",\"bankMounted\":" << (isBankMounted() ? "true" : "false")
       << ",\"waveCount\":" << mountedWaveCount_.load(std::memory_order_relaxed)
       << "}";
    return os.str();
}

} // namespace abd::d50::plugin
