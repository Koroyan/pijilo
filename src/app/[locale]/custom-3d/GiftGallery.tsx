"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, AudioLines, BadgeCheck, Box, ChevronRight, Heart, Image as Photo, LayoutGrid, Lightbulb, Map, PencilLine, Search, Shapes, Users, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { groups, type Gift } from "@/lib/gifts";

const savedKey = "pijilo.gifts.v1";
const icons = { all: LayoutGrid, figures: Users, photos: Photo, lights: Lightbulb, maps: Map, words: AudioLines };
const choices = ["all", ...groups] as const;
const norm = (value: string) => value.toLowerCase().replace(/[-–]+/g, " ").trim();
type Props = { locale: Locale; products: Gift[]; initialGroup: string; initialQuery: string };

export function GiftGallery({ locale, products, initialGroup, initialQuery }: Props) {
  const t = (ka: string, en: string, ru: string) => locale === "ka" ? ka : locale === "en" ? en : ru;
  const labels = {
    all: t("ყველა", "All", "Все"), figures: t("ფიგურები", "Figurines", "Фигурки"), photos: t("ფოტოები", "Photo gifts", "С фото"),
    lights: t("სანათები", "Lights", "Светильники"), maps: t("რუკები", "Maps", "Карты"), words: t("სახელი და ხმა", "Names & voice", "Имена и голос"),
  };
  const [group, select] = useState<string>(initialGroup === "saved" || choices.some(k => k === initialGroup) ? initialGroup : "all");
  const [query, search] = useState(initialQuery);
  const [saved, save] = useState<string[]>([]);
  const guide = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const fav = t("რჩეულები", "Favourites", "Избранное");
  const base = "/" + locale + "/custom-3d/";
  useEffect(() => {
    function read() {
      try {
        const list: unknown = JSON.parse(localStorage.getItem(savedKey) ?? "[]");
        if (Array.isArray(list)) save(products.filter(p => list.includes(p.slug)).map(p => p.slug));
      } catch { /* The controls still work when storage is disabled. */ }
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, [products]);

  function toggle(slug: string) {
    const list = saved.includes(slug) ? saved.filter(id => id !== slug) : [...saved, slug];
    save(list);
    try { localStorage.setItem(savedKey, JSON.stringify(list)); } catch { /* Keep this session's selection. */ }
  }
  function filter(key: string, text = "") {
    select(key);
    search(text);
    const url = new URL(window.location.href);
    if (key === "all") url.searchParams.delete("group"); else url.searchParams.set("group", key);
    if (!text) url.searchParams.delete("q"); else url.searchParams.set("q", text);
    window.history.replaceState(null, "", url);
  }
  const terms = norm(query).split(/\s+/);
  const visible = products.filter(p => {
    if (group === "saved" ? !saved.includes(p.slug) : group !== "all" && p.group !== group) return false;
    const text = norm([p.slug, p.title, p.text, p.keywords, labels[p.group]].join(" "));
    return terms.every(word => text.includes(word));
  });
  const savedOnly = group === "saved";
  const emptySaved = savedOnly && !saved.length;
  const close = t("დახურვა", "Close", "Закрыть");
  const how = t("როგორ შევუკვეთო?", "How to order", "Как заказать");
  const title = t("პერსონალური საჩუქრები", "Personalized gifts", "Персональные подарки");
  const placeholder = t("მოძებნე საჩუქარი", "Search gifts", "Поиск подарков");

  return <div id="studio" className="gift-hub">
    <header className="gift-intro">
      <div className="gift-welcome">
        <span><Box size={17} strokeWidth={1.7}/> Personalized 3D</span>
        <h1>{title}</h1>
        <p>{t("აირჩიე ნივთი, მოარგე შენს გემოს და შეუკვეთე ონლაინ.", "Choose a gift, make it yours and order online.", "Выберите подарок, оформите его по-своему и закажите онлайн.")}</p>
        <button onClick={() => guide.current?.showModal()}>{how} <ChevronRight size={16}/></button>
      </div>
      <div className="gift-collage">
        <svg viewBox="0 0 460 206" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 80c-26 14-14 46 18 38 31-7 14-36-3-12-14 20 5 47 50 41m-15-10 16 10-14 12M394 38l4-16m7 22 13-13m-6 24 16-4" />
          <path d="m123 12 4 12 12 4-12 4-4 12-4-12-12-4 12-4zM427 134l4 12 11 4-11 4-4 12-4-12-11-4 11-4z" />
        </svg>
        {["photo-album", "pop", "city-map"].map(slug => {
          const product = products.find(p => p.slug === slug)!;
          return <a key={slug} href={base + slug} title={product.title}>
            <img src={product.image} width={184} height={184} alt={product.title} />
          </a>;
        })}
      </div>
    </header>
    <dialog className="gift-help" ref={guide} aria-labelledby="gift-guide-title" onClick={event => { if(event.target===guide.current) guide.current.close(); }}>
      <div>
        <button onClick={() => guide.current?.close()} aria-label={close}><X size={20}/></button>
        <h2 id="gift-guide-title">{how}</h2>
        <ol>
          <li><Shapes/>{t("აირჩიე საჩუქარი. გულზე დაჭერით შეგიძლია რჩეულებში შეინახო.", "Choose a gift or tap the heart to save it to your favourites.", "Выберите подарок или нажмите на сердце, чтобы добавить в избранное.")}</li>
          <li><PencilLine/>{t("გახსენი ნივთი, დაამატე შენი ფოტო, ტექსტი ან ჩანაწერი და შეარჩიე დეტალები.", "Open the gift, add a photo, words or a recording and choose the details.", "Откройте подарок, добавьте фото, текст или запись и выберите детали.")}</li>
          <li><BadgeCheck/>{t("გადაამოწმე არჩევანი და გამოგვიგზავნე შეკვეთა. ფასსა და ვადას შენთან დავაზუსტებთ.", "Review your choices and send the order. We’ll confirm the price and timing with you.", "Проверьте детали и отправьте заказ. Мы свяжемся с вами и подтвердим цену и сроки.")}</li>
        </ol>
      </div>
    </dialog>
    <div className="gift-toolbar">
      <div role="group" className="gift-tabs" aria-label={t("კატეგორია", "Category", "Категория")}>
        {choices.map(key => {
          const Icon = icons[key];
          return <button key={key} aria-pressed={group===key} onClick={() => filter(key)}><Icon size={16}/>{labels[key]}</button>;
        })}
      </div>
      <div className="gift-tools">
        <label><Search size={18}/><input ref={input} type="search" maxLength={80} value={query} aria-label={placeholder} placeholder={placeholder}
          onChange={e=>filter(group,e.target.value)} onKeyDown={e=>{if(e.key==="Escape") filter(group);}}/>
          {query && <button type="button" onClick={()=>{filter(group);input.current?.focus();}} aria-label={t("გასუფთავება", "Clear search", "Очистить поиск")}><X size={17}/></button>}
        </label>
        <button className="gift-saved" aria-pressed={savedOnly} title={fav} aria-label={fav+" ("+saved.length+")"} onClick={()=>filter(savedOnly?"all":"saved")}><Heart size={18} fill={savedOnly?"currentColor":"none"}/>{saved.length>0 && <span>{saved.length}</span>}</button>
      </div>
    </div>
    <p className={savedOnly || query ? "gift-count" : "sr-only"} role="status">{savedOnly ? fav : t("ნაპოვნია", "Results", "Найдено")} · {visible.length}</p>
    <ul className="gift-grid">
      {visible.map((p,i) => {
        const chosen = saved.includes(p.slug);
        return <li key={p.slug}>
          <a href={base+p.slug}>
            <div className="gift-image"><img src={p.image} width={480} height={480} loading={i<4?"eager":"lazy"} alt="" /></div>
            <h2>{p.title}<ArrowUpRight size={19} strokeWidth={1.8}/></h2>
            <p>{p.text}</p>
          </a>
          <button type="button" aria-label={(chosen?t("რჩეულებიდან ამოღება","Remove from favourites","Убрать из избранного"):t("რჩეულებში დამატება","Add to favourites","Добавить в избранное"))+" · "+p.title}
            aria-pressed={chosen} onClick={()=>toggle(p.slug)}><Heart size={18} strokeWidth={1.8} fill={chosen?"currentColor":"none"}/></button>
        </li>;
      })}
    </ul>
    {!visible.length && <div className="gift-empty">
      {emptySaved?<Heart size={31}/>:<Search size={31}/>}
      <h2>{emptySaved?t("რჩეულები ჯერ არ გაქვს", "No favourites yet", "Пока нет избранного"):t("საჩუქარი ვერ ვიპოვეთ", "No matching gifts", "Ничего не найдено")}</h2>
      <p>{emptySaved?t("შესანახად საჩუქრის ფოტოზე გულს დააჭირე.", "Tap a heart on a gift to save it.", "Нажмите на сердце на фото подарка."):t("სცადე სხვა სიტყვა ან დაათვალიერე ყველა საჩუქარი.", "Try another word or browse all gifts.", "Попробуйте другое слово или откройте весь каталог.")}</p>
      <button onClick={()=>filter("all")}>{t("ყველა საჩუქარი", "Show all gifts", "Все подарки")}</button>
    </div>}
  </div>;
}
