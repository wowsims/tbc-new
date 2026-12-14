import { RaidSimRequest as RaidSimRequestProto } from '@generated/proto/api';
import type { Spec } from '@generated/proto/common';
import type { IndividualSimHost } from '@sim/sim_host';

import type { RaidSimRequest } from '../engine/seams/sim-runner';

export function currentPageSkeleton(simUI: IndividualSimHost<Spec>): RaidSimRequest {
	const proto = simUI.sim.makeRaidSimRequest({});
	const json = RaidSimRequestProto.toJson(proto) as Record<string, unknown>;
	delete json.simOptions;
	delete json.requestId;
	return json as RaidSimRequest;
}
