import fs from 'node:fs/promises';
import path from 'node:path';
import { ApiError } from '../errors.js';

const TEXT_EXT = new Set(['.txt', '.md', '.markdown', '.json', '.jsonl', '.csv', '.tsv', '.yaml', '.yml', '.xml', '.html', '.htm', '.css', '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.cpp', '.c', '.h', '.php', '.go', '.rs', '.sh', '.sql', '.log', '.env.example']);

export async function extractText(filePath: string, mime: string): Promise<{ text: string; kind: string }> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') {
    try {
      const pdfParse = (await import('pdf-parse')).default as any;
      const buffer = await fs.readFile(filePath);
      const data = await pdfParse(buffer, { max: 60 });
      return { kind: 'pdf', text: String(data?.text || '').slice(0, 200000) };
    } catch (err: any) {
      return { kind: 'pdf', text: `PDF text extraction failed: ${err?.message || err}` };
    }
  }
  if (mime.startsWith('image/')) return { kind: 'image', text: '' };
  if (mime.startsWith('audio/')) return { kind: 'audio', text: '' };
  if (TEXT_EXT.has(ext) || mime.startsWith('text/') || mime.includes('json')) {
    const text = await fs.readFile(filePath, 'utf8');
    return { kind: 'text', text: text.slice(0, 200000) };
  }
  return { kind: 'binary', text: '' };
}

export function attachmentContext(files: Array<{ name: string; mime: string; extracted_text?: string; path?: string }>) {
  const parts: string[] = [];
  for (const file of files) {
    if (file.extracted_text) parts.push(`--- FILE: ${file.name} (${file.mime}) ---\n${file.extracted_text.slice(0, 24000)}`);
    else if (file.mime.startsWith('image/')) parts.push(`--- IMAGE: ${file.name} --- (attached as image content for vision-capable models)`);
    else parts.push(`--- FILE: ${file.name} (${file.mime}) --- binary content, no text extracted`);
  }
  return parts.join('\n\n');
}

export function safeName(name: string) {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'upload';
}

export function assertWithin(base: string, target: string) {
  const resolved = path.resolve(target);
  if (!resolved.startsWith(path.resolve(base) + path.sep) && resolved !== path.resolve(base)) {
    throw new ApiError(403, 'Path is outside the allowed workspace.', 'path_forbidden');
  }
  return resolved;
}
