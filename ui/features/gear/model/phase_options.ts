import i18n from '@i18n/config';

const PHASES = [1, 2, 3, 4, 5];

// The phases the database holds. An item or enchant shows while its phase is at most the one picked.
export const phaseOptions = () => PHASES.map(phase => ({ value: phase, label: i18n.t(`common.phases.${phase}`) }));
