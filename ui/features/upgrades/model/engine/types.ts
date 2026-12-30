export type CharacterRef = {
	name: string;
};

export type SpecId = 'balance' | 'feral' | 'hunter' | 'mage' | 'ret' | 'shadow' | 'rogue' | 'ele' | 'enh' | 'warlock' | 'warrior';

export type DetectedSpecId = SpecId | 'feral-tank';

export type ContentPhase = 1 | 2 | 3 | 4 | 5;

export type Race =
	| 'RaceHuman'
	| 'RaceDwarf'
	| 'RaceNightElf'
	| 'RaceGnome'
	| 'RaceDraenei'
	| 'RaceOrc'
	| 'RaceUndead'
	| 'RaceTauren'
	| 'RaceTroll'
	| 'RaceBloodElf';
