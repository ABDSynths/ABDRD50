# Shared JUCE-free C++20 adapter sources for ABDRD50.
# Consumed identically by dry/CMakeLists.txt and wasm/CMakeLists.txt.

set(ABDRD50_ADAPTER_SOURCES
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginAdapter.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginAudio.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginAudioSync.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginBootstrap.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginStateSync.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginState.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/D50PluginRpc.cpp"
)
