export type Cutoff = { readonly absDps: number };

export const CUTOFF: Cutoff = { absDps: 3 };

export function meetsCutoff(deltaDps: number, cutoff: Cutoff): boolean {
	return deltaDps >= cutoff.absDps;
}
