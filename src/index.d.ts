export interface Entry {
  id: number;
  name: string;
  /** "" when the visitor left none. */
  website: string;
  message: string;
  /** When it was signed, as an ISO date. */
  date: string;
  /** Your reply from the admin page, or null. */
  reply?: { message: string; date: string } | null;
}

/** Every word the widget shows. `count` takes {n} (characters typed) and {max} (the limit). */
export interface Labels {
  region: string;
  name: string;
  website: string;
  message: string;
  count: string;
  send: string;
  sending: string;
  sent: string;
  missing: string;
  waitCheck: string;
  checkFailed: string;
  tooMany: string;
  failed: string;
  messages: string;
  empty: string;
  loading: string;
  unavailable: string;
  soon: string;
  /** Above your reply under a message. */
  reply: string;
}

export interface GuestbookOptions {
  /** Address of your worker, e.g. "https://guestbook.you.workers.dev". */
  api?: string;
  /** Turnstile's site key (the public one). */
  siteKey?: string;
  /** Comments on one page instead of the guestbook, e.g. "notes/my-note": letters, digits and . _ ~ : / - (up to 100). Default "" (the guestbook). */
  thread?: string;
  /** "en" or "es". Default: the page's language, and it follows changes to it. */
  lang?: string | null;
  /** Replace any of the words. */
  labels?: Partial<Labels> | null;
  /** Show the form, the messages, or both. Default "both". */
  parts?: "both" | "form" | "entries";
  /** Colors of the anti-bot check. Default "auto" (follows the visitor's system). */
  theme?: "auto" | "dark" | "light";
  /** Sample messages and a form that only pretends to send. For previews. */
  demo?: boolean;
  /** The "Messages" heading above the list. Default true. */
  title?: boolean;
  /** Called when a visitor's message has been sent. */
  onSigned?: ((message: { name: string; website: string; message: string }) => void) | null;
}

export interface GuestbookController {
  update(options: GuestbookOptions): void;
  reload(): Promise<void>;
  destroy(): void;
}

export declare function createGuestbook(container: HTMLElement | ShadowRoot, options?: GuestbookOptions): GuestbookController;

export declare function safeUrl(value: string): string;
export declare function formatDate(iso: string, lang?: string): string;
export declare function errorLabel(code: string): keyof Labels;
export declare const LIMITS: { name: number; website: number; message: number };
export declare const SAMPLE: Entry[];

export declare const LABELS: { en: Labels; es: Labels };
/** The words that change when there's a thread. */
export declare const COMMENTS: { en: Partial<Labels>; es: Partial<Labels> };
export declare const LANGUAGES: readonly string[];
export declare function labelsFor(lang?: string | null, overrides?: Partial<Labels> | null, thread?: string): Labels;
export declare const CSS: string;

export declare class LeaveAMarkElement extends HTMLElement {
  reload(): Promise<void> | undefined;
}
export declare function defineLeaveAMark(name?: string): void;

declare global {
  interface HTMLElementTagNameMap {
    "leave-a-mark": LeaveAMarkElement;
  }
}
