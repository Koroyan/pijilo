import type { Localized } from "@/i18n/config";

/**
 * How the Vallejo catalog is organised in the PIJILO Market:
 * department → category → product line. Line ids come from scripts/vallejo/import.py.
 */

export type DepartmentId = "models" | "fine-arts";

export const departments: { id: DepartmentId; name: Localized; short: Localized }[] = [
  {
    id: "models",
    name: { ka: "მოდელები და მინიატურები", en: "Models & Miniatures", ru: "Модели и миниатюры" },
    short: { ka: "მოდელები", en: "Models", ru: "Модели" },
  },
  {
    id: "fine-arts",
    name: { ka: "სახვითი ხელოვნება", en: "Fine Arts", ru: "Изобразительное искусство" },
    short: { ka: "არტისტული", en: "Fine Arts", ru: "Для художников" },
  },
];

export type Category = { id: string; dept: DepartmentId; name: Localized; lines: string[] };

export const categories: Category[] = [
  { id: "brush-paints", dept: "models", name: { ka: "ფუნჯის საღებავები", en: "Brush paints", ru: "Краски для кисти" }, lines: ["model-color", "game-color", "xpress-color", "squidmar", "wizkids"] },
  { id: "airbrush-paints", dept: "models", name: { ka: "აეროგრაფის საღებავები", en: "Airbrush paints", ru: "Краски для аэрографа" }, lines: ["model-air", "game-air", "mecha-color", "premium"] },
  { id: "metallics", dept: "models", name: { ka: "მეტალიკები", en: "Metallics", ru: "Металлики" }, lines: ["metal-color", "liquid-metal", "true-metallic", "the-shifters"] },
  { id: "primers", dept: "models", name: { ka: "გრუნტები და ლაქები", en: "Primers & varnishes", ru: "Грунты и лаки" }, lines: ["surface-primer", "aerosol", "varnish"] },
  { id: "effects", dept: "models", name: { ka: "ეფექტები", en: "Weathering & effects", ru: "Эффекты и везеринг" }, lines: ["weathering-fx", "pigment-fx", "wash-fx", "diorama-fx"] },
  { id: "auxiliaries", dept: "models", name: { ka: "დამხმარე საშუალებები", en: "Mediums & auxiliaries", ru: "Вспомогательные средства" }, lines: ["auxiliary"] },
  { id: "scenery", dept: "models", name: { ka: "დიორამა და ტრაფარეტები", en: "Scenery & stencils", ru: "Диорамы и трафареты" }, lines: ["scenics", "scenery", "stencils"] },
  { id: "tools", dept: "models", name: { ka: "ფუნჯები და ხელსაწყოები", en: "Brushes & tools", ru: "Кисти и инструменты" }, lines: ["brushes", "tools", "accessories", "wet-palette", "airbrush"] },
  { id: "books", dept: "models", name: { ka: "წიგნები", en: "Books", ru: "Книги" }, lines: ["books"] },
  { id: "acrylics", dept: "fine-arts", name: { ka: "აკრილის საღებავები", en: "Acrylic paints", ru: "Акриловые краски" }, lines: ["artist-acrylic", "artist-fluid", "studio-acrylic"] },
  { id: "watercolor-textile", dept: "fine-arts", name: { ka: "აკვარელი და ქსოვილი", en: "Watercolor & textile", ru: "Акварель и текстиль" }, lines: ["watercolor", "textile", "liquid-gold"] },
  { id: "mediums", dept: "fine-arts", name: { ka: "გესო, მედიუმები, ტექსტურები", en: "Gesso, mediums & textures", ru: "Гессо, медиумы, текстуры" }, lines: ["gesso", "artist-mediums", "artist-textures", "auxiliary-fa"] },
  { id: "fa-varnish", dept: "fine-arts", name: { ka: "მხატვრული ლაქები", en: "Artist varnishes", ru: "Художественные лаки" }, lines: ["artist-varnish"] },
];

type Line = { name: Localized; accent: string; desc: Localized };

const brand = (n: string): Localized => ({ ka: n, en: n, ru: n });

export const lines: Record<string, Line> = {
  "model-color": {
    name: brand("Model Color"),
    accent: "#7a5b3c",
    desc: {
      ka: "მქრქალი, დაფარვადი აკრილის საღებავები პიგმენტის მაღალი კონცენტრაციით — კლასიკური ხაზი ფუნჯით ფიგურების, ტექნიკისა და დიორამების მოსახატად.",
      en: "Matt, opaque acrylic colors with a high pigment concentration — the classic range for brush painting figures, vehicles and dioramas.",
      ru: "Матовые кроющие акриловые краски с высокой концентрацией пигмента — классика для росписи кистью фигур, техники и диорам.",
    },
  },
  "model-air": {
    name: brand("Model Air"),
    accent: "#4f6b7a",
    desc: {
      ka: "აეროგრაფისთვის შექმნილი, გამოსაყენებლად მზა მქრქალი აკრილი — სამხედრო და საავიაციო ფერების უზარმაზარი არჩევანით.",
      en: "Ready-to-use matt acrylics formulated for the airbrush, with a huge range of military and aviation colors.",
      ru: "Готовые к работе матовые акрилы для аэрографа с огромным выбором военных и авиационных цветов.",
    },
  },
  "game-color": {
    name: brand("Game Color"),
    accent: "#8d3b52",
    desc: {
      ka: "ცოცხალი, ინტენსიური ფერები, შექმნილი პროფესიონალ მხატვრებთან ერთად ფენტეზის, სამეცნიერო ფანტასტიკისა და ვარგეიმის მინიატურებისთვის.",
      en: "Vivid, intense colors developed with professional artists for fantasy, sci-fi and wargame miniatures.",
      ru: "Яркие насыщенные цвета, созданные вместе с профессиональными художниками для фэнтези, sci-fi и варгейм-миниатюр.",
    },
  },
  "xpress-color": {
    name: brand("Xpress Color"),
    accent: "#b0472f",
    desc: {
      ka: "ერთფენიანი საღებავები, რომლებიც ერთ შრეში ქმნის ჩრდილსაც და შუქსაც — გაფერადებული არმიისკენ უსწრაფესი გზა.",
      en: "One-coat colors that shade and highlight in a single layer — the fastest way to a painted army.",
      ru: "Краски в один слой, которые сразу дают и тени, и блики, — самый быстрый путь к раскрашенной армии.",
    },
  },
  squidmar: {
    name: brand("Squidmar Color"),
    accent: "#3d5f8f",
    desc: {
      ka: "72 ფერი და დამხმარე საშუალება, შექმნილი Squidmar Miniatures-თან ერთად თანამედროვე მინიატურული ფერწერისთვის.",
      en: "72 colors and auxiliaries created together with Squidmar Miniatures for modern miniature painting.",
      ru: "72 цвета и вспомогательные средства, созданные вместе со Squidmar Miniatures для современной росписи миниатюр.",
    },
  },
  wizkids: {
    name: brand("WizKids Premium Paints"),
    accent: "#5a3f86",
    desc: {
      ka: "WizKids-ის ლიცენზირებული ნაკრებები 8 მლ ბოთლებში, ნაბიჯ-ნაბიჯ ინსტრუქციით.",
      en: "Licensed WizKids paint sets in 8 ml bottles with step-by-step guides.",
      ru: "Лицензионные наборы WizKids во флаконах по 8 мл с пошаговыми инструкциями.",
    },
  },
  "game-air": {
    name: brand("Game Air"),
    accent: "#7b3f6e",
    desc: {
      ka: "აეროგრაფის საღებავები ფენტეზის, ვარგეიმისა და sci-fi ფიგურებისთვის, ულტრაწვრილი პიგმენტებით.",
      en: "Airbrush colors for fantasy, wargame and sci-fi figures with ultra-fine pigments.",
      ru: "Краски для аэрографа для фэнтези, варгейм и sci-fi фигур с ультратонкими пигментами.",
    },
  },
  "mecha-color": {
    name: brand("Mecha Color"),
    accent: "#3e6d73",
    desc: {
      ka: "აეროგრაფის აკრილი რობოტებისთვის, Gundam-ისა და sci-fi ტექნიკისთვის — რეცხვებით, ამინდის ეფექტებითა და ლაქებით.",
      en: "Airbrush acrylics designed for robots, Gundam and sci-fi vehicles, including washes, weathering and varnishes.",
      ru: "Акрил для аэрографа для роботов, Gundam и sci-fi техники — с отмывками, эффектами старения и лаками.",
    },
  },
  premium: {
    name: brand("Premium Airbrush Color"),
    accent: "#2f5f86",
    desc: {
      ka: "მაღალი მდგრადობის აეროგრაფის საღებავები, შესანიშნავი მიკრობით ლითონზე, პლასტმასზე, ფისსა და სხვა ზედაპირებზე.",
      en: "Highly resistant airbrush colors with excellent adhesion on metal, plastic, resin and more.",
      ru: "Высокостойкие краски для аэрографа с отличной адгезией к металлу, пластику, смоле и другим поверхностям.",
    },
  },
  "metal-color": {
    name: brand("Metal Color"),
    accent: "#6d7177",
    desc: {
      ka: "წყალზე დამზადებული მეტალიკები ალუმინის პიგმენტით — რეალისტური, გაპრიალებული ლითონის ეფექტისთვის.",
      en: "Water-based metallics with aluminium pigments for a realistic polished-metal finish.",
      ru: "Металлики на водной основе с алюминиевым пигментом для реалистичного эффекта полированного металла.",
    },
  },
  "liquid-metal": {
    name: brand("Liquid Metal"),
    accent: "#9b7a2f",
    desc: {
      ka: "ბრწყინვალე მეტალიკები სპირტის ბაზაზე, ნამდვილი ლითონის პიგმენტებით.",
      en: "Brilliant alcohol-based metallics made with real metal pigments.",
      ru: "Блестящие металлики на спиртовой основе с настоящими металлическими пигментами.",
    },
  },
  "true-metallic": {
    name: brand("True Metallic Metal"),
    accent: "#7d6a4b",
    desc: {
      ka: "მეტალიკის საღებავები BSL სისტემით — კონტროლირებადი, თანაბარი და რეალისტური ლითონის ეფექტი.",
      en: "Metallic paints built on the BSL system for controlled, consistent and realistic metal effects.",
      ru: "Металлические краски на системе BSL — контролируемый, ровный и реалистичный металлический эффект.",
    },
  },
  "the-shifters": {
    name: brand("The Shifters"),
    accent: "#4d4a8a",
    desc: {
      ka: "ფერცვალებადი მეტალიკის ნაკრებები აეროგრაფისთვის — ტონი იცვლება ხედვის კუთხის მიხედვით.",
      en: "Color-shifting metallic airbrush sets that change tone with the viewing angle.",
      ru: "Наборы металликов-хамелеонов для аэрографа: оттенок меняется в зависимости от угла зрения.",
    },
  },
  "surface-primer": {
    name: brand("Surface Primer"),
    accent: "#5e6158",
    desc: {
      ka: "მტკიცე, წყალზე დამზადებული აკრილის გრუნტები, რომლებიც პლასტმასს, ფისსა და ლითონს შესაღებად ამზადებს.",
      en: "Tough, water-based acrylic primers that prepare plastic, resin and metal for painting.",
      ru: "Прочные акриловые грунты на водной основе для подготовки пластика, смолы и металла к покраске.",
    },
  },
  aerosol: {
    name: { ka: "აეროზოლები", en: "Aerosols", ru: "Аэрозоли" },
    accent: "#56606b",
    desc: {
      ka: "სპრეი-გრუნტები და ლაქები ლითონის, პლასტმასისა და ფისისთვის — არმიის დაგრუნტვის უსწრაფესი გზა.",
      en: "Spray primers and varnishes for metal, plastic and resin — the quickest way to prime an army.",
      ru: "Аэрозольные грунты и лаки для металла, пластика и смолы — самый быстрый способ загрунтовать армию.",
    },
  },
  varnish: {
    name: { ka: "ლაქები", en: "Varnishes", ru: "Лаки" },
    accent: "#8a7a5c",
    desc: {
      ka: "წყალზე დამზადებული პოლიურეთანისა და აკრილის ლაქები — მაღალი მდგრადობითა და UV დაცვით.",
      en: "Water-based polyurethane and acrylic varnishes with superior resistance and UV protection.",
      ru: "Полиуретановые и акриловые лаки на водной основе с высокой стойкостью и UV-защитой.",
    },
  },
  "weathering-fx": {
    name: brand("Weathering FX"),
    accent: "#6b4f35",
    desc: {
      ka: "გამოსაყენებლად მზა ტალახის, ჟანგისა და ძრავის ეფექტები, რომლებიც მოდელს ცოცხალ ისტორიას სძენს.",
      en: "Ready-to-use mud, rust and engine effects that tell a model’s operational story.",
      ru: "Готовые эффекты грязи, ржавчины и масла, которые рассказывают «боевую историю» модели.",
    },
  },
  "pigment-fx": {
    name: brand("Pigment FX"),
    accent: "#9a6a3e",
    desc: {
      ka: "ბუნებრივი მიწის და სინთეზური პიგმენტები მტვრის, ჟანგისა და ჭვარტლის ეფექტებისთვის.",
      en: "Natural earth and synthetic pigments for dust, rust and soot effects.",
      ru: "Натуральные земляные и синтетические пигменты для эффектов пыли, ржавчины и копоти.",
    },
  },
  "wash-fx": {
    name: brand("Wash FX"),
    accent: "#4b5a3c",
    desc: {
      ka: "წყალზე დამზადებული რეცხვები, რომლებიც წამებში ამატებს სიღრმეს, ჩრდილებსა და ჭუჭყს.",
      en: "Water-based washes that add depth, shadows and grime in seconds.",
      ru: "Отмывки на водной основе, которые за секунды добавляют глубину, тени и грязь.",
    },
  },
  "diorama-fx": {
    name: brand("Diorama FX"),
    accent: "#5d6b46",
    desc: {
      ka: "მიწის, ტალახის, წყლისა და გრუნტის ტექსტურები რეალისტური დიორამებისა და ბაზებისთვის.",
      en: "Earth, mud, water and ground textures for realistic dioramas and bases.",
      ru: "Текстуры земли, грязи, воды и грунта для реалистичных диорам и подставок.",
    },
  },
  auxiliary: {
    name: { ka: "დამხმარე საშუალებები", en: "Auxiliary Products", ru: "Вспомогательные средства" },
    accent: "#6a6f7a",
    desc: {
      ka: "გამხსნელები, მედიუმები, ნიღბები, საწმენდები და სხვა აუცილებელი საშუალებები ფუნჯისა და აეროგრაფისთვის.",
      en: "Thinners, mediums, masks, cleaners and other essentials for brush and airbrush.",
      ru: "Разбавители, медиумы, маски, очистители и другое необходимое для кисти и аэрографа.",
    },
  },
  scenics: {
    name: brand("Vallejo Scenics"),
    accent: "#7b6450",
    desc: {
      ka: "1/35 და 1/72 მასშტაბის დიორამის აქსესუარები და ბაზები.",
      en: "1/35 and 1/72 scale diorama accessories and scenic bases.",
      ru: "Аксессуары для диорам и подставки в масштабах 1/35 и 1/72.",
    },
  },
  scenery: {
    name: brand("Vallejo Scenery"),
    accent: "#5f7a3d",
    desc: {
      ka: "მინიატურული ბალახის კონები და მცენარეულობა, რომლებიც ნებისმიერ სცენას რეალიზმს მატებს.",
      en: "Miniature tufts and vegetation that add realism to any scene.",
      ru: "Миниатюрные пучки травы и растительность для реализма любой сцены.",
    },
  },
  stencils: {
    name: brand("Vallejo Stencils"),
    accent: "#5c6670",
    desc: {
      ka: "გამჭვირვალე ტრაფარეტები ნიშნებითა და ორნამენტებით მოდელებისა და ხელნაკეთი ნივთებისთვის.",
      en: "Translucent hobby stencils with markings and patterns for models and crafts.",
      ru: "Прозрачные трафареты с маркировками и узорами для моделей и хобби.",
    },
  },
  brushes: {
    name: { ka: "ფუნჯები", en: "Hobby Brushes", ru: "Кисти" },
    accent: "#3c4b3f",
    desc: {
      ka: "ნატურალური და სინთეზური ფუნჯები დეტალებისთვის, სიზუსტისთვის, ეფექტებისა და მშრალი ფუნჯის ტექნიკისთვის.",
      en: "Natural-hair and synthetic brushes for detail, precision, effects and dry brushing.",
      ru: "Кисти из натурального и синтетического ворса для деталей, точной работы, эффектов и драйбраша.",
    },
  },
  tools: {
    name: { ka: "ხელსაწყოები", en: "Hobby Tools", ru: "Инструменты" },
    accent: "#4a4f57",
    desc: {
      ka: "ზუსტი ხელსაწყოები — საჭრელები, ქლიბები, ბურღები, პინცეტები და სხვა.",
      en: "Precision hobby tools — cutters, files, drills, tweezers and more.",
      ru: "Точные инструменты — кусачки, надфили, свёрла, пинцеты и многое другое.",
    },
  },
  accessories: {
    name: { ka: "აქსესუარები", en: "Accessories", ru: "Аксессуары" },
    accent: "#6b5d52",
    desc: {
      ka: "საღებავების სადგამები, პალიტრები, პიპეტები და სხვა სამუშაო მაგიდის დამხმარეები.",
      en: "Paint stands, palettes, pipettes and other workbench helpers.",
      ru: "Подставки для красок, палитры, пипетки и другие помощники на рабочем столе.",
    },
  },
  "wet-palette": {
    name: { ka: "სველი პალიტრა", en: "Wet Palette", ru: "Влажная палитра" },
    accent: "#2f7a72",
    desc: {
      ka: "სველი პალიტრა და შემცვლელები, რომლებიც აკრილს საათობით ინარჩუნებს ნოტიოდ.",
      en: "Wet palette and refills that keep acrylics workable for hours.",
      ru: "Влажная палитра и сменные материалы, сохраняющие акрил рабочим часами.",
    },
  },
  airbrush: {
    name: { ka: "აეროგრაფები და კომპრესორები", en: "Airbrushes & Compressors", ru: "Аэрографы и компрессоры" },
    accent: "#3f4652",
    desc: {
      ka: "Vallejo-ს აეროგრაფები, კომპრესორები და სათადარიგო ნაწილები.",
      en: "Vallejo airbrushes, compressors and spare parts.",
      ru: "Аэрографы, компрессоры и запчасти Vallejo.",
    },
  },
  books: {
    name: { ka: "წიგნები", en: "Publications", ru: "Книги" },
    accent: "#7a4b3a",
    desc: {
      ka: "წიგნები ფერწერის, ამინდის ეფექტებისა და დიორამების შესახებ ცნობილი მოდელისტებისგან.",
      en: "Painting, weathering and diorama books by leading modellers.",
      ru: "Книги по росписи, везерингу и диорамам от известных моделистов.",
    },
  },
  "artist-acrylic": {
    name: brand("Acrylic Artist Color"),
    accent: "#a2402f",
    desc: {
      ka: "სქელი კონსისტენციის მხატვრული აკრილი საუკეთესო, სინათლემდგრადი პიგმენტებით — შემავსებლებისა და ფერის ცვლილების გარეშე.",
      en: "Heavy-body artist acrylics with the finest lightfast pigments — no fillers, no color shift.",
      ru: "Густой художественный акрил с лучшими светостойкими пигментами — без наполнителей и изменения цвета при высыхании.",
    },
  },
  "artist-fluid": {
    name: brand("Acrylic Artist Fluid"),
    accent: "#2f6c8c",
    desc: {
      ka: "თხევადი მხატვრული აკრილი პიგმენტის მაღალი შემცველობით — ლესირებისთვის, ჩასხმისთვის და წვრილი დეტალებისთვის.",
      en: "Fluid artist acrylics with a high pigment load for glazing, pouring and fine detail.",
      ru: "Жидкий художественный акрил с высоким содержанием пигмента для лессировок, заливок и тонких деталей.",
    },
  },
  "studio-acrylic": {
    name: brand("Acrylic Studio"),
    accent: "#c27a2c",
    desc: {
      ka: "მდგრადი სტუდიური აკრილი სტუდენტებისა და მხატვრებისთვის — მაღალი ხარისხი ხელმისაწვდომ დონეზე.",
      en: "Permanent studio acrylics for students and artists — great quality at an accessible level.",
      ru: "Стойкий студийный акрил для студентов и художников — высокое качество по доступной цене.",
    },
  },
  watercolor: {
    name: brand("Liquid Watercolor"),
    accent: "#3a8fa6",
    desc: {
      ka: "თხევადი აკვარელი წვეთოვან ბოთლებში — კაშკაშა, გამჭვირვალე ფერები.",
      en: "Liquid watercolors in dropper bottles with brilliant, transparent colors.",
      ru: "Жидкая акварель во флаконах с пипеткой — яркие прозрачные цвета.",
    },
  },
  textile: {
    name: brand("Textile Color"),
    accent: "#a2457a",
    desc: {
      ka: "მდგრადი, რეცხვაგამძლე ქსოვილის საღებავები, რომლებიც ქსოვილზე რბილად და ხავერდოვნად შრება.",
      en: "Permanent, washable textile colors that dry soft and velvety on fabric.",
      ru: "Стойкие краски по ткани, выдерживающие стирку и высыхающие мягко и бархатисто.",
    },
  },
  "liquid-gold": {
    name: brand("Liquid Gold"),
    accent: "#a88732",
    desc: {
      ka: "სპირტზე დამზადებული მეტალიკები ნამდვილი ლითონის პიგმენტით — მოოქროვების ეფექტისთვის.",
      en: "Alcohol-based metallics with real metal pigments for gilding effects.",
      ru: "Металлики на спиртовой основе с настоящими металлическими пигментами для эффекта золочения.",
    },
  },
  gesso: {
    name: { ka: "გესო", en: "Gesso", ru: "Гессо" },
    accent: "#8c8579",
    desc: {
      ka: "გესო ტილოს, ხისა და სხვა შთამნთქმელი ზედაპირების დასაგრუნტად.",
      en: "Gessos that prime canvas, wood and other absorbent surfaces.",
      ru: "Гессо для грунтования холста, дерева и других впитывающих поверхностей.",
    },
  },
  "artist-mediums": {
    name: { ka: "მედიუმები", en: "Artist Mediums", ru: "Медиумы" },
    accent: "#5f7287",
    desc: {
      ka: "პრიალა, მქრქალი, გელისა და ჩასასხმელი მედიუმები, რომლებიც აკრილის თვისებებს ცვლის.",
      en: "Gloss, matt, gel, pouring and special mediums that change how acrylics behave.",
      ru: "Глянцевые, матовые, гелевые, заливочные и специальные медиумы, меняющие свойства акрила.",
    },
  },
  "artist-textures": {
    name: { ka: "ტექსტურები", en: "Artist Textures", ru: "Текстуры" },
    accent: "#8a7356",
    desc: {
      ka: "მქრქალი, დაფარვადი ტექსტურები რელიეფის, მოცულობისა და ზედაპირის ეფექტებისთვის.",
      en: "Matt, opaque textures for relief, volume and surface effects.",
      ru: "Матовые кроющие текстуры для рельефа, объёма и фактурных эффектов.",
    },
  },
  "artist-varnish": {
    name: { ka: "ლაქები", en: "Artist Varnishes", ru: "Лаки" },
    accent: "#8f7c55",
    desc: {
      ka: "ლაქები, რომლებიც დასრულებულ ნამუშევარს ერთიან სახეს აძლევს და იცავს.",
      en: "Varnishes that unify and protect finished artworks.",
      ru: "Лаки, выравнивающие и защищающие готовые работы.",
    },
  },
  "auxiliary-fa": {
    name: { ka: "აეროგრაფის მედიუმები", en: "Airbrush Mediums", ru: "Медиумы для аэрографа" },
    accent: "#56677a",
    desc: {
      ka: "აეროგრაფის მედიუმები: გამხსნელები, დინების გამაუმჯობესებლები, ნიღბები და საწმენდები.",
      en: "Airbrush mediums: thinners, flow improvers, masks and cleaners.",
      ru: "Медиумы для аэрографа: разбавители, улучшители текучести, маски и очистители.",
    },
  },
};

export const lineCategory = (lineId: string) => categories.find((c) => c.lines.includes(lineId));

/** Color families used by the color filter (from the catalog swatches). */
export const colorFamilies: { id: string; swatch: string; name: Localized }[] = [
  { id: "white", swatch: "#f6f4ef", name: { ka: "თეთრი", en: "White", ru: "Белый" } },
  { id: "grey", swatch: "#8c8f93", name: { ka: "ნაცრისფერი", en: "Grey", ru: "Серый" } },
  { id: "black", swatch: "#1f1f22", name: { ka: "შავი", en: "Black", ru: "Чёрный" } },
  { id: "red", swatch: "#b3262c", name: { ka: "წითელი", en: "Red", ru: "Красный" } },
  { id: "orange", swatch: "#e0752b", name: { ka: "ნარინჯისფერი", en: "Orange", ru: "Оранжевый" } },
  { id: "yellow", swatch: "#f0c43a", name: { ka: "ყვითელი", en: "Yellow", ru: "Жёлтый" } },
  { id: "green", swatch: "#4f7a3a", name: { ka: "მწვანე", en: "Green", ru: "Зелёный" } },
  { id: "blue", swatch: "#2f5f9e", name: { ka: "ლურჯი", en: "Blue", ru: "Синий" } },
  { id: "purple", swatch: "#6b3f8a", name: { ka: "იისფერი", en: "Purple", ru: "Фиолетовый" } },
  { id: "pink", swatch: "#e48aa4", name: { ka: "ვარდისფერი", en: "Pink", ru: "Розовый" } },
  { id: "brown", swatch: "#6b4429", name: { ka: "ყავისფერი", en: "Brown", ru: "Коричневый" } },
  { id: "skin", swatch: "#e9b48f", name: { ka: "კანის ტონები", en: "Skin tones", ru: "Телесные" } },
  { id: "metallic", swatch: "linear-gradient(135deg,#f3f3f3,#8d9196 45%,#e4e6e8 60%,#6d7176)", name: { ka: "მეტალიკი", en: "Metallic", ru: "Металлик" } },
];
