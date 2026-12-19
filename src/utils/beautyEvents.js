// SRS-15 FR-6.1: the plugin tells the panel that the file was saved, so the beauty lint can run
// again. Its own message type (not FILE_CHANGE): every FILE_CHANGE costs a file-skills read.
// No imports: this file goes into the plugin bundle.
export const CONTENT_SAVE = 'CONTENT_SAVE';
