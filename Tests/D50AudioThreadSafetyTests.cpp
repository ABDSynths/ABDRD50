#include "../Source/Plugin/D50PluginAdapter.h"
#include "Testing/RtAllocationGuard.h"

#include <choc/text/choc_JSON.h>

#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

namespace
{
bool allFinite(const std::vector<float>& a, const std::vector<float>& b)
{
    for (std::size_t i = 0; i < a.size(); ++i)
        if (!std::isfinite(a[i]) || !std::isfinite(b[i])) return false;
    return true;
}

std::string escapeJson(const std::string& s)
{
    std::string out;
    for (unsigned char c : s)
    {
        switch (c)
        {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out += static_cast<char>(c);
        }
    }
    return out;
}

std::string replaceJsonPresetName(const std::string& json, const std::string& newName)
{
    const std::string key = "\"presetName\":\"";
    const std::size_t start = json.find(key);
    if (start == std::string::npos) return {};
    std::size_t i = start + key.size();
    while (i < json.size())
    {
        if (json[i] == '\\') { i += 2; continue; }
        if (json[i] == '"') break;
        ++i;
    }
    if (i >= json.size()) return {};
    return json.substr(0, start + key.size()) + escapeJson(newName) + json.substr(i);
}
} // namespace

int main()
{
    int passed = 0;
    int failed = 0;
    auto check = [&](bool cond, const char* msg) {
        if (cond) { ++passed; std::printf("[PASS] %s\n", msg); }
        else      { ++failed; std::printf("[FAIL] %s\n", msg); }
    };

    const std::string bankPath = ABDRD50_TEST_BANK_PATH;
    const bool hasBank = std::filesystem::exists(bankPath);
    if (!hasBank) std::printf("[SKIP] Roland_D50.abdbank fixture not found at %s; skipping bank checks\n", bankPath.c_str());

    // (a) Control-thread hammer while the audio thread renders: no drops, finite audio.
    {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256);
        if (hasBank) check(plugin.mountBankFromFile(bankPath), "Hammer: bank mounted");

        std::atomic<bool> stop { false };
        std::thread hammer([&] {
            int i = 0;
            while (!stop.load(std::memory_order_relaxed) && i < 3000)
            {
                const std::string key = (i % 3 == 0) ? "u_p1_tvfCutoff"
                                      : (i % 3 == 1 ? "u_p1_tvaEnv_t0" : "bendRange");
                (void)plugin.setParamByKey(key, 10.0f + static_cast<float>(i % 70));
                if (i % 25 == 0) (void)plugin.loadFactoryPreset(i % 64);
                if (i % 10 == 0) (void)plugin.serializeStateJson();
                if (i % 20 == 0) (void)plugin.handleCustomBridgeCall("setPitchBend", "{\"value\":0.25}");
                if (i % 50 == 0) { (void)plugin.getFactoryPresetCount(); (void)plugin.getFactoryPresetName(i % 64); }
                ++i;
            }
        });

        plugin.noteOn(60, 0.8f, 0.0f);
        std::vector<float> L(128, 0.0f), R(128, 0.0f);
        int dropped = 0;
        bool finite = true;
        for (int b = 0; b < 1500; ++b)
        {
            if (!plugin.renderBlock(L.data(), R.data(), 128)) ++dropped;
            if (!allFinite(L, R)) finite = false;
        }
        stop.store(true, std::memory_order_relaxed);
        hammer.join();
        check(dropped == 0, "Hammer: zero dropped/silent blocks while control thread hammers presets/params/RPC");
        check(finite, "Hammer: rendered audio stays finite");
        const std::string state = plugin.serializeStateJson();
        check(choc::json::parse(state).isObject(), "Hammer: state JSON remains valid after concurrent updates");
    }

    // (b) Program Change is deferred to pendingProgramChange_ on the RT thread and consumed outside it, 0 allocs.
    {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256);
        plugin.loadFactoryPreset(0);
        std::vector<float> L(256, 0.0f), R(256, 0.0f);
        (void)plugin.renderBlock(L.data(), R.data(), 256);
        check(plugin.handleCustomBridgeCall("handleRawMidi", "{\"bytes\":[192,5]}") == "{\"ok\":true}",
              "PC: RPC handleRawMidi queues program change");
        std::uint64_t rtAllocs = 0u;
        {
            abd::testing::RtAllocationGuard guard;
            (void)plugin.renderBlock(L.data(), R.data(), 256);
            rtAllocs = guard.allocCount();
        }
        check(std::string(plugin.getCurrentPresetName()) == std::string(plugin.getFactoryPresetName(0)),
              "PC: renderBlock leaves program change pending off the RT path");
        const std::string state = plugin.serializeStateJson();
        const std::string name = plugin.getCurrentPresetName();
        check(name == std::string(plugin.getFactoryPresetName(5)), "PC: program 5 consumed outside RT thread (preset name updated)");
        check(state.find("\"presetIndex\":5") != std::string::npos, "PC: serialized state reports preset index 5");
        check(rtAllocs == 0u, "PC: queued program change stays off RT with 0 heap allocations");
        std::array<std::uint8_t, 2> pc {{ 0xC0, 9 }};
        plugin.handleRawMidi(pc.data(), pc.size());
        const std::string beforeConsume = plugin.getCurrentPresetName();
        check(beforeConsume == name, "PC: direct handleRawMidi defers program change off RT");
        (void)plugin.serializeStateJson();
        check(std::string(plugin.getCurrentPresetName()) == std::string(plugin.getFactoryPresetName(9)),
              "PC: direct handleRawMidi program change consumed outside RT thread");
    }

    // (c) Bank mount snapshot published while rendering: no drops, pool swapped on audio thread.
    if (hasBank) {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256);
        plugin.loadFactoryPreset(0);
        plugin.noteOn(60, 0.8f, 0.0f);

        std::ifstream in(bankPath, std::ios::binary);
        std::vector<char> bytes((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
        check(!bytes.empty(), "Bank: memory snapshot loaded from file");

        std::atomic<bool> stop { false };
        std::thread renderer([&] {
            std::vector<float> l(64, 0.0f), r(64, 0.0f);
            while (!stop.load(std::memory_order_relaxed))
            {
                (void)plugin.renderBlock(l.data(), r.data(), 64);
                std::this_thread::sleep_for(std::chrono::microseconds(50));
            }
        });
        const bool mounted = plugin.mountBankFromMemory(bytes.data(), bytes.size());
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        stop.store(true, std::memory_order_relaxed);
        renderer.join();

        std::vector<float> L(128, 0.0f), R(128, 0.0f);
        const bool active = plugin.renderBlock(L.data(), R.data(), 128);
        check(mounted && plugin.isBankMounted(), "Bank: memory mount succeeds while rendering");
        check(active && allFinite(L, R), "Bank: audio continues without drop after pool swap");
    } else std::printf("[SKIP] Bank: memory snapshot test skipped (fixture missing)\n");

    // (d) setPitchBend RPC reads bendRange from the control mirror (no engine race).
    {
        auto makeEngine = [](abd::d50::plugin::Abdrd50PluginEngine& p, const std::string& rpcArgs) {
            p.prepare(48000.0, 256);
            p.loadFactoryPreset(0);
            (void)p.setParamByKey("bendRange", 12.0f);
            p.noteOn(60, 0.9f, 0.0f);
            (void)p.handleCustomBridgeCall("setPitchBend", rpcArgs);
            std::vector<float> l(256, 0.0f), r(256, 0.0f);
            (void)p.renderBlock(l.data(), r.data(), 256);
            return l;
        };
        abd::d50::plugin::Abdrd50PluginEngine a, b, c;
        const auto byValue = makeEngine(a, "{\"value\":1.0}");
        const auto bySemis = makeEngine(b, "{\"semitones\":12.0}");
        const auto noBend = makeEngine(c, "{\"value\":0.0}");
        float diff = 0.0f, same = 0.0f;
        for (std::size_t i = 0; i < byValue.size(); ++i)
        {
            diff += std::abs(byValue[i] - noBend[i]);
            same += std::abs(byValue[i] - bySemis[i]);
        }
        check(diff > 1.0e-4f, "PitchBend: RPC bend changes audio");
        check(same < 1.0e-6f, "PitchBend: RPC value 1.0 uses mirror bendRange=12 without waiting a render");
    }

    // (f) Mailbox: concurrent snapshot reads while the audio thread republishes presets/params.
    {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256);
        const std::string nameA = plugin.getFactoryPresetName(0);
        const std::string nameB = plugin.getFactoryPresetName(5);
        std::atomic<bool> stop { false };
        std::atomic<int> snapshots { 0 };
        std::atomic<int> torn { 0 };
        std::thread reader([&] {
            while (!stop.load(std::memory_order_relaxed))
            {
                const std::string json = plugin.serializeStateJson();
                bool ok = false;
                try
                {
                    const auto v = choc::json::parse(json);
                    const int idx = static_cast<int>(v["presetIndex"].getWithDefault<double>(-1));
                    const std::string nm = v["presetName"].toString();
                    const std::string syx = v["syxHex"].toString();
                    ok = (idx == 0 && nm == nameA) || (idx == 5 && nm == nameB);
                    ok = ok && syx.size() == 896;
                }
                catch (...) { ok = false; }
                if (!ok) torn.fetch_add(1, std::memory_order_relaxed);
                snapshots.fetch_add(1, std::memory_order_relaxed);
            }
        });

        std::vector<float> l(64, 0.0f), r(64, 0.0f);
        plugin.noteOn(60, 0.8f, 0.0f);
        std::array<std::uint8_t, 2> pcA {{ 0xC0, 0 }}, pcB {{ 0xC0, 5 }};
        for (int i = 0; i < 400; ++i)
        {
            plugin.handleRawMidi((i & 1) ? pcB.data() : pcA.data(), 2);
            (void)plugin.renderBlock(l.data(), r.data(), 64);
            (void)plugin.setParamByKey("u_p1_tvfCutoff", 40.0f + static_cast<float>(i % 40));
            (void)plugin.renderBlock(l.data(), r.data(), 64);
        }
        stop.store(true, std::memory_order_relaxed);
        reader.join();
        check(snapshots.load() > 0, "Mailbox: concurrent reader observed snapshots");
        check(torn.load() == 0, "Mailbox: concurrent reads are consistent (no torn patch/name/index)");
    }

    // (g) Deferred SysEx: D-50 bank address >= 448 goes audio -> control queue and applies on the next render.
    {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256); plugin.loadFactoryPreset(0); plugin.noteOn(60, 0.9f, 0.0f);
        std::vector<float> l(128, 0.0f), r(128, 0.0f); (void)plugin.renderBlock(l.data(), r.data(), 128);
        float before = 0.0f;
        for (int i = 0; i < 128; ++i) before = std::max(before, std::abs(l[i]));
        check(before > 1.0e-4f, "Deferred SysEx: audio sounds before bank patch");
        // Bank address 0x8000 + 416 (totalVolume) = 0: decoded patch is silent.
        std::array<std::uint8_t, 11> bank {{ 0xF0, 0x41, 0x00, 0x14, 0x12, 0x02, 0x03, 0x20, 0x00, 0x00, 0xF7 }};
        const int sum = (bank[5] + bank[6] + bank[7] + bank[8]) & 0x7F;
        bank[9] = static_cast<std::uint8_t>((128 - sum) & 0x7F);
        plugin.handleRawMidi(bank.data(), bank.size());
        float cutoff = -1.0f; (void)plugin.getParamByKey("u_p1_tvfCutoff", cutoff);
        check(std::abs(cutoff) < 0.1f, "Deferred SysEx: audio->control queue drains bank patch into mirror");
        (void)plugin.renderBlock(l.data(), r.data(), 128);
        float after = 0.0f; for (int i = 0; i < 128; ++i) after = std::max(after, std::abs(l[i]) + std::abs(r[i]));
        (void)plugin.renderBlock(l.data(), r.data(), 128);
        float after2 = 0.0f; for (int i = 0; i < 128; ++i) after2 = std::max(after2, std::abs(l[i]) + std::abs(r[i]));
        check(after < before && after2 < 1.0e-12f, "Deferred SysEx: queued bank patch applies to the engine on the next render");
    }

    // (e) presetName escaping in state JSON: quotes, backslashes, newlines round-trip as valid JSON.
    {
        abd::d50::plugin::Abdrd50PluginEngine plugin;
        plugin.prepare(48000.0, 256);
        const std::string original = plugin.serializeStateJson();
        const std::string weird = "D50 \"Split\" \\ Path\nLine2\tTab";
        const std::string edited = replaceJsonPresetName(original, weird);
        check(!edited.empty(), "JSON: crafted state with escaped presetName");

        const bool loaded = plugin.deserializeStateJson(edited);
        const std::string serialized = plugin.serializeStateJson();
        bool parses = false;
        std::string parsedName;
        try
        {
            const auto v = choc::json::parse(serialized);
            parses = v.isObject();
            parsedName = v["presetName"].toString();
        }
        catch (...) { parses = false; }
        check(loaded && parses, "JSON: serializeStateJson output is valid JSON with special presetName");
        check(parsedName == weird, "JSON: presetName with quote/backslash/newline/tab round-trips exactly");
    }

    std::printf("D50AudioThreadSafetyTests: %d passed, %d failed\n", passed, failed);
    return failed == 0 ? 0 : 1;
}
