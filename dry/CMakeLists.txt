cmake_minimum_required(VERSION 3.22)
project(ABDRD50 VERSION 0.1.1 LANGUAGES C CXX)
if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

if(DEFINED ENV{ABDSHARED_CODE_DIR} AND NOT DEFINED ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "$ENV{ABDSHARED_CODE_DIR}")
endif()
if(NOT DEFINED ABDSHARED_CODE_DIR OR "${ABDSHARED_CODE_DIR}" STREQUAL "")
    set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code")
endif()
include("${ABDSHARED_CODE_DIR}/PluginWrapper/ABDRSynthTemplate.cmake")

set(D50_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
include("${D50_ROOT}/DspSources.cmake")

abd_synth_template_dry(
    TARGET ABDRD50
    ROOT_DIR "${D50_ROOT}"
    ENGINE_LIB abdrd50_engine
    SOURCES ${ABDRD50_ADAPTER_SOURCES}
    COMPILE_DEFS ABDRD50_HAS_WORKSPACE_SEEDER=1
    LINK_LIBS ABDShared::LinearArithmetic ABDShared::StructuredRompler ABDShared::SynthEngines ABDShared::SynthCore ABDShared::DspCore ABDShared::DspEffects ABDShared::DiagnosticProbe ABDShared::PluginWrapper
    GOLDEN_FILE "${D50_ROOT}/Tests/fixtures/golden_audio.json"
)

set(ABDRD50_TEST_BANK_PATH "${D50_ROOT}/Tests/fixtures/Roland_D50.abdbank"
    CACHE FILEPATH "Local Roland_D50.abdbank fixture for C++ tests; bank checks skip when missing")
get_filename_component(ABDRD50_TEST_BANK_PATH_ABS "${ABDRD50_TEST_BANK_PATH}" ABSOLUTE BASE_DIR "${D50_ROOT}")
file(TO_CMAKE_PATH "${ABDRD50_TEST_BANK_PATH_ABS}" ABDRD50_TEST_BANK_PATH_CMAKE)

enable_testing()
abd_add_synth_headless_test(
    NAME ABDRD50_DrySmoke
    ROOT_DIR "${D50_ROOT}"
    SOURCES "${D50_ROOT}/Tests/D50DrySmoke.cpp"
    LINK_LIBS abdrd50_engine
    COMPILE_DEFS ABDRD50_TEST_BANK_PATH="${ABDRD50_TEST_BANK_PATH_CMAKE}"
)

