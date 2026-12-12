import { z } from 'zod';
import { serverTemplateSchema, type ServerTemplate } from './server-template.ts';

export const templateLibraryLimit = 8;
export const portableTemplateSchema = z.strictObject({
  format: z.literal('shadowslayers-template-v1'),
  name: z.string().trim().min(1).max(64),
  template: serverTemplateSchema,
}).refine(value => new TextEncoder().encode(JSON.stringify(value)).length <= 32 * 1024, {
  message: 'A library template cannot exceed 32 KiB.',
});

export type PortableTemplate = z.infer<typeof portableTemplateSchema>;
export interface LibraryTemplate extends PortableTemplate {
  id: string;
}

function starter(name: string, category: string, channels: readonly [string, 'text' | 'voice'][]): PortableTemplate {
  const template: ServerTemplate = {
    version: 1, roles: [],
    channels: [
      { key: 'main', name: category, kind: 'category', overwrites: [] },
      ...channels.map(([name, kind]) => ({ key: name, name, kind, parent: 'main', overwrites: [] })),
    ],
  };
  return portableTemplateSchema.parse({ format: 'shadowslayers-template-v1', name, template });
}

export const starterTemplates = [
  starter('Gaming', 'Gaming', [['lobby', 'text'], ['looking-for-group', 'text'], ['party', 'voice']]),
  starter('Community', 'Community', [['welcome', 'text'], ['general', 'text'], ['hangout', 'voice']]),
  starter('Clan / Guild', 'Guild', [['announcements', 'text'], ['planning', 'text'], ['meeting', 'voice']]),
  starter('Support', 'Support', [['faq', 'text'], ['help', 'text']]),
] as const;

export function exportLibraryTemplate({ format, name, template }: PortableTemplate): PortableTemplate {
  return portableTemplateSchema.parse({ format, name, template });
}
