#include "D50PluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <array>
#include <cstdint>
#include <locale>
#include <sstream>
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
        std::lock_guard<std::mutex> lk(engineMutex_);
        applyPendingProgramChangeLocked();
    }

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
        const bool ok = (method == "setEngineParamByKey") ? setEngineParamByKey(key, val) : setParamByKey(key, val);
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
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
        std::lock_guard<std::mutex> lk(engineMutex_);
        const bool ok = standaloneEngine_.engine().loadRawPatch448(raw.data());
        if (ok) syncStoreFromEngine();
        return ok ? serializeStateJson() : "{\"ok\":false}";
    }

    if (method == "noteOn" && parsed && args.isObject())
    {
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        const float vel = std::clamp(static_cast<float>(args["velocity"].getWithDefault<double>(0.85)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 0, vel, true, note });
        return "{\"ok\":true}";
    }
    if (method == "noteOff" && parsed && args.isObject())
    {
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        uiCmdQueue_.push({ 1, 0.0f, false, note });
        return "{\"ok\":true}";
    }
    if (method == "allNotesOff")
    {
        uiCmdQueue_.push({ 2, 0.0f, false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setPitchBend" && parsed && args.isObject())
    {
        const auto sVal = args["semitones"];
        const float semis = (sVal.isFloat() || sVal.isInt())
            ? static_cast<float>(sVal.getWithDefault<double>(0.0))
            : static_cast<float>(args["value"].getWithDefault<double>(0.0))
                * static_cast<float>(std::max<std::uint8_t>(1u, standaloneEngine_.engine().patch().bendRange));
        uiCmdQueue_.push({ 3, std::clamp(semis, -24.0f, 24.0f), false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setModWheel" && parsed && args.isObject())
    {
        const float mw = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 4, mw, false, 0 });
        return "{\"ok\":true}";
    }
    if (method == "setSustainPedal" && parsed && args.isObject())
    {
        uiCmdQueue_.push({ 5, 0.0f, args["down"].getWithDefault<bool>(false), 0 });
        return "{\"ok\":true}";
    }
    if (method == "setAftertouch" && parsed && args.isObject())
    {
        const float at = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 6, at, false, 0 });
        return "{\"ok\":true}";
    }

    if ((method == "setDiagnosticProbe" || method == "setProbe") && parsed && args.isObject())
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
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
        std::array<std::uint8_t, 512> buf {};
        const std::size_t count = std::min<std::size_t>(bytesVal.size(), buf.size());
        for (std::size_t i = 0; i < count; ++i)
            buf[i] = static_cast<std::uint8_t>(std::clamp(static_cast<int>(bytesVal[static_cast<uint32_t>(i)].getWithDefault<double>(0.0)), 0, 255));
        if (count > 0) handleRawMidi(buf.data(), count);
        return "{\"ok\":true}";
    }

    if (method == "getFactoryPresets")
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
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
