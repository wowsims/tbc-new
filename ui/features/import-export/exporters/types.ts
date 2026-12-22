import type { SimSettingCategories } from '@sim/constants/sim_settings';
import type { IndividualSimHost } from '@sim/sim_host';

import type { ImportExportIconSpec } from '../icons';

export type ExportCategories = Record<SimSettingCategories, boolean>;

export interface ExporterDefinition {
	title: string;
	/** Leads the title. */
	icon?: ImportExportIconSpec;
	allowDownload?: boolean;
	downloadFileName?: string;
	downloadMimeType?: string;
	selectCategories?: boolean;
	/** Offers the Batch category after the others. */
	selectBatch?: boolean;
	/** The categories ticked when the dialog first opens, in place of the ones a link carries. */
	initialCategories?: Array<SimSettingCategories>;
	/** The text is a link, which a plain box shows, and a data file gets the code box. */
	holdsLink?: boolean;
	/** The text is one line, which a one-line field shows in place of a box. */
	singleLine?: boolean;
	/**
	 * Paragraphs above the text, by locale key: what it is, and what to do with it. `<site>…</site>` in one links to
	 * `link` in a new tab. The tag is not `<link>`: react-i18next reads that as the empty HTML element and drops the link.
	 */
	description?: { keys: string[]; link: string };
	/** The exported text, or a promise of it for an exporter that loads what it prints with. */
	getData: (host: IndividualSimHost<any>, categories: ExportCategories) => string | Promise<string>;
}
