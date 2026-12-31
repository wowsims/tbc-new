import i18n from '@i18n/config';
import { dropsAllSourcesTreeFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DropsSourcesDialogView } from './DropsSourcesDialog';

describe('DropsSourcesDialogView', () => {
	it("selects the tab's sources when the text beside the select-all box is clicked", () => {
		const tree = dropsAllSourcesTreeFixture();
		const onNodeSelectedChange = vi.fn();
		render(
			<DropsSourcesDialogView
				open
				onOpenChange={vi.fn()}
				target={null}
				tree={tree}
				selectedKeys={new Set()}
				onNodeSelectedChange={onNodeSelectedChange}
			/>,
		);

		fireEvent.click(screen.getByText(i18n.t('bulk_tab.drops.setup.select_all')));
		expect(onNodeSelectedChange).toHaveBeenCalledExactlyOnceWith(tree[0], true);
	});
});
