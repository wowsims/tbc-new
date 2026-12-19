package core

import (
	"fmt"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func TestOnUseBuffDropsWhenItsItemIsSwappedOff(t *testing.T) {
	const onUseMaceID, plainMaceID, hasteSpellID int32 = 990911, 990912, 990913

	// A swap in combat changes only the weapon slots, so the on-use is on a weapon.
	twoHander := func(id int32) *proto.SimItem {
		return &proto.SimItem{
			Id:             id,
			Name:           "Test Swap Mace",
			Type:           proto.ItemType_ItemTypeWeapon,
			WeaponType:     proto.WeaponType_WeaponTypeMace,
			HandType:       proto.HandType_HandTypeTwoHand,
			WeaponSpeed:    3.5,
			ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {WeaponDamageMin: 100, WeaponDamageMax: 150}},
		}
	}
	addToDatabase(&proto.SimDatabase{Items: []*proto.SimItem{twoHander(onUseMaceID), twoHander(plainMaceID)}})

	// The spell is keyed by the item and its aura by its own spell, as an on-use buff registers them.
	NewItemEffect(onUseMaceID, func(agent Agent) {
		character := agent.GetCharacter()
		aura := character.RegisterAura(Aura{
			Label:    "Test Swap Haste",
			ActionID: ActionID{SpellID: hasteSpellID},
			Duration: time.Second * 20,
		})
		spell := character.RegisterSpell(SpellConfig{
			ItemID:          onUseMaceID,
			Flags:           SpellFlagNoOnCastComplete,
			RelatedSelfBuff: aura,
			Cast:            CastConfig{CD: Cooldown{Timer: character.NewTimer(), Duration: time.Minute * 3}},
			ApplyEffects: func(sim *Simulation, _ *Unit, _ *Spell) {
				aura.Activate(sim)
			},
		})
		character.AddMajorCooldown(MajorCooldown{Spell: spell, Type: CooldownTypeDPS})
	})

	withMainHand := func(id int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotMainHand+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: id}
		return items
	}
	sim := NewSim(&proto.RaidSimRequest{
		Raid: SinglePlayerRaidProto(&proto.Player{
			Name:           "Swap Tester",
			Class:          proto.Class_ClassWarrior,
			Race:           proto.Race_RaceHuman,
			Buffs:          &proto.IndividualBuffs{},
			Spec:           &proto.Player_DpsWarrior{},
			Equipment:      &proto.EquipmentSpec{Items: withMainHand(onUseMaceID)},
			EnableItemSwap: true,
			ItemSwap:       &proto.ItemSwap{Items: withMainHand(plainMaceID)},
			Rotation:       &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, &proto.PartyBuffs{}, nil, nil),
		Encounter:  &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	character := sim.Raid.Parties[0].Players[0].GetCharacter()

	use := character.GetSpell(ActionID{ItemID: onUseMaceID})
	if use == nil {
		t.Fatal("the on-use mace has no use")
	}
	if !use.Cast(sim, character.CurrentTarget) {
		t.Fatal("the on-use did not cast")
	}
	haste := character.GetAuraByID(ActionID{SpellID: hasteSpellID})
	if !haste.IsActive() {
		t.Fatal("haste aura is not up after the use")
	}

	character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	if haste.IsActive() {
		t.Fatal("haste aura stayed up after its mace was swapped off")
	}
}

// The off hand first swings half its weapon speed after the main hand, random melee offset at the pull included,
// whether it is held from the start or a prepull swap equips it.
func TestPrepullOffHandSwapOpensHalfASwingAfterTheMainHand(t *testing.T) {
	dualWield := WeaponTestSlots(WeaponTestSwordID, WeaponTestDaggerID, 0)
	swapToDualWield := []*proto.APLPrepullAction{{DoAtValue: constValue("-5s"), Action: &proto.APLAction{
		Action: &proto.APLAction_ItemSwap{ItemSwap: &proto.APLActionItemSwap{SwapSet: proto.APLActionItemSwap_Swap1}},
	}}}

	for _, tc := range []struct {
		name    string
		raid    *proto.Raid
		prepull []*proto.APLPrepullAction
	}{
		{"held from the start", weaponTestRaid(proto.Race_RaceHuman, dualWield, nil), nil},
		{"swapped in before the pull", weaponTestRaid(proto.Race_RaceHuman, WeaponTestSlots(WeaponTestSwordID, 0, 0), dualWield), swapToDualWield},
	} {
		tc.raid.Parties[0].Players[0].Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PrepullActions: tc.prepull}
		sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: tc.raid, Encounter: weaponTestEncounter()}, simsignals.CreateSignals())
		aa := &sim.Raid.Parties[0].Players[0].GetCharacter().AutoAttacks

		sim.Reset()
		if aa.IsDualWielding != (tc.prepull == nil) {
			t.Fatalf("%s: dual wielding at the reset = %v", tc.name, aa.IsDualWielding)
		}
		sim.PrePull()
		stepSwingSim(t, sim, 0)
		halfSwing := DurationFromSeconds(aa.OH().SwingSpeed / 2)
		if got := aa.OffhandPreviousSwing(); got != -aa.OffhandSwingSpeed() {
			t.Errorf("%s: off hand's last swing at the pull %v, want %v, a full swing before the fight", tc.name, got, -aa.OffhandSwingSpeed())
		}
		stepSwingSim(t, sim, halfSwing+100*time.Millisecond)

		mainHand := aa.MainhandPreviousSwing()
		if mainHand <= 0 {
			t.Fatalf("%s: main hand first swung at %v, want it after the pull by a random melee offset", tc.name, mainHand)
		}
		if got := aa.OffhandPreviousSwing(); got != mainHand+halfSwing {
			t.Errorf("%s: off hand first swung at %v, want %v, half its speed after the main hand at %v", tc.name, got, mainHand+halfSwing, mainHand)
		}
	}
}

// A set swapped in before the pull stays on until an Item Swap: Main runs. The prepull swap warns when nothing swaps
// back.
func TestPrepullSwapStaysOnIntoTheFight(t *testing.T) {
	swapTo := func(set proto.APLActionItemSwap_SwapSet) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_ItemSwap{ItemSwap: &proto.APLActionItemSwap{SwapSet: set}}}
	}
	prepullSwapTo := func(set proto.APLActionItemSwap_SwapSet, doAt string) *proto.APLPrepullAction {
		return &proto.APLPrepullAction{DoAtValue: constValue(doAt), Action: swapTo(set)}
	}
	swapAway := prepullSwapTo(proto.APLActionItemSwap_Swap1, "-5s")
	swapBackGroup := []*proto.APLGroup{{Name: "swap back", Actions: []*proto.APLListItem{{Action: swapTo(proto.APLActionItemSwap_Main)}}}}
	swapBackGroupRef := func(hide bool) []*proto.APLListItem {
		return []*proto.APLListItem{{Hide: hide, Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{
			GroupReference: &proto.APLActionGroupReference{GroupName: "swap back"},
		}}}}
	}

	sequence := func(steps ...proto.APLActionItemSwap_SwapSet) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{
			Actions: MapSlice(steps, swapTo),
		}}}
	}
	mainThenAwayGroup := []*proto.APLGroup{{Name: "main then away", Actions: []*proto.APLListItem{
		{Action: swapTo(proto.APLActionItemSwap_Main)},
		{Action: swapTo(proto.APLActionItemSwap_Swap1)},
	}}}
	mainThenAwayGroupRef := func(doAt string) *proto.APLPrepullAction {
		return &proto.APLPrepullAction{DoAtValue: constValue(doAt), Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{
			GroupReference: &proto.APLActionGroupReference{GroupName: "main then away"},
		}}}
	}

	cases := []struct {
		name                     string
		rotation                 *proto.APLRotation
		wantWarning, wantSwapped bool
		warnRow                  int // The prepull row that warns.
	}{
		{"no swap back", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway},
		}, true, true, 0},
		{"swap back in the priority list", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway},
			PriorityList:   []*proto.APLListItem{{Action: swapTo(proto.APLActionItemSwap_Main)}},
		}, false, true, 0},
		{"swap back in a group", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway},
			PriorityList:   swapBackGroupRef(false),
			Groups:         swapBackGroup,
		}, false, true, 0},
		{"swap back only in a hidden group", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway},
			PriorityList:   swapBackGroupRef(true),
			Groups:         swapBackGroup,
		}, true, true, 0},
		{"swap back in the prepull", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway, prepullSwapTo(proto.APLActionItemSwap_Main, "-1s")},
		}, false, false, 0},
		{"swap to main before the prepull swap", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway, prepullSwapTo(proto.APLActionItemSwap_Main, "-10s")},
		}, true, true, 0},
		{"swap back in the prepull, listed first", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{prepullSwapTo(proto.APLActionItemSwap_Main, "-1s"), swapAway},
		}, false, false, 0},
		{"swap to main before the prepull swap, listed second", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{prepullSwapTo(proto.APLActionItemSwap_Main, "-10s"), swapAway},
		}, true, true, 1},
		// A group runs its first ready line. Item Swap: Main is not ready while the main set is on, so away it swaps.
		{"group of main then away, from the main set", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{mainThenAwayGroupRef("-5s")},
			Groups:         mainThenAwayGroup,
		}, true, true, 0},
		// With the swapped set on, the same group's Item Swap: Main is ready and runs.
		{"group of main then away, from the swapped set", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{swapAway, mainThenAwayGroupRef("-1s")},
			Groups:         mainThenAwayGroup,
		}, false, false, 0},
		// A group line that references a group is ready when one of its lines is.
		{"group referencing a group that swaps away", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{{DoAtValue: constValue("-5s"), Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{
				GroupReference: &proto.APLActionGroupReference{GroupName: "outer"},
			}}}},
			Groups: []*proto.APLGroup{
				{Name: "outer", Actions: []*proto.APLListItem{{Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{
					GroupReference: &proto.APLActionGroupReference{GroupName: "inner"},
				}}}}},
				{Name: "inner", Actions: []*proto.APLListItem{{Action: swapTo(proto.APLActionItemSwap_Swap1)}}},
			},
		}, true, true, 0},
		// A Strict Sequence line ready by its first step takes the group's turn, but its steps run in the fight.
		{"group with a strict sequence ahead of a swap away", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{{DoAtValue: constValue("-5s"), Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{
				GroupReference: &proto.APLActionGroupReference{GroupName: "strict then away"},
			}}}},
			Groups: []*proto.APLGroup{{Name: "strict then away", Actions: []*proto.APLListItem{
				{Action: &proto.APLAction{Action: &proto.APLAction_StrictSequence{StrictSequence: &proto.APLActionStrictSequence{
					Actions: []*proto.APLAction{swapTo(proto.APLActionItemSwap_Swap1)},
				}}}},
				{Action: swapTo(proto.APLActionItemSwap_Swap1)},
			}}},
		}, false, false, 0},
		// A Sequence runs only its first step before the pull.
		{"sequence of main then away", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{{DoAtValue: constValue("-5s"), Action: sequence(proto.APLActionItemSwap_Main, proto.APLActionItemSwap_Swap1)}},
		}, false, false, 0},
		{"sequence of away then main", &proto.APLRotation{
			PrepullActions: []*proto.APLPrepullAction{{DoAtValue: constValue("-5s"), Action: sequence(proto.APLActionItemSwap_Swap1, proto.APLActionItemSwap_Main)}},
		}, true, true, 0},
	}
	for _, tc := range cases {
		tc.rotation.Type = proto.APLRotation_TypeAPL
		// The sword swings slower than the dagger, so the swings show which one is in hand.
		raid := weaponTestRaid(proto.Race_RaceHuman, WeaponTestSlots(WeaponTestSwordID, 0, 0), WeaponTestSlots(WeaponTestDaggerID, 0, 0))
		raid.Parties[0].Players[0].Rotation = tc.rotation
		sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: raid, Encounter: weaponTestEncounter()}, simsignals.CreateSignals())
		character := sim.Raid.Parties[0].Players[0].GetCharacter()

		for row, validations := range character.Rotation.prepullValidations {
			var wantMessages []string
			if tc.wantWarning && row == tc.warnRow {
				wantMessages = []string{"Nothing swaps back to the main set"}
			}
			wantWarnings(t, fmt.Sprintf("%s, prepull row %d", tc.name, row), validations, wantMessages...)
		}

		sim.Reset()
		sim.PrePull()
		stepSwingSim(t, sim, 0)
		if got := character.ItemSwap.IsSwapped(); got != tc.wantSwapped {
			t.Errorf("%s: swapped at the pull = %v, want %v", tc.name, got, tc.wantSwapped)
		}
		if got, want := character.AutoAttacks.MH().SwingSpeed, Ternary(tc.wantSwapped, 1.8, 2.6); got != want {
			t.Errorf("%s: main-hand swing speed at the pull = %v, want %v", tc.name, got, want)
		}
	}
}

// A set a prepull swap equips and nothing swaps back comes off at the iteration's end, so every iteration starts from
// the main set and swaps the same way.
func TestPrepullSwapComesOffAtTheIterationEnd(t *testing.T) {
	raid := weaponTestRaid(proto.Race_RaceHuman, WeaponTestSlots(WeaponTestSwordID, 0, 0), WeaponTestSlots(WeaponTestDaggerID, WeaponTestDaggerID, 0))
	raid.Parties[0].Players[0].Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PrepullActions: []*proto.APLPrepullAction{{
		DoAtValue: constValue("-5s"),
		Action:    &proto.APLAction{Action: &proto.APLAction_ItemSwap{ItemSwap: &proto.APLActionItemSwap{SwapSet: proto.APLActionItemSwap_Swap1}}},
	}}}
	sim := NewSim(&proto.RaidSimRequest{SimOptions: &proto.SimOptions{RandomSeed: 1}, Raid: raid, Encounter: weaponTestEncounter()}, simsignals.CreateSignals())
	character := sim.Raid.Parties[0].Players[0].GetCharacter()
	aa := &character.AutoAttacks

	type state struct {
		swapped, dualWielding bool
		mainHandSpeed         float64
		offHandLastSwing      time.Duration
		stats                 string
	}
	stateNow := func() state {
		return state{character.ItemSwap.IsSwapped(), aa.IsDualWielding, aa.MH().SwingSpeed, aa.OffhandPreviousSwing(), character.GetStats().String()}
	}

	var atReset, atPull []state
	for range 2 {
		sim.Reset()
		atReset = append(atReset, stateNow())
		sim.PrePull()
		stepSwingSim(t, sim, 0)
		atPull = append(atPull, stateNow())
		stepSwingSim(t, sim, 10*time.Second)
		sim.Cleanup()
	}

	if atReset[0].swapped || atReset[0].dualWielding || atReset[0].mainHandSpeed != 2.6 {
		t.Errorf("first reset = %+v, want the main set: not swapped, the sword alone", atReset[0])
	}
	if !atPull[0].swapped || !atPull[0].dualWielding || atPull[0].mainHandSpeed != 1.8 {
		t.Errorf("first pull = %+v, want the swapped set: two daggers", atPull[0])
	}
	if atReset[1] != atReset[0] {
		t.Errorf("second reset = %+v, want the first one's %+v", atReset[1], atReset[0])
	}
	if atPull[1] != atPull[0] {
		t.Errorf("second pull = %+v, want the first one's %+v", atPull[1], atPull[0])
	}
}
