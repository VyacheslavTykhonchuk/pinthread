/**
 * Wire types of the pinthread agent REST API. Mirrors the shared pinthread data model; kept local so this package
 * has no dependency on the UI library.
 */

export type ThreadStatus = 'open' | 'claimed' | 'in_progress' | 'fix_ready' | 'resolved';
export type AgentStatus = 'in_progress' | 'fix_ready';

export const ARTIFACT_KINDS = [
  'pull_request',
  'commit',
  'screenshot_before',
  'screenshot_after',
  'deploy',
  'link',
] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export interface PinArtifact {
  readonly kind: ArtifactKind;
  readonly url?: string;
  readonly label?: string;
}

export interface PinUser {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl?: string;
  readonly kind?: 'human' | 'agent';
}

export interface PinComment {
  readonly id: string;
  readonly author: PinUser;
  readonly body: string;
  readonly createdAt: string;
  readonly editedAt?: string;
  readonly event?: { readonly status: ThreadStatus; readonly artifacts?: readonly PinArtifact[] };
}

export interface ThreadContext {
  readonly pageUrl: string;
  readonly route?: string;
  readonly selector: string;
  readonly tag: string;
  readonly role?: string;
  readonly ariaLabel?: string;
  readonly textSnippet?: string;
  readonly domPath: string;
  readonly component?: string;
  readonly sourceFile?: string;
  readonly sourceLine?: number;
  readonly boundingBox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly viewport: { readonly width: number; readonly height: number };
  readonly computedStyles?: Readonly<Record<string, string>>;
  readonly app?: {
    readonly name?: string;
    readonly env?: string;
    readonly version?: string;
    readonly commit?: string;
  };
  readonly userAgent: string;
  readonly capturedAt: string;
  readonly selectedText?: string;
}

export interface PinThread {
  readonly id: string;
  readonly pageKey: string;
  readonly number: number;
  readonly anchor: {
    readonly selector: string;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly pageX: number;
    readonly pageY: number;
  };
  readonly comments: readonly PinComment[];
  readonly status: ThreadStatus;
  readonly claimedBy?: PinUser;
  readonly artifacts?: readonly PinArtifact[];
  readonly context?: ThreadContext;
  readonly resolvedBy?: PinUser;
  readonly resolvedAt?: string;
  readonly createdAt: string;
}
