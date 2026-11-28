// The app list lives in apps.json so it can be edited with the App Manager (MANAGE-APPS.cmd) instead of code.
// Public repositories are used to load release versions and installers.
// stack/languages describe each app's source code (kept in private repositories): languages are
// percentages of code by size, measured from the source. Update them when an app changes noticeably.
import apps from './apps.json' with { type: 'json' };
export const site = { name: 'BuzzJay App Drawer', tagline: 'Good tools. One home.', description: 'Practical desktop software for your everyday work.' };
export { apps };
