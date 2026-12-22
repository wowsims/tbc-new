import i18n from '@i18n/config';
import { toastManager } from '@ui-kit/Toast';

export const toastImportError = (error: any) => {
	toastManager.add({ variant: 'error', body: `${i18n.t('import.error')} ${error?.message || error}` });
};
