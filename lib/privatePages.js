// Pages that must never load analytics, advertising or the cookie banner.
// Their addresses identify a client, or hold the code that opens a client's private page.
const PRIVATE = ['/delivery', '/intake', '/revise'];

export const isPrivatePage = (pathname) => PRIVATE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
