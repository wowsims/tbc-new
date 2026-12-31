import i18n from '@i18n/config';
import { BUILD_INFO } from '@sim/constants/build_info';
import clsx from 'clsx';

import { CommitLink, joinParts } from './CommitLink';

export interface ReleaseInfoProps {
	className?: string;
}

// The build date and the commit of the running page.
export const ReleaseInfo = ({ className }: ReleaseInfoProps) => (
	<p className={clsx('m-0', className)}>
		{joinParts([
			BUILD_INFO.date && i18n.t('common.release_info.built', { date: BUILD_INFO.date }),
			BUILD_INFO.commit && <CommitLink key="commit" commit={BUILD_INFO.commit} />,
		])}
	</p>
);
