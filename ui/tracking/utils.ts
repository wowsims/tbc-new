export const trackPageView = (title: string, slug: string) => {
	const normalizedSlug = slug.startsWith('/') ? slug.slice(1) : slug;
	gtag('event', 'page_view', {
		page_title: title,
		page_location: `${window.location.href}${normalizedSlug}`,
	});
};

export type TrackEventProps = {
	action: 'settings' | 'sim' | 'click';
	category: string;
	label?: string;
	value?: number | string | boolean;
	additionalData?: Record<string, string | number>;
};

export const trackEvent = ({ action, category, label, value, additionalData }: TrackEventProps) => {
	gtag('event', action, {
		event_category: category,
		event_label: label,
		event_value: typeof value !== 'undefined' ? String(value) : undefined,
		...additionalData,
	});
};

/** A finished run: the outcome as its label, its whole seconds as the value and as duration_s, an error cut to 100 characters. */
export const trackSimOutcome = (category: string, label: string, startedAt: number, error?: string, additionalData?: Record<string, string | number>) => {
	const seconds = Math.ceil((Date.now() - startedAt) / 1000);
	trackEvent({
		action: 'sim',
		category,
		label,
		value: seconds,
		additionalData: { ...additionalData, duration_s: seconds, ...(error !== undefined && { error: error.slice(0, 100) }) },
	});
};
