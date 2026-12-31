// Locale service for WoWSims
// Single source of truth for language settings

const STORAGE_KEY = 'lang';

export const supportedLanguages: Record<string, string> = {
	en: 'English',
	//'fr': 'Français',
};

export const getLang = (): string => {
	let storedLang: string | null = null;
	try {
		storedLang = localStorage.getItem(STORAGE_KEY);
	} catch {
		// A browser can block storage.
	}
	return storedLang && storedLang in supportedLanguages ? storedLang : 'en';
};

export const setLang = (lang: string): string => {
	if (lang in supportedLanguages) {
		try {
			localStorage.setItem(STORAGE_KEY, lang);
		} catch {
			// The choice is then lost on the next load.
		}
		document.documentElement.lang = lang;
		if (window.i18next) {
			window.i18next.changeLanguage(lang);
		}
	}
	return lang;
};

// Add TypeScript interface for i18next on window
declare global {
	interface Window {
		i18next: {
			changeLanguage: (lang: string) => Promise<unknown>;
		};
	}
}
