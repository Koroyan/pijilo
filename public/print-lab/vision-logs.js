// MediaPipe runs this asset loader immediately before creating the WASM module.
// TensorFlow Lite writes its startup notice to stderr, which Next.js treats as an error.
self.Module ??= {};
self.Module.printErr = (line) => {
  if (line === "INFO: Created TensorFlow Lite XNNPACK delegate for CPU.") {
    console.info(line);
  } else {
    console.error(line);
  }
};
