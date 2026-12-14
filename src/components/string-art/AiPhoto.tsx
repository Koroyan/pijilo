"use client";
import { useRef, useState } from "react";
import { Check, ChevronDown, Copy, Sparkles } from "lucide-react";
import type { Shape } from "@/lib/string-art/engine";

type Topic = "portrait" | "couple" | "pet";
const subjects: Record<Topic, string> = {
  portrait:
    "Keep the person immediately recognizable. Preserve their age, head and jaw shape, eye spacing, gaze, nose, lips, hairline, facial hair, expression and any distinctive glasses. Never beautify or change facial proportions.",
  couple:
    "Keep BOTH people TOGETHER in ONE continuous composition. Preserve their identities separately, expressions, relative scale, left/right order, pose and closeness. Keep both faces fully visible, similarly lit and equally detailed. Preserve the small light gap or contour separating their profiles and hair. Never merge, swap, mirror, duplicate or separate them into panels.",
  pet: "Keep the exact animal, expression, head proportions, eye shape, snout, ears and asymmetrical markings. Group the fur into bold masses of light and dark, with clear ear tips, nose and bright separation around the eyes. Remove distracting individual hairs.",
};

export function photoPrompt(topic: Topic, shape: Shape) {
  const fit =
    shape === "heart"
      ? "Leave generous white space at top center for a heart-shaped notch and below the chin for the taper. Keep both eyes away from the notch."
      : shape === "circle"
        ? "Keep important features comfortably inside a centered circle, away from corners."
        : "Leave a slim, even margin inside the square.";
  return [
    "Edit the uploaded photo into a clean grayscale SOURCE image for a real single-colour string art generator. Return only the edited square image at high resolution. The generator will later draw straight lines between pins.",
    subjects[topic],
    "Use a tight head-and-shoulders crop, with the entire face visible. " + fit + " Do not draw the frame.",
    "Isolate the subject on pure white. Simplify clothing, scenery, skin texture, glare and distracting accessories. Use a few broad, connected tonal shapes. Lift muddy midtones, keep highlights open, separate hair from the face and preserve light gaps between dark shapes. Reserve near-black for the most important features. Avoid filling large regions solid black.",
    topic === "pet"
      ? "Define the silhouette and the direction of the muzzle with clear tonal boundaries."
      : "Selectively strengthen the eyebrows, eyelids, pupils, nostrils, lip line and jaw. Keep a light area between brows and eyes. Preserve the actual shape and angle of the nose, cheeks and smile. Avoid thick cartoon outlines.",
    "Aim for immediate recognition at thumbnail size. No simulated threads, hatching, strings, pins, line networks, halftone, colour, lettering, watermark, border, collage or mockup.",
  ].join("\n\n");
}

type Translate = (ka: string, en: string, ru: string) => string;
export function AiPhoto({ t, couple, shape }: { t: Translate; couple: boolean; shape: Shape }) {
  const [choice, setChoice] = useState<Topic | null>(null);
  const [copy, setCopy] = useState<{ prompt: string; ok: boolean } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const topic = choice ?? (couple ? "couple" : "portrait");
  const prompt = photoPrompt(topic, shape);
  const copied = copy?.prompt === prompt && copy.ok;
  async function copyText() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopy({ prompt, ok: true });
    } catch {
      box.current?.focus();
      box.current?.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        /* The selection stays available for manual copying. */
      }
      setCopy({ prompt, ok });
    }
  }
  return (
    <details className="sa-ai">
      <summary>
        <Sparkles size={20} />
        <span>
          {t("მოამზადე ფოტო AI-ით", "Prepare your photo with AI", "Подготовьте фото с ИИ")}
          <small>
            {t(
              "მზა პრომპტი String Art-ისთვის · სურვილისამებრ",
              "Copy a String Art prompt · optional",
              "Готовый промпт для String Art · по желанию",
            )}
          </small>
        </span>
        <ChevronDown size={17} />
      </summary>
      <div>
        <p>
          {t(
            "აირჩიე თემა და დააკოპირე ინგლისური პრომპტი. ჩასვი ChatGPT-ში ფოტოსთან ერთად. მიღებული შავ-თეთრი სურათი შეინახე და აქ ატვირთე.",
            "Choose a subject and copy the English prompt. Paste it into ChatGPT with your photo. Save the grayscale image and upload it here.",
            "Выберите сюжет и скопируйте промпт на английском. Вставьте его в ChatGPT вместе с фото. Сохраните чёрно-белый результат и загрузите сюда.",
          )}
        </p>
        <div className="b-choice">
          {(["portrait", "couple", "pet"] as const).map((key, i) => (
            <button type="button" aria-pressed={topic === key} key={key} onClick={() => setChoice(key)}>
              {[t("პორტრეტი", "Portrait", "Портрет"), t("წყვილი", "Couple", "Пара"), t("ცხოველი", "Pet", "Питомец")][i]}
            </button>
          ))}
        </div>
        <textarea
          lang="en"
          readOnly
          ref={box}
          value={prompt}
          rows={5}
          aria-label={t("AI პრომპტი", "AI prompt", "Промпт для ИИ")}
          onFocus={(e) => e.target.select()}
        />
        <div className="sa-copy">
          <button type="button" onClick={copyText} aria-live="polite">
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? t("დაკოპირდა", "Copied", "Скопировано") : t("პრომპტის კოპირება", "Copy prompt", "Скопировать промпт")}
          </button>
          <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">
            ChatGPT ↗
          </a>
        </div>
        {copy?.prompt === prompt && !copy.ok && (
          <small role="status">
            {t(
              "ტექსტი მონიშნულია. გამოიყენე „კოპირება“.",
              "Text selected. Choose Copy on your device.",
              "Текст выделен. Выберите «Копировать».",
            )}
          </small>
        )}
        <small>
          {t(
            "კოპირებისას ფოტო არსად იგზავნება. სხვა სერვისში ატვირთვა შენი არჩევანია.",
            "Copying shares no photos. You decide whether to upload to another service.",
            "При копировании фото никуда не отправляется. Загружать ли его в другой сервис, решаете вы.",
          )}
        </small>
      </div>
    </details>
  );
}
