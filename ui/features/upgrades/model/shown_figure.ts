export const shownTenths = (value: number, cutoffDps?: number): number => {
	const t = tenthsOf(value);
	if (cutoffDps === undefined || value <= 0 || value >= cutoffDps) return t;
	const cutoffTenths = tenthsOf(cutoffDps);
	return t >= cutoffTenths ? cutoffTenths - 1 : t;
};

export const tenthsOf = (value: number): number => Math.round(Number(value.toFixed(1)) * 10);
