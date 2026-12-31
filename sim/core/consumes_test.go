package core

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func selectedIDs(consumes *proto.ConsumesSpec) []int32 {
	character := &Character{Consumables: consumes}
	return character.SelectedConsumableIDs()
}

func TestSelectedConsumableIDs(t *testing.T) {
	const (
		offensivePot int32 = 990411 + iota
		resourcePot
		defensivePot
		listedPot
		flask
		battleElixir
		guardianElixir
		food
		explosive
		mhImbue
		ohImbue
		swapMhImbue
		conjured
		listedConjured
		extra1
		extra2
	)
	consumes := &proto.ConsumesSpec{
		ResourcePotId:    resourcePot,
		DefensivePotId:   defensivePot,
		OffensivePotId:   offensivePot,
		Potions:          []int32{offensivePot, listedPot},
		FlaskId:          flask,
		BattleElixirId:   battleElixir,
		GuardianElixirId: guardianElixir,
		FoodId:           food,
		ExplosiveId:      explosive,
		MhImbueId:        mhImbue,
		OhImbueId:        ohImbue,
		SwapMhImbueId:    swapMhImbue,
		SwapOhImbueId:    ohImbue,
		ConjuredId:       conjured,
		ConjuredItems:    []int32{listedConjured, conjured},
		ExtraIds:         []int32{extra1, extra2},
	}
	others := []int32{food, mhImbue, ohImbue, swapMhImbue, extra1, extra2,
		offensivePot, resourcePot, defensivePot, listedPot, conjured, listedConjured, explosive}
	if got, want := selectedIDs(consumes), append([]int32{flask}, others...); !slices.Equal(got, want) {
		t.Errorf("selected %v with a flask, want %v", got, want)
	}
	consumes.FlaskId = 0
	if got, want := selectedIDs(consumes), append([]int32{battleElixir, guardianElixir}, others...); !slices.Equal(got, want) {
		t.Errorf("selected %v without a flask, want %v", got, want)
	}
}

func TestSelectedConsumableIDsKeepTheFirstOfEachGroup(t *testing.T) {
	const agilityV, agilityIV, strengthV, ungrouped = 990401, 990402, 990403, 990404
	addToDatabase(&proto.SimDatabase{Consumables: []*proto.Consumable{
		{Id: agilityV, GroupKey: "scroll 29/1"},
		{Id: agilityIV, GroupKey: "scroll 29/1"},
		{Id: strengthV, GroupKey: "scroll 29/0"},
		{Id: ungrouped},
	}})

	got := selectedIDs(&proto.ConsumesSpec{ExtraIds: []int32{agilityV, ungrouped, agilityIV, strengthV}})
	if want := []int32{agilityV, ungrouped, strengthV}; !slices.Equal(got, want) {
		t.Errorf("selected %v, want %v", got, want)
	}
}

// The potion a rotation from before the three picks means.
func TestPlaceholderPotionID(t *testing.T) {
	const offensive, defensive, resource = 1, 2, 3
	all := &proto.ConsumesSpec{OffensivePotId: offensive, DefensivePotId: defensive, ResourcePotId: resource}
	for _, tc := range []struct {
		consumes *proto.ConsumesSpec
		action   proto.OtherAction
		want     int32
		isPotion bool
	}{
		{all, proto.OtherAction_OtherActionPotion, offensive, true},
		{&proto.ConsumesSpec{DefensivePotId: defensive, ResourcePotId: resource}, proto.OtherAction_OtherActionPotion, resource, true},
		{&proto.ConsumesSpec{DefensivePotId: defensive}, proto.OtherAction_OtherActionPotion, defensive, true},
		{nil, proto.OtherAction_OtherActionPotion, 0, true},
		{all, proto.OtherAction_OtherActionOffensivePotion, offensive, true},
		{all, proto.OtherAction_OtherActionDefensivePotion, defensive, true},
		{all, proto.OtherAction_OtherActionResourcePotion, resource, true},
		{all, proto.OtherAction_OtherActionWait, 0, false},
	} {
		if got, isPotion := placeholderPotionID(tc.consumes, tc.action); got != tc.want || isPotion != tc.isPotion {
			t.Errorf("%v with %v names potion %d (%v), want %d (%v)", tc.action, tc.consumes, got, isPotion, tc.want, tc.isPotion)
		}
	}
}

func TestHandWrittenConsumableEffectReplacesDataDriven(t *testing.T) {
	const potion = 990430
	addToDatabase(&proto.SimDatabase{Consumables: []*proto.Consumable{{Id: potion}}})
	unregister := func() {
		delete(consumableEffects, potion)
		delete(dataDrivenConsumableEffects, potion)
	}
	t.Cleanup(unregister)

	for _, handFirst := range []bool{true, false} {
		applied := ""
		hand := func() { NewConsumableEffect(potion, func(Agent) { applied = "hand" }) }
		dataDriven := func() { NewSpellDataConsumableEffect(potion, func(Agent) { applied = "rows" }) }
		if handFirst {
			hand()
			dataDriven()
		} else {
			dataDriven()
			hand()
		}

		if !HasConsumableEffect(potion) {
			t.Fatalf("hand first %v: %d has no effect registered", handFirst, potion)
		}
		apply, _ := consumableEffect(potion)
		apply(nil)
		if applied != "hand" {
			t.Errorf("hand first %v: the %s effect applied, want the hand-written one", handFirst, applied)
		}
		unregister()
	}
}

func TestASecondEffectOfTheSameOriginPanics(t *testing.T) {
	const potion = 990431
	addToDatabase(&proto.SimDatabase{Consumables: []*proto.Consumable{{Id: potion}}})
	for name, register := range map[string]func(int32, ApplyEffect){
		"hand-written": NewConsumableEffect,
		"data-driven":  NewSpellDataConsumableEffect,
	} {
		t.Run(name, func(t *testing.T) {
			t.Cleanup(func() {
				delete(consumableEffects, potion)
				delete(dataDrivenConsumableEffects, potion)
			})

			register(potion, func(Agent) {})
			defer func() {
				if recover() == nil {
					t.Errorf("a second %s effect for one consumable registered without a panic", name)
				}
			}()
			register(potion, func(Agent) {})
		})
	}
}
