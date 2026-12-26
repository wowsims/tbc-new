package core

import (
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
	googleProto "google.golang.org/protobuf/proto"
)

// The item of each stone, oil and poison that settings before version 17 name by the spell that applies
// it. No imbue the database ships has one of these ids.
var oldImbueItems = map[int32]int32{
	25122: 20749, // Brilliant Wizard Oil
	25123: 20748, // Brilliant Mana Oil
	26891: 21927, // Instant Poison VII
	27186: 22054, // Deadly Poison VII
	27188: 22055, // Wound Poison V
	28017: 22522, // Superior Wizard Oil
	28891: 23122, // Consecrated Sharpening Stone
	28898: 23123, // Blessed Wizard Oil
	29453: 23529, // Adamantite Sharpening Stone
	34340: 28421, // Adamantite Weightstone
}

// The same for the explosives. The flame turret never did anything.
var oldExplosiveItems = map[int32]int32{
	15239: 11566, // Crystal Charge
	30216: 23736, // Fel Iron Bomb
	30217: 23737, // Adamantite Grenade
	30526: 0,     // Gnomish Flame Turret
}

// The potions of pot_id by the pick they fill now. One on no list is an offensive potion.
var (
	oldResourcePotions  = []int32{18253, 22832, 22850, 28101, 31677, 32948, 33935, 34440}
	oldDefensivePotions = []int32{22829, 22841, 22842, 22844, 22845, 22846, 22847, 22849, 28100, 31676, 32763, 32905, 32947, 33934}
	// The sleep potions, whose stun the sim never had, and potions that did nothing.
	droppedPotions = []int32{20002, 20004, 22826, 22836, 22871, 30793, 32840, 32844, 32845, 32846, 32847}
)

// Before version 16 a hand's stone, oil or poison counted for the weapons of both item swap sets.
const splitSwapImbuesVersion = 16

// Brings a player's consumes from a file saved before version 17 to today's fields, as Player.updateProtoVersion
// and migrateConsumes in ui/sim do for the site. Only the swap weapons' imbues go by the version, and a player
// without one is new. The rest goes by what the consumes hold. Today's come back as they are, and older ones as
// a changed copy, since sims running side by side share the message.
func MigrateConsumes(player *proto.Player) *proto.ConsumesSpec {
	consumes := player.GetConsumables()
	copyImbues := consumes != nil && player.EnableItemSwap && player.ApiVersion > 0 && player.ApiVersion < splitSwapImbuesVersion
	if !copyImbues && !isOldConsumes(consumes) {
		return consumes
	}
	consumes = googleProto.CloneOf(consumes)
	if copyImbues {
		consumes.SwapMhImbueId, consumes.SwapOhImbueId = consumes.MhImbueId, consumes.OhImbueId
	}
	pick := func(on *bool, itemID int32) {
		if *on && !slices.Contains(consumes.ExtraIds, itemID) {
			consumes.ExtraIds = append(consumes.ExtraIds, itemID)
		}
		*on = false
	}
	pick(&consumes.ScrollAgi, 27498)
	pick(&consumes.ScrollStr, 27503)
	pick(&consumes.ScrollInt, 27499)
	pick(&consumes.ScrollSpi, 27501)
	pick(&consumes.ScrollArm, 27500)
	pick(&consumes.SuperSapper, 23827)
	pick(&consumes.GoblinSapper, 10646)
	pick(&consumes.Bloodthistle, 22710)
	pick(&consumes.BoglingRoot, 5206)
	consumes.NightmareSeed = false

	if potion := consumes.PotId; potion != 0 && !slices.Contains(droppedPotions, potion) {
		field := &consumes.OffensivePotId
		if slices.Contains(oldResourcePotions, potion) {
			field = &consumes.ResourcePotId
		} else if slices.Contains(oldDefensivePotions, potion) {
			field = &consumes.DefensivePotId
		}
		if *field == 0 {
			*field = potion
		}
	}
	consumes.PotId = 0

	if itemID, ok := oldExplosiveItems[consumes.ExplosiveId]; ok {
		consumes.ExplosiveId = itemID
	}
	for _, imbue := range []*int32{&consumes.MhImbueId, &consumes.OhImbueId, &consumes.SwapMhImbueId, &consumes.SwapOhImbueId} {
		if itemID, ok := oldImbueItems[*imbue]; ok {
			*imbue = itemID
		}
	}
	return consumes
}

func isOldConsumes(c *proto.ConsumesSpec) bool {
	if c == nil {
		return false
	}
	_, oldExplosive := oldExplosiveItems[c.ExplosiveId]
	return oldExplosive || c.PotId != 0 || c.ScrollAgi || c.ScrollStr || c.ScrollInt || c.ScrollSpi || c.ScrollArm ||
		c.SuperSapper || c.GoblinSapper || c.Bloodthistle || c.BoglingRoot || c.NightmareSeed ||
		slices.ContainsFunc([]int32{c.MhImbueId, c.OhImbueId, c.SwapMhImbueId, c.SwapOhImbueId}, func(id int32) bool { return oldImbueItems[id] != 0 })
}
