package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// With a reaction range, each rotation pass reads its own reaction, evenly spread across the range, and a second look
// at the same instant reads the same one; the next iteration starts back in the middle of it. Without a range the
// reaction stays the setting.
func TestReactionRangeDrawsOnEachRotationPass(t *testing.T) {
	const low, high = 150 * time.Millisecond, 350 * time.Millisecond
	for _, top := range []time.Duration{0, high} {
		request := fakeRageSimRequest()
		request.Raid.Parties[0].Players[0].ReactionTimeMs = int32(low.Milliseconds())
		request.Raid.Parties[0].Players[0].ReactionTimeMaxMs = int32(top.Milliseconds())
		sim, fw, rot := setupFakeRageRotationFrom(request, func(*Character) {})
		inputDelay := rot.newValueInputDelay(&proto.APLValueInputDelay{}, nil)
		want := low
		if top != 0 {
			want = (low + high) / 2
		}

		const passes = 2000
		var sum time.Duration
		seen := map[time.Duration]bool{}
		for i := range passes {
			sim.CurrentTime = time.Duration(i+1) * 10 * time.Second
			rot.DoNextAction(sim)
			got := inputDelay.GetDuration(sim)
			if got < low || got > max(low, top) {
				t.Fatalf("up to %v: pass %d reads %v, want %v to %v", top, i, got, low, max(low, top))
			}
			rot.DoNextAction(sim) // another event at the same instant, as an Auto Shot's swing follows its damage
			if again := inputDelay.GetDuration(sim); again != got {
				t.Fatalf("up to %v: pass %d reads %v, and a second look at the same instant %v", top, i, got, again)
			}
			sum += got
			seen[got] = true
		}
		if mean := sum / passes; (mean - want).Abs() > 10*time.Millisecond {
			t.Errorf("up to %v: the passes average %v, want about %v", top, mean, want)
		}
		if top != 0 && len(seen) < passes/2 {
			t.Errorf("up to %v: the passes read only %d different reactions", top, len(seen))
		}

		sim.Cleanup()
		sim.Reset()
		if fw.ReactionTime != want {
			t.Errorf("up to %v: the next iteration starts on %v, want %v", top, fw.ReactionTime, want)
		}
	}
}

// With a range, each channel draws its clip delay once: its ticks and the wait after its end read the draw, and
// channel_clip_delay reads the middle between channels. Without a range every channel keeps the setting.
func TestChannelClipDelayIsDrawnOncePerChannel(t *testing.T) {
	const low, high = 100 * time.Millisecond, 250 * time.Millisecond
	for _, top := range []time.Duration{0, high} {
		var clip APLValue
		var castAt []time.Duration
		var tickReads [][]time.Duration // The value each tick of each channel reads.
		var betweenReads []time.Duration
		var channel *Spell
		st := newSchedTest(func(st *schedTest, char *Character) {
			channel = char.RegisterSpell(SpellConfig{
				ActionID: ActionID{SpellID: 910460},
				Flags:    SpellFlagAPL | SpellFlagChanneled,
				Cast:     CastConfig{DefaultCast: Cast{GCD: GCDDefault}, IgnoreHaste: true},
				Dot: DotConfig{
					Aura:          Aura{Label: "Test Channel"},
					NumberOfTicks: 3,
					TickLength:    time.Second,
					OnTick: func(sim *Simulation, _ *Unit, _ *Dot) {
						tickReads[len(tickReads)-1] = append(tickReads[len(tickReads)-1], clip.GetDuration(sim))
					},
				},
				ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
					// The channel before this one has ended and this one has not started.
					betweenReads = append(betweenReads, clip.GetDuration(sim))
					castAt = append(castAt, sim.CurrentTime)
					tickReads = append(tickReads, nil)
					spell.Dot(target).Apply(sim)
				},
			})
		})
		st.fw.ChannelClipDelay, st.fw.channelClipDelayMax = low, top
		clip = st.rot.newValueChannelClipDelay(&proto.APLValueChannelClipDelay{}, nil)
		between := low
		if top != 0 {
			between = (low + high) / 2
		}
		st.start(st.rot.newActionChannelSpell(&proto.APLActionChannelSpell{SpellId: channel.ActionID.ToProto()}))
		st.runUntil(150 * time.Second)

		if len(castAt) < 40 {
			t.Fatalf("up to %v: the channel went off %d times in 150 s, want over 40", top, len(castAt))
		}
		seen := map[time.Duration]bool{}
		for i := range len(castAt) - 1 {
			reads := tickReads[i]
			if len(reads) != 3 {
				t.Fatalf("up to %v: channel %d ticks %d times, want 3", top, i, len(reads))
			}
			drawn := reads[0]
			if drawn < low || drawn > max(low, top) {
				t.Fatalf("up to %v: channel %d draws %v, want %v to %v", top, i, drawn, low, max(low, top))
			}
			for _, read := range reads {
				if read != drawn {
					t.Fatalf("up to %v: channel %d reads %v at its ticks, want %v at each", top, i, reads, drawn)
				}
			}
			if wait := castAt[i+1] - castAt[i] - 3*time.Second; wait != drawn {
				t.Errorf("up to %v: the cast after channel %d waits %v, want its draw %v", top, i, wait, drawn)
			}
			seen[drawn] = true
		}
		for i, read := range betweenReads {
			if read != between {
				t.Fatalf("up to %v: channel_clip_delay reads %v before channel %d starts, want %v", top, read, i, between)
			}
		}
		if top == 0 && len(seen) != 1 {
			t.Errorf("no range: the channels draw %d clip delays, want the setting alone", len(seen))
		}
		if top != 0 && len(seen) < len(castAt)/2 {
			t.Errorf("up to %v: %d channels draw only %d different clip delays", top, len(castAt)-1, len(seen))
		}
	}
}
