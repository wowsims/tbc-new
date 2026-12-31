import { EquipmentSpec } from '@generated/proto/common';

import type { Gear } from '../../proto/gear';

// The equipment a candidate is simmed in. The backend cannot tell an inactive meta gem from an
// active one, so it is flagged off here as the UI flags it before any sim (gearAsBackendSpec in
// sim.ts). It is decided from the gems the candidate is simmed with, since the gem pass may have
// regemmed it after any flag on it was set. The candidate's own spec is left as it is.
// Mirrors equipBulkSimCandidate in sim/core/bulk/bulk_sim.go.
export const bulkSimCandidateEquipment = (gearSpec: EquipmentSpec, gear: Gear): EquipmentSpec => {
	const metaGemDisabled = gear.hasInactiveMetaGem();
	const equipment = EquipmentSpec.clone(gearSpec);
	equipment.items.forEach(item => (item.metaGemDisabled = metaGemDisabled));
	return equipment;
};
