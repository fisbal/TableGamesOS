/** Our small Android app of the controller (`remoteapp/`, published by build.yml as remote.apk): this same page in a window of its own, without a browser and its settings. */
import { webUrl } from '../../shared/site';
import { inFrame, topWindow } from '../desk';

interface Phone { paste(): string; /** since its second version */ camera?(): boolean }
/** what the app lends the page; absent everywhere else */
export const phone = (topWindow as unknown as { TableRemoteApp?: Phone }).TableRemoteApp;
/** An Android device that could install it. With "Desktop site" the browser says that it is a computer: the frame tells. */
export const canApp = !phone && (/Android/.test(navigator.userAgent) || inFrame);
export const appUrl = () => webUrl('remote.apk');
