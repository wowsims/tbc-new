package core

import (
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestHardcastPushback(t *testing.T) {
	ms := time.Millisecond

	tests := []struct {
		name       string
		castTime   time.Duration
		hits       []time.Duration // Times since cast start.
		wantDelays []time.Duration
	}{
		{
			name:       "full step after a second",
			castTime:   3000 * ms,
			hits:       []time.Duration{1500 * ms},
			wantDelays: []time.Duration{1000 * ms},
		},
		{
			name:       "capped by time cast",
			castTime:   3000 * ms,
			hits:       []time.Duration{508 * ms},
			wantDelays: []time.Duration{508 * ms},
		},
		{
			// Seed of Corruption: 182 + min(800, 560-182) = 560.
			name:       "cap counts pushback already taken",
			castTime:   2000 * ms,
			hits:       []time.Duration{182 * ms, 560 * ms},
			wantDelays: []time.Duration{182 * ms, 378 * ms},
		},
		{
			// Steady Shot: 585 + min(800, 1220-585) = 1220.
			name:       "second hit capped",
			castTime:   1500 * ms,
			hits:       []time.Duration{585 * ms, 1220 * ms},
			wantDelays: []time.Duration{585 * ms, 635 * ms},
		},
		{
			name:       "steps down to 0.2s",
			castTime:   10000 * ms,
			hits:       []time.Duration{5000 * ms, 5100 * ms, 5200 * ms, 5300 * ms, 5400 * ms, 5500 * ms, 5600 * ms},
			wantDelays: []time.Duration{1000 * ms, 800 * ms, 600 * ms, 400 * ms, 200 * ms, 200 * ms, 200 * ms},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			hc := Hardcast{Expires: test.castTime, CastTime: test.castTime}
			for i, hit := range test.hits {
				if hc.Expires <= hit {
					t.Fatalf("hit %d at %s lands after the cast ended at %s", i, hit, hc.Expires)
				}
				if got := hc.pushback(hit); got != test.wantDelays[i] {
					t.Fatalf("hit %d at %s: pushback %s, want %s", i, hit, got, test.wantDelays[i])
				}
			}
		})
	}
}

// A tanking fake warrior channeling a 10-tick, 1 s channel from 0, its ticks and its end recorded, and an enemy
// spell that hits the warrior for 100 Fire damage.
type channelPushbackTest struct {
	*schedTest
	channel, hit      *Spell
	ticks, channelEnd []time.Duration
}

func newChannelPushbackTest(t *testing.T, flags SpellFlag) *channelPushbackTest {
	t.Helper()
	request := fakeRageSimRequest()
	request.Raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	cp := &channelPushbackTest{schedTest: &schedTest{}}
	var registered []*Spell
	cp.sim, cp.fw, _ = setupFakeRageRotationFrom(request, func(char *Character) {
		before := len(char.Spellbook)
		cp.channel = char.RegisterSpell(SpellConfig{
			ActionID:    ActionID{SpellID: 910460},
			SpellSchool: SpellSchoolShadow,
			ProcMask:    ProcMaskSpellDamage,
			Flags:       SpellFlagAPL | SpellFlagChanneled | flags,
			Cast:        CastConfig{DefaultCast: Cast{GCD: GCDDefault}, IgnoreHaste: true},
			Dot: DotConfig{
				Aura: Aura{
					Label:    "Pushed Channel",
					OnExpire: func(_ *Aura, sim *Simulation) { cp.channelEnd = append(cp.channelEnd, sim.CurrentTime) },
				},
				NumberOfTicks: 10,
				TickLength:    time.Second,
				OnTick:        func(sim *Simulation, _ *Unit, _ *Dot) { cp.ticks = append(cp.ticks, sim.CurrentTime) },
			},
			ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) { spell.Dot(target).Apply(sim) },
		})
		registered = char.Spellbook[before:]
	})
	if !cp.fw.Metrics.isTanking {
		t.Fatalf("test setup: the warrior should be tanking")
	}
	for _, spell := range registered {
		spell.finalize()
	}
	cp.hit = cp.sim.Encounter.AllTargetUnits[0].RegisterSpell(SpellConfig{
		ActionID:         ActionID{SpellID: 910461},
		SpellSchool:      SpellSchoolFire,
		DefenseType:      DefenseTypeMagic,
		ProcMask:         ProcMaskSpellDamage,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
			spell.CalcAndDealDamage(sim, target, 100, spell.OutcomeAlwaysHit)
		},
	})
	cp.hit.finalize()
	cp.rot = cp.fw.Rotation
	cp.sim.Cleanup()
	cp.sim.Reset()
	return cp
}

// Each hit cuts a third of the full channel (EV-0002), its ticks with it, and ends the channel when no tick is
// left before the new end; a channel without the pushback flag runs on.
func TestHitsCutAChannelByAThird(t *testing.T) {
	third := 10 * time.Second / 3
	const hitLands = 10 * time.Millisecond // The enemy's hit lands a spell batch after its cast.
	ms := func(values ...int) []time.Duration {
		return MapSlice(values, func(v int) time.Duration { return time.Duration(v) * time.Millisecond })
	}
	for _, tc := range []struct {
		name  string
		flags SpellFlag
		hits  []time.Duration
		end   time.Duration
		ticks int
	}{
		{name: "one hit cuts a third", flags: SpellFlagChannelPushback, hits: ms(3360), end: 10*time.Second - third, ticks: 6},
		{name: "a second hit cuts a third of the full channel and ends it", flags: SpellFlagChannelPushback, hits: ms(1500, 3500), end: 3500*time.Millisecond + hitLands, ticks: 3},
		{name: "two early hits cut two thirds", flags: SpellFlagChannelPushback, hits: ms(500, 1500), end: 10*time.Second - 2*third, ticks: 3},
		{name: "a hit in the last third ends it", flags: SpellFlagChannelPushback, hits: ms(8200), end: 8200*time.Millisecond + hitLands, ticks: 8},
		{name: "a channel the game files leave uncut", hits: ms(3360), end: 10 * time.Second, ticks: 10},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cp := newChannelPushbackTest(t, tc.flags)
			cp.start()
			cp.fw.AutoAttacks.CancelAutoSwing(cp.sim)
			cp.sim.Encounter.AllTargetUnits[0].AutoAttacks.CancelAutoSwing(cp.sim)
			cp.channel.Cast(cp.sim, cp.fw.CurrentTarget)
			for _, at := range tc.hits {
				cp.runUntil(at)
				cp.hit.Cast(cp.sim, &cp.fw.Unit)
			}
			cp.runUntil(11 * time.Second)

			if len(cp.channelEnd) != 1 || cp.channelEnd[0] != tc.end || len(cp.ticks) != tc.ticks {
				t.Errorf("channel ended at %v after %d ticks, want %v after %d", cp.channelEnd, len(cp.ticks), tc.end, tc.ticks)
			}
		})
	}
}

// The rotation acts again at the new end of a channel a hit cut short.
func TestRotationActsAtTheEndOfACutChannel(t *testing.T) {
	cp := newChannelPushbackTest(t, SpellFlagChannelPushback)
	after := &timedStubAction{readyAt: 2 * time.Second}
	cp.start(after)
	cp.fw.AutoAttacks.CancelAutoSwing(cp.sim)
	cp.sim.Encounter.AllTargetUnits[0].AutoAttacks.CancelAutoSwing(cp.sim)
	cp.channel.Cast(cp.sim, cp.fw.CurrentTarget)
	cp.runUntil(3360 * time.Millisecond)
	cp.hit.Cast(cp.sim, &cp.fw.Unit)
	cp.runUntil(11 * time.Second)

	end := 10*time.Second - 10*time.Second/3
	if !slices.Equal(cp.channelEnd, []time.Duration{end}) || !slices.Equal(after.ranAt, []time.Duration{end}) {
		t.Fatalf("the channel should end at %v and the rotation act then, ended at %v, the action ran at %v", end, cp.channelEnd, after.ranAt)
	}
}
