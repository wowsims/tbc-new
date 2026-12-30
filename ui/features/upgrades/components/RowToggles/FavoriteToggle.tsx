import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { useStore } from 'zustand';

export const FavoriteToggle = ({ itemId }: { itemId: number }) => {
	const { sim } = useSimHost();
	const favorite = useStore(sim.store, state => state.sim.filters.favoriteItems.includes(itemId));

	const toggle = () => {
		const next = sim.getFilters();
		next.favoriteItems = favorite ? next.favoriteItems.filter(id => id !== itemId) : [...next.favoriteItems, itemId];
		sim.setFilters(next);
	};

	return (
		<Button
			iconOnly
			aria-label={i18n.t('upgrades_tab.results.favorite', { ns: 'upgrades' })}
			aria-pressed={favorite}
			title={i18n.t(favorite ? 'upgrades_tab.toggles.favorite_remove' : 'upgrades_tab.toggles.favorite_add', { ns: 'upgrades' })}
			className="w-8 aria-pressed:text-brand"
			onClick={toggle}>
			<Icon name="star" style={favorite ? 'solid' : 'regular'} size="xl" />
		</Button>
	);
};
