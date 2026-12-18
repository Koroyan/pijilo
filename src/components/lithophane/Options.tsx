import { useState } from "react";
import {
  shapes,
  shapeNames,
  limits,
  lockedWidth,
  maxBore,
  maxLight,
  standDefaults,
  heights,
  styles,
  layout,
  type Spec,
  type Shape as Cut,
} from "@/lib/lithophane/engine";
import { joint } from "@/lib/lithophane/solids";
import { Shape } from "./Controls";

type Translation = (ka: string, en: string, ru: string) => string;
const icons: Record<Cut, string> = {
  rectangle: "M2 5H22V19H2Z",
  square: "M3 3H21V21H3Z",
  circle: "M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20",
  heart: "M12 7a5 5 0 1 1 10 0Q22 13 12 22Q2 13 2 7a5 5 0 1 1 10 0Z",
  hexagon: "M2 12 7 3H17L22 12 17 21H7Z",
  oval: "M12 2a8 10 0 1 1 0 20 8 10 0 1 1 0-20",
  arch: "M4 22V10a8 8 0 1 1 16 0V22Z",
  diamond: "M12 2 22 12 12 22 2 12Z",
};
export function cutName(t: Translation, k: Cut) {
  const label = {
    rectangle: ["Rectangle", "Прямоуг."],
    square: ["Square", "Квадрат"],
    circle: ["Circle", "Круг"],
    heart: ["Heart", "Сердце"],
    hexagon: ["Hexagon", "Шестиуг."],
    oval: ["Oval", "Овал"],
    arch: ["Arch", "Арка"],
    diamond: ["Diamond", "Ромб"],
  }[k];
  return t(shapeNames[k], label[0], label[1]);
}

function Measure({
  name,
  title,
  value,
  min,
  max,
  unit,
  step = 1,
  set,
}: {
  name: string;
  title: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  step?: number;
  set: (n: number) => void;
}) {
  const [draft, edit] = useState<string>();
  const num = Number(draft);
  const invalid = draft !== undefined && (!Number.isFinite(num) || num < min || num > max || !Number.isInteger(num / step));
  return (
    <label className="lt-input">
      <span>{title}</span>
      <span>
        <input
          name={name}
          inputMode={step === 1 ? "numeric" : "decimal"}
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          aria-invalid={invalid}
          onChange={(e) => {
            edit(e.target.value);
            if (e.target.validity.valid && e.target.value) set(e.target.valueAsNumber);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft && invalid && Number.isFinite(num)) set(Math.max(min, Math.min(max, Math.round(num / step) * step)));
            edit(undefined);
          }}
        />
        <small>{unit}</small>
      </span>
      <small>
        {min}–{max} {unit}
      </small>
    </label>
  );
}
export function styleSpec(style: Spec["style"], h: number): Spec {
  const [min, max] = limits(style);
  const height = Math.min(max, Math.max(min, h));
  const shared: Spec = { style, height, frame: 3, range: "classic", aspect: "square" };
  if (style === "flat") return { ...shared, shape: "square", width: height };
  if (style === "globe") return { ...shared, ...standDefaults, opening: Math.min(44, maxLight(height)) };
  if (style === "lantern") return { ...shared, panels: 3, separate: true, diameter: 120 };
  return shared;
}
export function Options({
  spec,
  change,
  t,
  names,
  children,
  only,
}: {
  children: React.ReactNode;
  spec: Spec;
  change: (s: Spec) => void;
  t: Translation;
  names: Record<Spec["style"], string>;
  /** A studio preset (the photo ornament) offers only some models; with one, the choice is hidden. */
  only?: Spec["style"][];
}) {
  const { style, height } = spec;
  const [min, max] = limits(style);
  const { shape, width, hole, base, copies } = layout(spec);
  const flat = style === "flat",
    fixed = flat && lockedWidth(shape),
    cylinder = style === "lantern";
  const mm = t("მმ", "mm", "мм");
  function patch(changes: Partial<Spec>) {
    const next = { ...spec, ...changes };
    if (flat) {
      if (lockedWidth(next.shape)) next.width = next.height;
      if (next.hole) next.hole = Math.min(next.hole, maxBore(next.height, next.width ?? next.height));
    }
    if (base) {
      next.opening = Math.min(next.opening!, maxLight(next.height));
      next.stand = Math.max(next.stand!, next.opening + 20);
    }
    change(next);
  }
  const dims = (name: keyof Spec, title: string, value: number, lo: number, hi: number, step = 1) => (
    <Measure key={name} name={name} title={title} value={value} min={lo} max={hi} step={step} unit={mm} set={(v) => patch({ [name]: v })} />
  );
  return (
    <>
      <fieldset hidden={only?.length === 1}>
        <legend>{t("მოდელი", "Model", "Модель")}</legend>
        <div className="b-choice lt-shapes">
          {styles.filter((k) => !only || only.includes(k)).map((k) => (
            <button
              key={k}
              type="button"
              data-style={k}
              aria-pressed={style === k}
              onClick={() => {
                if (k !== style) change({ ...styleSpec(k, height), range: spec.range });
              }}
            >
              <Shape style={k} />
              {names[k]}
            </button>
          ))}
        </div>
      </fieldset>
      {flat && (
        <fieldset>
          <legend>{t("კონტური", "Outline", "Контур")}</legend>
          <div className="b-choice lt-cuts">
            {shapes.map((k) => (
              <button
                type="button"
                key={k}
                data-shape={k}
                aria-pressed={shape === k}
                onClick={() => {
                  if (shape !== k)
                    patch({
                      shape: k,
                      width: Math.min(
                        210,
                        Math.max(
                          min,
                          Math.round(
                            height * (k === "rectangle" ? 1.25 : k === "oval" || k === "arch" ? 0.75 : k === "hexagon" ? 2 / Math.sqrt(3) : 1),
                          ),
                        ),
                      ),
                    });
                }}
              >
                <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden>
                  <path d={icons[k]} stroke="currentColor" strokeWidth="1.5" fill="#ddb47444" strokeLinejoin="round" />
                </svg>
                {cutName(t, k)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {cylinder && (
        <fieldset>
          <legend>{t("სექციების რაოდენობა", "Photo panels", "Количество секций")}</legend>
          <div className="b-choice lt-count">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === copies}
                data-panels={n}
                onClick={() => patch({ panels: n, faceted: n > 2 && spec.faceted })}
              >
                {n}
              </button>
            ))}
          </div>
          {copies > 2 && (
            <div className="b-choice lt-positions">
              <button type="button" data-shell="round" aria-pressed={!spec.faceted} onClick={() => patch({ faceted: false })}>
                {t("მრგვალი", "Round", "Круглый")}
              </button>
              <button type="button" data-shell="faceted" aria-pressed={!!spec.faceted} onClick={() => patch({ faceted: true })}>
                {t("ბრტყელი წახნაგებით", "Flat faces", "С плоскими гранями")}
              </button>
            </div>
          )}
          <label className="lt-auto lt-repeat">
            <input type="checkbox" name="separate" checked={spec.separate} onChange={(e) => patch({ separate: e.target.checked })} />
            {t("თითო სექციაზე სხვადასხვა ფოტო", "Different photo on each panel", "Отдельное фото для каждой секции")}
          </label>
        </fieldset>
      )}
      {children}
      <fieldset>
        <legend>{t("ზომა", "Size", "Размер")}</legend>
        <div className="b-choice lt-heights">
          {flat && (
            <button
              type="button"
              data-keychain
              aria-pressed={!!hole && height === 45 && width === 45}
              onClick={() => patch({ height: 45, width: 45, frame: 2, shape: shape === "rectangle" ? "square" : shape, hole: 4, edge: 3 })}
            >
              {t("ბრელოკი", "Keychain", "Брелок")}
            </button>
          )}
          {heights.map((n) => (
            <button type="button" key={n} data-height={n} aria-pressed={n === height} onClick={() => patch({ height: n })}>
              {n} {mm}
            </button>
          ))}
        </div>
        <div className="lt-fields">
          {dims(
            "height",
            base
              ? t("სფეროს დიამეტრი", "Globe diameter", "Диаметр сферы")
              : fixed
                ? shape === "circle"
                  ? t("დიამეტრი", "Diameter", "Диаметр")
                  : t("სიმაღლე და სიგანე", "Height and width", "Высота и ширина")
                : t("სიმაღლე", "Height", "Высота"),
            height,
            min,
            max,
          )}
          {!fixed &&
            !base &&
            (cylinder
              ? dims("diameter", t("გარე დიამეტრი", "Outer diameter", "Внешний диаметр"), spec.diameter!, 55, 190)
              : dims(
                  "width",
                  style === "arc" ? t("რკალის სიგრძე", "Arc length", "Длина дуги") : t("სიგანე", "Width", "Ширина"),
                  width,
                  min,
                  210,
                ))}
          {!base && dims("frame", t("ჩარჩო", "Border", "Рамка"), spec.frame, 2, 6)}
        </div>
      </fieldset>
      {flat && (
        <div className="lt-edit lt-extra">
          <label className="lt-auto">
            <input name="keychain" type="checkbox" checked={!!hole} onChange={(e) => patch({ hole: e.target.checked ? 4 : 0, edge: 3 })} />
            {t("ზემოთ რგოლის ხვრელი", "Add a keyring hole", "Отверстие для кольца сверху")}
          </label>
          {!!hole && (
            <>
              <div className="lt-fields">
                {dims("hole", t("დიამეტრი", "Diameter", "Диаметр"), hole, 2, maxBore(height, width), 0.5)}
                {dims("edge", t("კიდემდე", "Edge gap", "До края"), spec.edge!, 2, 5)}
              </div>
              {shape === "heart" && (
                <div className="b-choice lt-positions">
                  {(["left", "center", "right"] as const).map((hanger) => (
                    <button
                      key={hanger}
                      type="button"
                      data-hanger={hanger}
                      aria-pressed={spec.hanger === hanger}
                      onClick={() => patch({ hanger })}
                    >
                      {hanger === "left"
                        ? t("მარცხნივ", "Left", "Слева")
                        : hanger === "right"
                          ? t("მარჯვნივ", "Right", "Справа")
                          : t("ცენტრში", "Center", "По центру")}
                    </button>
                  ))}
                </div>
              )}
              <small>
                {t(
                  "ხვრელის გარშემო ფენა გასქელებულია. შეამოწმე, რომ რგოლი ფოტოს მთავარ ნაწილს არ ფარავდეს.",
                  "The hole has a reinforced rim. Keep the important details clear of the ring.",
                  "Край отверстия укреплён. Проверьте, что кольцо не закрывает важные детали.",
                )}
              </small>
            </>
          )}
        </div>
      )}
      {base && (
        <fieldset className="lt-base">
          <legend>{t("ხის LED სადგამი", "Wooden LED base", "Деревянная LED-подставка")}</legend>
          <div className="b-choice">
            {(["oak", "walnut"] as const).map((wood) => (
              <button type="button" data-wood={wood} key={wood} aria-pressed={wood === base.wood} onClick={() => patch({ wood })}>
                <i className={"lt-" + wood} />
                {wood === "oak" ? t("მუხა", "Oak", "Дуб") : t("კაკალი", "Walnut", "Орех")}
              </button>
            ))}
          </div>
          <div className="lt-fields">
            {dims("stand", t("სადგამის Ø", "Base Ø", "Ø подставки"), base.stand, base.opening + 20, 220)}
            {dims("rise", t("სადგამის სიმაღლე", "Base height", "Высота подставки"), base.rise, 10, 50)}
            {dims("opening", t("LED ღიობის Ø", "LED opening Ø", "Ø для LED"), base.opening, 18, maxLight(height))}
            {dims("neck", t("ყელის სიმაღლე", "Neck height", "Высота горловины"), base.neck, 7, 20)}
          </div>
          <small>
            {t("ყელის გარე დიამეტრი", "Collar outer diameter", "Внешний диаметр горловины")} {(joint(layout(spec)).outer * 2).toFixed(1)} {mm} ·{" "}
            {t("ჩასმის სიღრმე", "Seat depth", "Глубина посадки")} 2 {mm}
          </small>
        </fieldset>
      )}
    </>
  );
}
