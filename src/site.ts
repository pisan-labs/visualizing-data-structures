/** Site name and links, in one place so a rename is a one-line change. */
export const SITE_NAME = 'StepWise';
export const SITE_URL = 'https://stepwise.hintwise.org';
export const TAGLINE = 'Data structures and algorithms, one step at a time.';
export const REPO_URL = 'https://github.com/pisan-labs/visualizing-data-structures';

/**
 * Text the app shows and each page's HTML also carries for crawlers and readers without
 * JavaScript (src/prerender/pages.ts), typed once so the two cannot drift apart.
 */
export const CATALOG_INTRO =
  'Pick a data structure and run operations on it. Every step comes with an explanation, the ' +
  'pseudocode line that is running, and the values of the variables. Step backwards as far as ' +
  'you like. Share what you built with a link.';
export const TEXT_LICENSE = 'Text licensed under CC BY 4.0.';

/** The home page's count of ready pages, with "The rest are on the way." only while some are not. */
export const readyLine = (live: number, total: number): string =>
  `${live} of ${total} visualizations are ready.${live < total ? ' The rest are on the way.' : ''}`;
