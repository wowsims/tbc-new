package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestSetMetaGemDisabledFromGems(t *testing.T) {
	if len(gemsByID) == 0 {
		t.Skip("no gem database loaded; run with -tags with_db")
	}
	const (
		chaoticSkyfire = 34220 // at least 2 blue
		bracingEarth   = 25897 // more red than blue
		red            = 24027
		blue           = 24033
		yellow         = 24047
		purple         = 24056
		orange         = 24058
		prismatic      = 22460
	)

	for _, tc := range []struct {
		name         string
		head         []int32
		otherGems    []int32
		staleFlag    bool
		wantDisabled bool
	}{
		{"min colours unmet", []int32{chaoticSkyfire, blue}, []int32{red, yellow}, false, true},
		{"min colours met", []int32{chaoticSkyfire, blue}, []int32{blue}, false, false},
		{"a hybrid counts for both its colours", []int32{chaoticSkyfire, purple}, []int32{purple}, false, false},
		{"a prismatic counts for every colour", []int32{chaoticSkyfire, blue}, []int32{prismatic}, false, false},
		{"a stale flag is cleared once met", []int32{chaoticSkyfire, blue}, []int32{blue}, true, false},
		{"compare colours met", []int32{bracingEarth, red}, []int32{red, blue}, false, false},
		{"compare colours tied is unmet", []int32{bracingEarth, purple}, []int32{yellow}, false, true},
		{"hybrids count towards a compare", []int32{bracingEarth, orange}, []int32{purple}, false, false},
		{"compare colours with fewer of the greater", []int32{bracingEarth, red}, []int32{blue, blue}, false, true},
		{"no meta gem", []int32{0, red}, []int32{blue}, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			spec := &proto.EquipmentSpec{Items: []*proto.ItemSpec{
				{Id: 1, Gems: tc.head, MetaGemDisabled: tc.staleFlag},
				{Id: 2, Gems: tc.otherGems, MetaGemDisabled: tc.staleFlag},
			}}
			SetMetaGemDisabledFromGems(spec)
			if got := spec.Items[0].MetaGemDisabled; got != tc.wantDisabled {
				t.Fatalf("head MetaGemDisabled = %v, want %v", got, tc.wantDisabled)
			}
		})
	}
}
