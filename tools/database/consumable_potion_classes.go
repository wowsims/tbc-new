package database

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

var survivalStats = []stats.Stat{
	stats.Stamina, stats.Health, stats.Armor, stats.BonusArmor, stats.DefenseRating, stats.DodgeRating, stats.ParryRating,
	stats.BlockRating, stats.BlockValue, stats.ResilienceRating, stats.ArcaneResistance, stats.FireResistance,
	stats.FrostResistance, stats.NatureResistance, stats.ShadowResistance,
}

// Lists the classes of each potion, which the settings offer it under and the APL potion placeholders
// cast it by. A gain of mana, rage or energy the potion builder models is a resource potion, a heal or
// absorb a defensive one, and each stat it buffs makes it a defensive or an offensive one. Heroic Potion is
// both. A potion with no class fails.
func AddPotionClasses(db *WowDatabase) error {
	for id, consumable := range db.Consumables {
		consumable.PotionClasses = nil
		if consumable.Type != proto.ConsumableType_ConsumableTypePotion {
			continue
		}

		var classes []proto.PotionClass
		row := spelldata.Find(consumable.ItemEffects[0].BuffId)
		power, survival := shared.ConsumableRestores(row)
		if power {
			classes = append(classes, proto.PotionClass_PotionClassResource)
		}
		if survival {
			classes = append(classes, proto.PotionClass_PotionClassDefensive)
		}
		for _, stat := range stats.FromProtoArray(consumable.Stats).GetBuffedStatTypes() {
			class := proto.PotionClass_PotionClassOffensive
			if slices.Contains(survivalStats, stat) {
				class = proto.PotionClass_PotionClassDefensive
			}
			if !slices.Contains(classes, class) {
				classes = append(classes, class)
			}
		}
		if len(classes) == 0 {
			return fmt.Errorf("potion %d (%s): its on-use spell %d gives it no class", id, consumable.Name, row.ID)
		}
		slices.Sort(classes)
		consumable.PotionClasses = classes
	}
	return nil
}
