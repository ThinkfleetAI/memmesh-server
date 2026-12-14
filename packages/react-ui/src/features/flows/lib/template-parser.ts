import {
  FlowVersionTemplate,
  Template,
  templateBrand,
} from '@activepieces/shared';

export const templateUtils = {
  parseTemplate: (jsonString: string): Template | null => {
    try {
      const parsed = JSON.parse(jsonString);
      let template: Template;

      if (
        parsed.flows &&
        Array.isArray(parsed.flows) &&
        parsed.flows.length > 0
      ) {
        template = parsed as Template;
      } else if (parsed.template && parsed.name) {
        template = {
          ...parsed,
          flows: [parsed.template],
        } as Template;
        delete (template as any).template;
      } else {
        return null;
      }

      const { flows, name } = template;
      if (!flows?.[0] || !name || !flows[0].trigger) {
        return null;
      }

      return templateBrand.normalizeImportBrand(template);
    } catch {
      return null;
    }
  },

  extractFlow: (jsonString: string): FlowVersionTemplate | null => {
    try {
      const parsed = JSON.parse(jsonString);

      let flow: FlowVersionTemplate | null = null;
      if (
        parsed.flows &&
        Array.isArray(parsed.flows) &&
        parsed.flows.length > 0
      ) {
        flow = parsed.flows[0] as FlowVersionTemplate;
      } else if (parsed.template) {
        flow = parsed.template as FlowVersionTemplate;
      }

      return flow ? templateBrand.normalizeImportBrand(flow) : null;
    } catch {
      return null;
    }
  },
};
