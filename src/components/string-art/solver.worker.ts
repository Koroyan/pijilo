import { generate, type Generation } from "./generate";

self.onmessage = (event: MessageEvent<Generation>) => {
  for (const update of generate(event.data, 48)) self.postMessage(update);
};
