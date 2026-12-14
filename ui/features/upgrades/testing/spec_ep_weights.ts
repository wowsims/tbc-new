import type { Stats } from '@sim/proto/stats';

import * as Balance from '../../../specs/druid/balance/presets';
import * as Feral from '../../../specs/druid/feralcat/presets';
import * as Hunter from '../../../specs/hunter/dps/presets';
import * as Mage from '../../../specs/mage/dps/presets';
import * as Ret from '../../../specs/paladin/retribution/presets';
import * as Shadow from '../../../specs/priest/dps/presets';
import * as Rogue from '../../../specs/rogue/dps/presets';
import * as Ele from '../../../specs/shaman/elemental/presets';
import * as Enh from '../../../specs/shaman/enhancement/presets';
import * as Warlock from '../../../specs/warlock/dps/presets';
import * as Warrior from '../../../specs/warrior/dps/presets';
import type { SpecId } from '../model/engine/types';
import { epWeightRecord } from '../model/ep_weights';

const UPSTREAM_EP_PRESET: Record<SpecId, Stats> = {
	balance: Balance.PreRaidEPWeights.epWeights,
	ele: Ele.EP_PRESET_DEFAULT.epWeights,
	enh: Enh.P1_EP_PRESET.epWeights,
	feral: Feral.P1_EP_PRESET.epWeights,
	hunter: Hunter.P1_BM_EP_PRESET.epWeights,
	mage: Mage.P1_EP_PRESET.epWeights,
	ret: Ret.P2_EP_PRESET.epWeights,
	rogue: Rogue.P1_EP_PRESET.epWeights,
	shadow: Shadow.P1_EP_PRESET.epWeights,
	warlock: Warlock.P1_AFFLI_DEMO_DESTRO_EP.epWeights,
	warrior: Warrior.P1_FURY_EP_PRESET.epWeights,
};

export const specEpWeights = (spec: SpecId): Stats => UPSTREAM_EP_PRESET[spec];

export const specWeightRecord = (spec: SpecId) => epWeightRecord(specEpWeights(spec));
