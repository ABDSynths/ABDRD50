cmake_minimum_required(VERSION 3.22)
project(ABDRD50_Headless VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

enable_testing()

if(NOT ABDSHARED_CODE_DIR AND DEFINED ENV{ABDSHARED_CODE_DIR})
    set(ABDSHARED_CODE_DIR "$ENV{ABDSHARED_CODE_DIR}")
endif()
if(NOT ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../ABDShared/Code")
endif()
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

set(ABDRD50_TEST_BANK_PATH "${CMAKE_CURRENT_LIST_DIR}/Tests/fixtures/Roland_D50.abdbank"
    CACHE FILEPATH "Local Roland_D50.abdbank fixture for C++ tests; bank checks skip when missing")
get_filename_component(ABDRD50_TEST_BANK_PATH_ABS "${ABDRD50_TEST_BANK_PATH}" ABSOLUTE BASE_DIR "${CMAKE_CURRENT_LIST_DIR}")
file(TO_CMAKE_PATH "${ABDRD50_TEST_BANK_PATH_ABS}" ABDRD50_TEST_BANK_PATH_CMAKE)

function(abdrd50_add_test target)
    add_executable(${target} ${ARGN} ${ABDRD50_ADAPTER_SOURCES})
    target_include_directories(${target} PRIVATE
        "${CMAKE_CURRENT_LIST_DIR}/Source"
        "${ABDSHARED_CODE_DIR}"
        "${ABDSHARED_CODE_DIR}/../SDKs/choc"
    )
    target_compile_definitions(${target} PRIVATE
        ABDRD50_TEST_BANK_PATH="${ABDRD50_TEST_BANK_PATH_CMAKE}"
    )
    target_link_libraries(${target} PRIVATE
        ABDShared::LinearArithmetic
        ABDShared::StructuredRompler
        ABDShared::SynthEngines
        ABDShared::SynthCore
        ABDShared::DspCore
        ABDShared::DspEffects
        ABDShared::DiagnosticProbe
        ABDShared::Testing
    )
    add_test(NAME ${target} COMMAND ${target})
endfunction()

abdrd50_add_test(D50PluginAdapterTests Tests/D50PluginAdapterTests.cpp)
abdrd50_add_test(D50AudioThreadSafetyTests Tests/D50AudioThreadSafetyTests.cpp)
abdrd50_add_test(D50Mt32DeferredSysexTests Tests/D50Mt32DeferredSysexTests.cpp)
abdrd50_add_test(ABDRD50_DrySmoke Tests/D50DrySmoke.cpp)
abdrd50_add_test(ABDRD50_NativeParity Tests/D50NativeParity.cpp)
