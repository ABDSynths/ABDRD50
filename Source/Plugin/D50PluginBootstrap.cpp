#include "D50PluginAdapter.h"

#if defined(ABDRD50_HAS_WORKSPACE_SEEDER)
#include "PluginWrapper/BanksWorkspaceSeeder.h"
#endif

#include <cstdlib>
#include <filesystem>
#include <string>
#include <utility>
#include <vector>

namespace abd::d50::plugin
{

bool Abdrd50PluginEngine::mountBankFromFile(const std::string& filePath)
{
    if (filePath.empty() || !std::filesystem::exists(filePath)) return false;

    abd::rompler::RomplerBankIndex nextIdx;
    if (!nextIdx.indexFromFilePath(filePath, "roland_d50")) return false;

    std::lock_guard<std::mutex> lk(engineMutex_);
    standaloneEngine_.wavePool().clear();
    const std::size_t loaded = nextIdx.preloadAllWaves(standaloneEngine_.wavePool());
    if (loaded == 0u) return false;

    bankIndex_ = std::move(nextIdx);
    standaloneEngine_.engine().setPreferredBankId("roland_d50");
    standaloneEngine_.engine().attachWavePool(&standaloneEngine_.wavePool());
    bankMounted_.store(true, std::memory_order_relaxed);
    mountedWaveCount_.store(loaded, std::memory_order_relaxed);
    return true;
}

bool Abdrd50PluginEngine::mountBankFromMemory(const void* data, std::size_t sizeBytes)
{
    if (!data || sizeBytes < 22u) return false;

    abd::rompler::RomplerBankIndex nextIdx;
    if (!nextIdx.indexFromMemory(data, sizeBytes, "roland_d50")) return false;

    std::lock_guard<std::mutex> lk(engineMutex_);
    standaloneEngine_.wavePool().clear();
    const std::size_t loaded = nextIdx.preloadAllWaves(standaloneEngine_.wavePool());
    if (loaded == 0u) return false;

    bankIndex_ = std::move(nextIdx);
    standaloneEngine_.engine().setPreferredBankId("roland_d50");
    standaloneEngine_.engine().attachWavePool(&standaloneEngine_.wavePool());
    bankMounted_.store(true, std::memory_order_relaxed);
    mountedWaveCount_.store(loaded, std::memory_order_relaxed);
    return true;
}

bool Abdrd50PluginEngine::bootstrapWorkspaceAndMountBank()
{
#if defined(ABDRD50_HAS_WORKSPACE_SEEDER)
    std::vector<abd::plugin::FactoryBankSeed> seeds;
    abd::plugin::FactoryBankSeed romSeed;
    romSeed.filename = "Roland_D50.abdbank";
    seeds.push_back(std::move(romSeed));

    const auto boot = abd::plugin::ensureModelWorkspace("ABDRD50", seeds);
    if (!boot.configured) return false;

    const auto romPath = abd::plugin::findFactoryBankInWorkspace("ABDRD50", "Roland_D50.abdbank");
    if (!romPath.empty() && mountBankFromFile(romPath.string())) return true;
#endif
    if (const char* envPath = std::getenv("ABDRD50_BANK_PATH"))
        if (*envPath && std::filesystem::exists(envPath) && mountBankFromFile(envPath)) return true;
    static constexpr const char* kDevFallbacks[] = {
        "D:/desarrollos/ABDSynths/ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank",
        "../ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank",
        "../../ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank",
    };
    for (const char* p : kDevFallbacks)
        if (std::filesystem::exists(p) && mountBankFromFile(p)) return true;
    return false;
}

} // namespace abd::d50::plugin
