#pragma once
// D50MidiFxSmoke.h — Unit tests for abd::midi_fx RT-safe MIDI processors and MidiFxChain.

#include "SynthCore/MidiEffects/MidiEffects.h"
#include <cmath>
#include <cstdio>

namespace abd::d50::test
{

template <typename CheckFn>
inline void runMidiFxSmokeTests(CheckFn&& check)
{
    using namespace abd::midi_fx;

    // 1. MidiVelocityShaper
    MidiVelocityShaper vel;
    vel.setParameters(true, MidiVelocityShaper::Curve::kFixed, 20, 110, 90);
    const float vFixed = vel.processVelocity(0.2f);
    check(std::abs(vFixed - (90.0f / 127.0f)) < 0.01f, "MidiVelocityShaper fixed velocity matches target");
    vel.setParameters(true, MidiVelocityShaper::Curve::kSoft, 1, 127, 100);
    check(vel.processVelocity(0.25f) > 0.45f, "MidiVelocityShaper soft curve boosts low velocity");

    // 2. MidiScaleHarmonizer (C Major + 3rd)
    MidiScaleHarmonizer scale;
    scale.setParameters(true, 0, MidiScaleHarmonizer::ScaleType::kMajor, MidiScaleHarmonizer::HarmonyMode::kThird, 0.7f);
    int noteOns = 0, noteOffs = 0, snapped = -1, harm = -1;
    scale.noteOn(61, 0.8f, [&](int n, float, bool on) {
        if (on) { if (noteOns == 0) snapped = n; else harm = n; ++noteOns; }
    });
    scale.noteOff(61, [&](int, float, bool on) { if (!on) ++noteOffs; });
    check(noteOns == 2 && noteOffs == 2 && (snapped == 60 || snapped == 62) && harm > snapped,
          "MidiScaleHarmonizer snaps chromatic note to Major and pairs NoteOff");

    // 3. MidiStrummer
    MidiStrummer strum;
    strum.prepare(48000.0);
    strum.setParameters(true, MidiStrummer::Direction::kDown, 20.0f, -10.0f);
    int strumImmediate = 0, strumDelayed = 0;
    strum.noteOn(60, 0.9f, [&](int, float, bool on) { if (on) ++strumImmediate; });
    strum.noteOn(64, 0.9f, [&](int, float, bool on) { if (on) ++strumImmediate; });
    strum.process(1200, [&](int, float, bool on) { if (on) ++strumDelayed; });
    check(strumImmediate == 1 && strumDelayed == 1, "MidiStrummer staggers chord cluster notes");

    // 4. MidiHumanizer
    MidiHumanizer hum;
    hum.prepare(48000.0);
    hum.setSeed(12345u);
    hum.setParameters(true, 10.0f, 12);
    int humCount = 0;
    hum.noteOn(60, 0.7f, [&](int, float, bool on) { if (on) ++humCount; });
    hum.process(600, [&](int, float, bool on) { if (on) ++humCount; });
    check(humCount == 1, "MidiHumanizer emits deterministic delayed/humanized NoteOn");

    // 5. MidiNoteRepeat
    MidiNoteRepeat rep;
    rep.prepare(48000.0);
    rep.setParameters(true, MidiNoteRepeat::Rate::k1_16, 50.0f, 120.0); // 125ms = 6000 samples
    int repOn = 0, repOff = 0;
    rep.noteOn(60, 0.8f, [&](int, float, bool on) { if (on) ++repOn; else ++repOff; });
    rep.process(6500, [&](int, float, bool on) { if (on) ++repOn; else ++repOff; });
    rep.noteOff(60, [&](int, float, bool on) { if (on) ++repOn; else ++repOff; });
    check(repOn >= 2 && repOff >= 1, "MidiNoteRepeat retriggers held note cleanly");

    // 6. MidiFxChain with bypassChase=true
    MidiFxChain chain;
    chain.prepare(48000.0);
    chain.setBypassChase(true);
    chain.chase().setParameters(true, MidiChaseDelay::Mode::kUpperLower, 40.0f, 0.8f);
    int chainCount = 0;
    chain.noteOn(60, 0.8f, [&](int, float, bool on) { if (on) ++chainCount; });
    chain.process(4000, [&](int, float, bool on) { if (on) ++chainCount; });
    check(chainCount == 1, "MidiFxChain skips inner Chase when bypassChase is true");
}

} // namespace abd::d50::test
