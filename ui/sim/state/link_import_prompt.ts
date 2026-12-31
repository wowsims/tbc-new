import type { SimSettingCategories } from '../constants/sim_settings';

// A sim link held back at load: the categories it would change, and the answer that applies or drops it.
export interface PendingLinkImport {
	// In SimSettingCategories order, only the ones that differ from the current settings.
	categories: ReadonlyArray<SimSettingCategories>;
	// The categories to apply, or null to cancel.
	resolve: (selected: ReadonlyArray<SimSettingCategories> | null) => void;
}

/** The seam a held sim link waits in: `loadIndividualSettings` offers it, React subscribes to it. Same shape as `CrashReportOpener`. */
export class LinkImportPrompt {
	private pending: PendingLinkImport | null = null;
	private readonly listeners = new Set<() => void>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	readonly getPending = (): PendingLinkImport | null => this.pending;

	readonly offer = (pending: PendingLinkImport): void => {
		this.pending = pending;
		this.emit();
	};

	/** Called by the `resolve` the offer carries, once the link is answered. */
	readonly clear = (): void => {
		if (this.pending == null) return;
		this.pending = null;
		this.emit();
	};

	private emit() {
		for (const listener of this.listeners) listener();
	}
}
