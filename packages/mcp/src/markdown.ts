import type { PinArtifact, PinThread } from './types.js';

function artifactLine(artifact: PinArtifact): string {
  const target = artifact.url ?? '';
  const label = artifact.label ?? '';
  const detail = [label, target].filter(Boolean).join(' ');
  return `${artifact.kind}${detail ? `: ${detail}` : ''}`;
}

function pushBullet(lines: string[], label: string, value: string | number | undefined): void {
  if (value === undefined || value === '') return;
  lines.push(`- ${label}: ${value}`);
}

function contextLines(thread: PinThread): string[] {
  const lines: string[] = [];
  const ctx = thread.context;
  if (!ctx) {
    pushBullet(lines, 'Selector', thread.anchor.selector);
    return lines;
  }
  pushBullet(lines, 'Page URL', ctx.pageUrl);
  pushBullet(lines, 'Route', ctx.route);
  pushBullet(lines, 'Selector', `\`${ctx.selector}\``);
  pushBullet(
    lines,
    'Element',
    ctx.tag ? `<${ctx.tag}>${ctx.role ? ` role=${ctx.role}` : ''}` : undefined,
  );
  pushBullet(lines, 'Aria label', ctx.ariaLabel);
  pushBullet(lines, 'Text', ctx.textSnippet ? JSON.stringify(ctx.textSnippet) : undefined);
  pushBullet(
    lines,
    'Selected text',
    ctx.selectedText ? JSON.stringify(ctx.selectedText) : undefined,
  );
  pushBullet(lines, 'DOM path', ctx.domPath);
  pushBullet(lines, 'Component', ctx.component);
  if (ctx.sourceFile) {
    pushBullet(lines, 'Source', `${ctx.sourceFile}${ctx.sourceLine ? `:${ctx.sourceLine}` : ''}`);
  }
  const box = ctx.boundingBox;
  pushBullet(
    lines,
    'Bounding box',
    `x=${box.x} y=${box.y} ${box.width}x${box.height}px, viewport ${ctx.viewport.width}x${ctx.viewport.height}`,
  );
  if (ctx.app) {
    pushBullet(lines, 'App', ctx.app.name);
    pushBullet(lines, 'Environment', ctx.app.env);
    pushBullet(lines, 'Version', ctx.app.version);
    pushBullet(lines, 'Commit', ctx.app.commit);
  }
  if (ctx.computedStyles && Object.keys(ctx.computedStyles).length > 0) {
    pushBullet(
      lines,
      'Computed styles',
      Object.entries(ctx.computedStyles)
        .map(([key, value]) => `${key}: ${value}`)
        .join('; '),
    );
  }
  pushBullet(lines, 'User agent', ctx.userAgent);
  pushBullet(lines, 'Captured at', ctx.capturedAt);
  return lines;
}

/** Renders a thread as stable, LLM-friendly Markdown. Pure: no I/O, no clock. */
export function threadToMarkdown(thread: PinThread): string {
  const out: string[] = [`# Thread ${thread.number} on ${thread.pageKey}`, ''];
  out.push(`Thread id: ${thread.id}`);
  out.push(
    `Status: ${thread.status}${thread.claimedBy ? ` (claimed by ${thread.claimedBy.name})` : ''}`,
  );
  if (thread.artifacts?.length) {
    out.push('Artifacts:');
    for (const artifact of thread.artifacts) out.push(`- ${artifactLine(artifact)}`);
  }
  out.push('', '## Context', '', ...contextLines(thread), '', '## Conversation', '');
  for (const comment of thread.comments) {
    const badge = comment.author.kind === 'agent' ? ' [AI]' : '';
    out.push(`### ${comment.author.name}${badge} - ${comment.createdAt}`, '');
    if (comment.event) {
      out.push(`_Status changed to ${comment.event.status}._`);
      for (const artifact of comment.event.artifacts ?? []) out.push(`- ${artifactLine(artifact)}`);
      if (comment.body) out.push('', comment.body);
    } else {
      out.push(comment.body);
    }
    out.push('');
  }
  if (thread.resolvedAt) {
    out.push(
      `Resolved${thread.resolvedBy ? ` by ${thread.resolvedBy.name}` : ''} at ${thread.resolvedAt}.`,
      '',
    );
  }
  return `${out.join('\n').trimEnd()}\n`;
}
