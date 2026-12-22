cmake_minimum_required(VERSION 3.22)

if(APPLE AND NOT DEFINED CMAKE_OSX_ARCHITECTURES)
    set(CMAKE_OSX_ARCHITECTURES "x86_64;arm64" CACHE STRING "Build Universal Binary for macOS" FORCE)
endif()

project(ABDRD50 VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

set(ABDSHARED_BUILD_AUTOUPDATER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_AUDIOCOMPARATOR OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER ON CACHE BOOL "" FORCE)

if(DEFINED ENV{ABDSHARED_CODE_DIR} AND NOT DEFINED ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "$ENV{ABDSHARED_CODE_DIR}")
endif()
if(NOT DEFINED ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code")
endif()
set(ABDSHARED_CODE_DIR "${ABDSHARED_CODE_DIR}" CACHE PATH "Path to ABDShared Code directory")
get_filename_component(ABDSHARED_SOURCE_ROOT "${ABDSHARED_CODE_DIR}" DIRECTORY)
add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")

set(D50_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
include("${D50_ROOT}/DspSources.cmake")

add_library(abdrd50_engine STATIC ${ABDRD50_ADAPTER_SOURCES})
target_compile_definitions(abdrd50_engine PRIVATE ABDRD50_HAS_WORKSPACE_SEEDER=1)
target_include_directories(abdrd50_engine PUBLIC
    "${D50_ROOT}/Source"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_SOURCE_ROOT}/SDKs/choc"
)
if(MSVC)
    target_compile_options(abdrd50_engine PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(abdrd50_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()
target_link_libraries(abdrd50_engine PUBLIC
    ABDShared::LinearArithmetic
    ABDShared::StructuredRompler
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::DiagnosticProbe
    ABDShared::PluginWrapper
)

abd_add_synth_plugin(
    TARGET ABDRD50
    OUTPUT_NAME "ABDRD50"
    ENGINE_LIB abdrd50_engine
    WEBUI_DIST_DIR "${D50_ROOT}/WebUI/dist"
    WEBUI_SOURCE_DIR "${D50_ROOT}/WebUI"
    BUNDLE_IDENTIFIER "com.abdsynths.abdrd50"
    BUNDLE_VERSION "0.1.0"
    VST3_TUID "414244535244353053594E5448303031"
    AU_MANUFACTURER_NAME "ABD Synths"
    AU_MANUFACTURER_CODE "ABDS"
    AU_SUBTYPE_CODE "RD50"
)

if(WIN32 AND TARGET ABDRD50_Standalone AND EXISTS "${D50_ROOT}/Assets/icons/abdrd50.rc")
    target_sources(ABDRD50_Standalone PRIVATE "${D50_ROOT}/Assets/icons/abdrd50.rc")
elseif(APPLE AND TARGET ABDRD50_Standalone AND EXISTS "${D50_ROOT}/Assets/icons/abdrd50.icns")
    set_source_files_properties("${D50_ROOT}/Assets/icons/abdrd50.icns" PROPERTIES MACOSX_PACKAGE_LOCATION "Resources")
    target_sources(ABDRD50_Standalone PRIVATE "${D50_ROOT}/Assets/icons/abdrd50.icns")
    set_target_properties(ABDRD50_Standalone PROPERTIES MACOSX_BUNDLE_ICON_FILE "abdrd50.icns")
endif()

set(D50_ROM_BANK_SIDECAR "${D50_ROOT}/Roland_D50.abdbank")
if(NOT EXISTS "${D50_ROM_BANK_SIDECAR}")
    set(D50_ROM_BANK_SIDECAR "${D50_ROOT}/Tests/fixtures/Roland_D50.abdbank")
endif()
if(NOT EXISTS "${D50_ROM_BANK_SIDECAR}")
    set(D50_ROM_BANK_SIDECAR "${D50_ROOT}/../ABDMCX0X/WebUI/dist/banks/Roland_D50.abdbank")
endif()
if(EXISTS "${D50_ROM_BANK_SIDECAR}")
    foreach(_d50_tgt IN ITEMS ABDRD50_Standalone ABDRD50_VST3 ABDRD50_CLAP)
        if(TARGET ${_d50_tgt})
            add_custom_command(TARGET ${_d50_tgt} POST_BUILD
                COMMAND ${CMAKE_COMMAND} -E make_directory "$<TARGET_FILE_DIR:${_d50_tgt}>/FactoryBanks/ABDRD50"
                COMMAND ${CMAKE_COMMAND} -E copy_if_different "${D50_ROM_BANK_SIDECAR}" "$<TARGET_FILE_DIR:${_d50_tgt}>/FactoryBanks/ABDRD50/Roland_D50.abdbank"
                COMMENT "Staging Roland_D50.abdbank sidecar seed next to ${_d50_tgt}"
            )
        endif()
    endforeach()
endif()

set(ABDRD50_TEST_BANK_PATH "${D50_ROOT}/Tests/fixtures/Roland_D50.abdbank"
    CACHE FILEPATH "Local Roland_D50.abdbank fixture for C++ tests; bank checks skip when missing")
get_filename_component(ABDRD50_TEST_BANK_PATH_ABS "${ABDRD50_TEST_BANK_PATH}" ABSOLUTE BASE_DIR "${D50_ROOT}")
file(TO_CMAKE_PATH "${ABDRD50_TEST_BANK_PATH_ABS}" ABDRD50_TEST_BANK_PATH_CMAKE)

add_executable(ABDRD50_DrySmoke
    "${D50_ROOT}/Tests/D50DrySmoke.cpp"
)
target_link_libraries(ABDRD50_DrySmoke PRIVATE abdrd50_engine)
target_compile_definitions(ABDRD50_DrySmoke PRIVATE
    ABDRD50_TEST_BANK_PATH="${ABDRD50_TEST_BANK_PATH_CMAKE}"
)
if(MSVC)
    target_compile_options(ABDRD50_DrySmoke PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
endif()
enable_testing()
add_test(NAME ABDRD50_DrySmoke COMMAND ABDRD50_DrySmoke)
