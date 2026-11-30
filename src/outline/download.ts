import type { Capture } from './model';

export const exportTypes = {
  md: 'text/markdown', html: 'text/html', json: 'application/json',
} as const;
export type ExportFormat = keyof typeof exportTypes;

function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export function exportCapture(capture: Capture, format: ExportFormat): string {
  const { title, messages, coverage } = capture;
  if (format === 'json') {
    const mapping: Record<string, unknown> = {};
    for (const [index, message] of messages.entries()) {
      mapping['message-' + index] = {
        parent: index ? 'message-' + (index - 1) : null,
        message: {
          id: message.stable ? message.id : undefined,
          author: { role: message.role },
          content: { parts: [message.text] },
          metadata: { chat_outline_sections: message.sections },
        },
      };
    }
    return JSON.stringify({ title, conversation_id: capture.conversationId, current_node: 'message-' + (messages.length - 1), mapping, coverage }, null, 2);
  }
  const label = (index: number) => 'Message ' + (index + 1) + ' · ' + (messages[index]!.role === 'user' ? 'Prompt' : 'Answer');
  if (format === 'md') {
    return ['# ' + title.replace(/\s+/g, ' '), coverage,
      ...messages.map((message, index) => '## ' + label(index) + '\n\n' + message.text)].join('\n\n') + '\n';
  }
  const contents = messages.flatMap((message, index) => message.role === 'user' ? [
    '<li><a href="#message-' + index + '">' + escapeHTML(message.text.trim().replace(/\s+/g, ' ').slice(0, 120) || label(index)) + '</a></li>',
  ] : []).join('');
  const body = messages.map((message, index) => '<article id="message-' + index + '"><h2>' + label(index) +
    '</h2><pre>' + escapeHTML(message.text) + '</pre></article>').join('\n');
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' + escapeHTML(title) + '</title>' +
    '<style>body{font:16px/1.6 system-ui,sans-serif;color:#172236;margin:32px auto;max-width:760px;padding:0 16px}h1,h2{line-height:1.2}h2{font-size:1.15rem;break-after:avoid}a{color:#25488a}article{border-top:1px solid #d8dee9;margin-top:28px}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{margin:0;max-width:none}a{color:inherit}}</style>' +
    '<body><h1>' + escapeHTML(title) + '</h1><p>' + escapeHTML(coverage) + '</p>' +
    (contents ? '<nav aria-label="Contents"><h2>Contents</h2><ol>' + contents + '</ol></nav>' : '') + body + '</body></html>';
}

export function exportFilename(title: string, format: ExportFormat): string {
  return (title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().slice(0, 90).replace(/[. ]+$/, '') || 'Chat Outline') + '.' + format;
}
