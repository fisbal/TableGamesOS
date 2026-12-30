/** The installed Android app is opened by the link of a table (/play/?t=CODE; LinkBridge.java in the hub's Android shell): the page asks for the code. */
interface Native {
  /** the code of the table, once; '' = nothing new */
  take(): string;
}

/** Calls `arrive` with the code the app was opened with, now and each time a link comes while the app is running. */
export function onAppLink(arrive: (code: string) => void): () => void {
  const w = window as { MBLink?: Native; MBLinkTake?: () => void };
  const look = () => {
    let code = '';
    try {
      code = w.MBLink?.take() ?? '';
    } catch {
      /* older app */
    }
    if (/^[A-Z0-9]{4,6}$/.test(code)) arrive(code);
  };
  w.MBLinkTake = look;
  look();
  return () => void (w.MBLinkTake === look && delete w.MBLinkTake);
}
