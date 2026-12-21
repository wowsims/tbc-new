package database

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// Band of the Eternal Sage (35084) and Quagmirran's Eye (33370) carry the same harmful-spell proc
// mask, but the Band procs on the landed hit and not on a miss or a resist, where Quagmirran's Eye
// procs on the cast (EV-0023). Each tooltip is fed through the generator and the resulting trigger
// is fired with a miss, a landed hit and a bare cast completion.
func TestSpellMaskProcCallbacks(t *testing.T) {
	cases := []struct {
		name    string
		tooltip string
		onMiss  bool
		onHit   bool
		onCast  bool
	}{
		{"Band of the Eternal Sage", "Your offensive spells have a chance on hit to increase your spell damage by 95 for 10 secs.", false, true, false},
		{"Quagmirran's Eye", "Your harmful spells have a chance to increase your spell haste rating by 320 for 6 secs.", false, false, true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			spell := &dbc.Spell{ProcTypeMask: []int{dbc.PROC_FLAG_DEAL_HARMFUL_SPELL}}
			info, supported := BuildSpellProcInfo(spell, tc.tooltip, 0)
			if !supported {
				t.Fatal("proc not supported")
			}

			fired := 0
			unit := &core.Unit{}
			aura := &core.Aura{Unit: unit}
			aura.AttachProcTriggerCallback(unit, core.ProcTrigger{
				Callback:           info.Callback,
				ProcMask:           info.ProcMask,
				Outcome:            info.Outcome,
				RequireDamageDealt: info.RequireDamageDealt,
				TriggerImmediately: true,
				Handler:            func(*core.Simulation, *core.Spell, *core.SpellResult) { fired++ },
			})

			cast := &core.Spell{ProcMask: core.ProcMaskSpellDamage}
			fire := func(outcome core.HitOutcome, damage float64) int {
				fired = 0
				if aura.OnSpellHitDealt != nil {
					aura.OnSpellHitDealt(aura, nil, cast, &core.SpellResult{Outcome: outcome, Damage: damage})
				}
				return fired
			}

			if got := fire(core.OutcomeMiss, 0) > 0; got != tc.onMiss {
				t.Errorf("miss: fired=%v, want %v", got, tc.onMiss)
			}
			if got := fire(core.OutcomeHit, 1000) > 0; got != tc.onHit {
				t.Errorf("landed hit: fired=%v, want %v", got, tc.onHit)
			}

			fired = 0
			if aura.OnCastComplete != nil {
				aura.OnCastComplete(aura, nil, cast)
			}
			if got := fired > 0; got != tc.onCast {
				t.Errorf("cast completion: fired=%v, want %v", got, tc.onCast)
			}
		})
	}
}

// A "Chance on hit" item effect rolls on a landed hit that deals no damage, such as the Sunder Armor of a Devastate
// (EV-0042). An aura proc with the same shape still asks for damage.
func TestWeaponProcNeedsNoDamage(t *testing.T) {
	for _, isWeaponProc := range []bool{true, false} {
		info, supported := BuildSpellProcInfo(&dbc.Spell{}, "Increases your haste rating by 212 for 10s.", proto.ItemType_ItemTypeWeapon)
		if !supported {
			t.Fatal("proc not supported")
		}
		info.setIsWeaponProc(isWeaponProc)

		fired := 0
		unit := &core.Unit{}
		aura := &core.Aura{Unit: unit}
		aura.AttachProcTriggerCallback(unit, core.ProcTrigger{
			Callback:           info.Callback,
			ProcMask:           info.ProcMask,
			Outcome:            info.Outcome,
			RequireDamageDealt: info.RequireDamageDealt,
			IsWeaponProc:       info.IsWeaponProc,
			TriggerImmediately: true,
			Handler:            func(*core.Simulation, *core.Spell, *core.SpellResult) { fired++ },
		})
		sunder := &core.Spell{ProcMask: core.ProcMaskMeleeMHSpecial}

		aura.OnSpellHitDealt(aura, nil, sunder, &core.SpellResult{Outcome: core.OutcomeHit})
		if got := fired > 0; got != isWeaponProc {
			t.Errorf("weapon proc %v, landed hit without damage: fired=%v, want %v", isWeaponProc, got, isWeaponProc)
		}
		fired = 0
		aura.OnSpellHitDealt(aura, nil, sunder, &core.SpellResult{Outcome: core.OutcomeMiss})
		if fired > 0 {
			t.Errorf("weapon proc %v: fired on a miss", isWeaponProc)
		}
	}
}
