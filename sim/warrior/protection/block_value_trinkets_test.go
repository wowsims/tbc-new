package protection

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The preset rotation uses Coren's Lucky Coin on cooldown, as it does Gnomeregan Auto-Blocker 600: at the start of a
// 180 second fight and once more 2 minutes later.
func TestPresetUsesBlockValueTrinkets(t *testing.T) {
	for _, trinket := range []int32{29387, 281743} {
		request := iterationIndependenceRequest(101, 20)
		player := request.Raid.Parties[0].Players[0]
		for i, item := range player.Equipment.Items {
			if item.Id == 29387 {
				player.Equipment.Items[i] = &proto.ItemSpec{Id: trinket}
			}
		}
		result := core.RunRaidSim(request)
		if result.Error != nil {
			t.Fatalf("the sim failed: %s", result.Error.Message)
		}
		casts := int32(0)
		for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
			if action.Id.GetItemId() == trinket {
				for _, target := range action.Targets {
					casts += target.Casts
				}
			}
		}
		perFight := float64(casts) / 20
		t.Logf("item %d: %0.2f uses per fight", trinket, perFight)
		if perFight != 2 {
			t.Errorf("item %d is used %0.2f times per fight, want 2", trinket, perFight)
		}
	}
}
