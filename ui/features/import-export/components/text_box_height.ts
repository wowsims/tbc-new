// The height of the text box every import and export dialog shows, so they match. A fullscreen dialog below `lg`
// gives the text the rest of the screen, unless other content (a preview, a picker) shares the dialog.
export const textBoxHeight = (shared: boolean): string => (shared ? 'h-[20vh]' : 'h-[40vh] max-lg:h-auto max-lg:min-h-40 max-lg:flex-1');
