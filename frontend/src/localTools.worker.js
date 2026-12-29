import { processLocally } from './localTools.js';

self.onmessage = async ({ data: { toolId, files, params } }) => {
  try {
    const result = await processLocally(toolId, files, params, (progress) => self.postMessage({ progress }));
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
