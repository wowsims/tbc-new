// The height of the text box every import and export dialog shows, so they match. Other content (a preview, a picker)
// that shares the dialog leaves it less.
export const textBoxHeight = (shared: boolean): string => (shared ? 'h-[20vh]' : 'h-[40vh]');
