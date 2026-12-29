import { processLocally } from './localTools.js';
import { browserCodec } from './photoCodec.js';

self.onmessage = async ({ data: { toolId, files, params } }) => {
  try {
    const onProgress = (progress) => self.postMessage({ progress });
    const result = await processLocally(toolId, files, params, onProgress, browserCodec);
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
