import type { Picture } from "./render";

export async function createSegmenter() {
  const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/vendor/mediapipe");
  files.assetLoaderPath = "/print-lab/vision-logs.js";
  return ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/print-lab/selfie_segmenter.tflite", delegate: "CPU" },
    runningMode: "IMAGE",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
}

/**
 * Silhouette lamp: the people in a photo as black with soft edges on transparent, cropped to
 * them, with where the crop sits in the photo (crop pixel + x0/y0 = photo pixel × k).
 */
export async function personSilhouette(pic: Picture): Promise<{ image: HTMLCanvasElement; origin: { x0: number; y0: number; k: number } } | null> {
  const segmenter = await createSegmenter();
  try {
    const { width, height } = pic.image;
    const scale = Math.min(1, 1100 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    const w = canvas.width = Math.max(1, Math.round(width * scale));
    const h = canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(pic.image, 0, 0, w, h);
    let result: { image: HTMLCanvasElement; origin: { x0: number; y0: number; k: number } } | null = null;
    segmenter.segment(canvas, (out) => {
      const masks = out.confidenceMasks;
      const mask = masks?.[1] ?? masks?.[0];
      if (!mask) return;
      const prob = mask.getAsFloat32Array();
      const image = ctx.createImageData(w, h);
      let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = prob[Math.floor(y * mask.height / h) * mask.width + Math.floor(x * mask.width / w)];
        const a = Math.max(0, Math.min(1, (v - .35) * 3.4));
        image.data[(y * w + x) * 4 + 3] = Math.round(a * 255);
        if (v > .5) { count++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      }
      if (count < w * h * .012 || count > w * h * .985) return;
      ctx.putImageData(image, 0, 0);
      const cut = document.createElement("canvas");
      cut.width = x1 + 1 - x0;
      cut.height = y1 + 1 - y0;
      cut.getContext("2d")!.drawImage(canvas, -x0, -y0);
      result = { image: cut, origin: { x0, y0, k: w / width } };
    });
    return result;
  } finally {
    segmenter.close();
  }
}

// Both WASM and the segmentation model are served locally. Only run inference
// on demand, on a bounded copy of the original, never on each slider change.
export async function isolatePeople(pic: Picture): Promise<Picture | null> {
  const segmenter = await createSegmenter();
  try {
    const { width, height } = pic.image;
    const scale = Math.min(1,960/Math.max(width,height));
    const canvas = document.createElement("canvas");
    const w=canvas.width=Math.max(1,Math.round(width*scale));
    const h=canvas.height=Math.max(1,Math.round(height*scale));
    const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
    ctx.drawImage(pic.image,0,0,w,h);
    const image=ctx.getImageData(0,0,w,h);
    let x0=w,y0=h,x1=0,y1=0,count=0;
    segmenter.segment(canvas,result=>{
      const masks=result.confidenceMasks;
      const mask=masks?.[1] ?? masks?.[0];
      if (!mask) return;
      const prob=mask.getAsFloat32Array();
      for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
        const i=(y*w+x)*4;
        const value=prob[Math.floor(y*mask.height/h)*mask.width+Math.floor(x*mask.width/w)];
        if (value>.55) {
          count++;
          x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
        }
        const amount=Math.max(0,Math.min(1,(value-.4)*5));
        for (let c=0;c<3;c++) image.data[i+c]=255*(1-amount)+amount*image.data[i+c]*.86;
      }
    });
    if (count<w*h*.012 || count>w*h*.985) return null;
    ctx.putImageData(image,0,0);
    const cut=document.createElement("canvas");
    cut.width=x1+1-x0;
    cut.height=y1+1-y0;
    cut.getContext("2d")!.drawImage(canvas,-x0,-y0);
    return { ...pic,image:cut };
  } finally {
    segmenter.close();
  }
}
