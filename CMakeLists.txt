cmake_minimum_required(VERSION 3.22)
project(ABDRD50_Headless VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

enable_testing()

set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../ABDShared/Code")
set(ABDSHARED_BUILD_SYNTHCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_SYNTHENGINES_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPEFFECTS_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREMIDIDETECT OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER OFF CACHE BOOL "" FORCE)

add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")
include("${CMAKE_CURRENT_LIST_DIR}/DspSources.cmake")

add_executable(D50PluginAdapterTests
    Tests/D50PluginAdapterTests.cpp
    ${ABDRD50_ADAPTER_SOURCES}
)
target_include_directories(D50PluginAdapterTests PRIVATE
    "${CMAKE_CURRENT_LIST_DIR}/Source"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
target_compile_definitions(D50PluginAdapterTests PRIVATE
    ABDRD50_TEST_BANK_PATH="${CMAKE_CURRENT_LIST_DIR}/../ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank"
)
target_link_libraries(D50PluginAdapterTests PRIVATE
    ABDShared::LinearArithmetic
    ABDShared::StructuredRompler
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::DiagnosticProbe
    ABDShared::Testing
)
add_test(NAME D50PluginAdapterTests COMMAND D50PluginAdapterTests)
