import type { Player } from '@sim/player/player';

import type { RunProgressView } from './run_progress';

type ProgressListener = (view: RunProgressView) => void;

type Channel = {
	lastView: RunProgressView | null;
	listeners: Set<ProgressListener>;
};

const channels = new WeakMap<Player<any>, Channel>();

const channelOf = (player: Player<any>): Channel => {
	let channel = channels.get(player);
	if (!channel) {
		channel = { lastView: null, listeners: new Set() };
		channels.set(player, channel);
	}
	return channel;
};

export const progressOf = (player: Player<any>): RunProgressView | null => channelOf(player).lastView;

export const subscribeProgress = (player: Player<any>, listener: ProgressListener): (() => void) => {
	const { listeners } = channelOf(player);
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const emitProgress = (player: Player<any>, view: RunProgressView): void => {
	const channel = channelOf(player);
	channel.lastView = view;
	for (const listener of channel.listeners) listener(view);
};

export const clearProgress = (player: Player<any>): void => {
	channelOf(player).lastView = null;
};
