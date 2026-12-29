//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Forms, Thick Hide and Toughness raise the armor of items, not that of their enchants. In logs a bear's armor is
// 2 x agility + 5.5 x item armor + 459 from the raid's buff, and 579 instead of 459 with the cloak enchant for 120.
func TestEnchantArmorIsNotScaled(t *testing.T) {
	const cloak, majorArmor = 28529, 2662 // Royal Cloak of Arathi Kings
	const back = proto.ItemSlot_ItemSlotBack
	player := func(player *proto.Player, talents string) *proto.Player {
		if talents != "" {
			player.TalentsString = talents
		}
		return player
	}
	for _, tc := range []struct {
		name   string
		player *proto.Player
		form   string
	}{
		{"Dire Bear Form with Thick Hide", catPlayer(), "Bear Form"},
		{"Moonkin Form", balancePlayer(), "Moonkin Form"},
		{"warrior with Toughness", player(warriorPlayer(), "--00005"), ""},
		{"paladin with Toughness", player(paladinPlayer(), "-00005"), ""},
	} {
		plain, enchanted := slotItems{back: {Id: cloak}}, slotItems{back: {Id: cloak, Enchant: majorArmor}}
		armor := func(worn slotItems) (atStart, swapped, back float64) {
			swap := plain
			if worn[proto.ItemSlot_ItemSlotBack].Enchant == 0 {
				swap = enchanted
			}
			sim, character := newGearFight(tc.player, worn, swap)
			if tc.form != "" {
				character.GetAura(tc.form).Activate(sim)
			}
			atStart = character.GetStat(stats.Armor)
			swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
			swapped = character.GetStat(stats.Armor)
			swapBeforePull(sim, character, proto.APLActionItemSwap_Main)
			return atStart, swapped, character.GetStat(stats.Armor)
		}
		plainStart, plainSwapped, plainBack := armor(plain)
		enchantedStart, enchantedSwapped, enchantedBack := armor(enchanted)
		for when, gain := range map[string]float64{
			"worn from the start": enchantedStart - plainStart,
			"swapped in":          plainSwapped - plainStart,
			"swapped out":         enchantedStart - enchantedSwapped,
			"swapped back in":     enchantedBack - plainStart,
			"swapped back out":    plainSwapped - plainBack,
		} {
			if !core.WithinToleranceFloat64(120, gain, 0.01) {
				t.Errorf("%s, %s: the enchant gives %.1f armor, want 120", tc.name, when, gain)
			}
		}

		// The armor of a set swapped in before the pull stays on in the fight, so the reset takes it off.
		for worn, swap := range map[*slotItems]slotItems{&plain: enchanted, &enchanted: plain} {
			sim, character := newGearFight(tc.player, *worn, swap)
			start := character.GetStat(stats.Armor)
			enterForm := func() float64 {
				if form := character.GetAura(tc.form); form != nil {
					form.Deactivate(sim)
					form.Activate(sim)
				}
				return character.GetStat(stats.Armor)
			}
			inForm := enterForm()
			for iteration := 2; iteration <= 3; iteration++ {
				swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
				sim.Cleanup()
				sim.Reset()
				if got := character.GetStat(stats.Armor); !core.WithinToleranceFloat64(start, got, 0.01) {
					t.Errorf("%s, iteration %d: %.1f armor, want %.1f", tc.name, iteration, got, start)
				}
				if got := enterForm(); !core.WithinToleranceFloat64(inForm, got, 0.01) {
					t.Errorf("%s, iteration %d: %.1f armor in the form, want %.1f", tc.name, iteration, got, inForm)
				}
			}
		}
	}
}
