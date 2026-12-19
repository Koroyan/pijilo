import type { Locale } from "@/i18n/config";

export const groups = ["figures", "photos", "lights", "maps", "words"] as const;
export type GiftGroup = typeof groups[number];
export type Gift = {
  slug: string;
  image: string;
  group: GiftGroup;
  title: string;
  text: string;
  keywords: string;
};

// One catalog for the public gallery, sitemap and workshop.
export function gifts(locale: Locale): Gift[] {
  const t = (ka: string, en: string, ru: string) => locale === "ka" ? ka : locale === "en" ? en : ru;
  const item = (slug: string, image: string, group: GiftGroup, title: string, text: string, keywords = "") =>
    ({ slug, image: "/" + image + ".webp", group, title, text, keywords });
  return [
    item("living-photo", "print-lab/living", "photos", t("ცოცხალი ფოტო", "Living photo", "Живое фото"),
      t("მოკლე ვიდეო დაბეჭდილ სურათად: გადასწიე ცხაური და კადრი მოძრაობს.", "A short clip in print: slide the grille and the picture moves.", "Короткое видео в печати: сдвиньте решётку — и кадр оживает."), "ვიდეო მოძრავი ანიმაცია video animation scanimation видео анимация"),
    item("mirror-portrait", "print-lab/mirror", "photos", t("სარკის პორტრეტი", "Mirror portrait", "Зеркальный портрет"),
      t("ფირფიტაზე უცნაური რკალია, სარკის ცილინდრში კი შენი პორტრეტი აეწყობა.", "A strange arc on the plate becomes your portrait in a mirror cylinder.", "Странная дуга на пластине складывается в ваш портрет в зеркальном цилиндре."), "სარკე პორტრეტი ანამორფოზი mirror anamorphic illusion зеркало анаморфоз"),
    item("invisible-photo", "print-lab/invisible", "photos", t("უხილავი ფოტო", "Invisible photo", "Невидимое фото"),
      t("გამჭვირვალე ბარათი ცარიელი ჩანს, ფილტრით კი შენი ფოტო ანათებს.", "A clear card that looks empty until a filter reveals your photo.", "Прозрачная карточка выглядит пустой, а через фильтр на ней светится ваше фото."), "უხილავი ფარული საიდუმლო პოლარიზაცია ბარათი invisible hidden secret polarized card невидимый скрытый секрет поляризация"),
    item("photo-album", "maker/album", "photos", t("ფოტოალბომი", "Photo book", "Фотоальбом"),
      t("შეარჩიე ყდა და შეაგროვე 3–15 ფოტო მინიატიურულ წიგნში.", "Design a cover and collect 3–15 photos in a miniature book.", "Оформите обложку и соберите от 3 до 15 фото в мини-книге."), "ალბომი წიგნი album book"),
    item("shadow-lamp", "print-lab/shadow", "lights", t("ჩრდილის სანათი", "Shadow lamp", "Теневой светильник"),
      t("შენი ფოტოს სილუეტი კედელზე. აირჩიე სანათი ან პროექტორი.", "Cast your silhouette on the wall with a lamp or projector.", "Ваш силуэт на стене. Выберите светильник или проектор."), "ფოტო photo სინათლე სილუეტი"),
    item("pop", "pop/couple", "figures", "PIJILO Pop",
      t("შექმენი შენი ან წყვილის ფიგურა ერთი საერთო სადგამით.", "Turn a portrait or a couple’s photo into a figure on a shared base.", "Создайте фигурку по фото одного человека или пары на общей подставке."), "ფოტო pop ფიგურა წყვილი"),
    item("city-map", "maker/city", "maps", t("ქალაქის 3D რუკა", "3D city map", "3D-карта города"),
      t("აირჩიე უბანი, დახატე საზღვარი და მონიშნე საყვარელი ადგილი.", "Choose a neighbourhood, draw a boundary and mark a favourite spot.", "Выберите район, обведите границу и отметьте любимое место."), "თბილისი ქუჩა ქალაქი"),
    item("pijilo", "pijilo/four-views", "figures", t("PIJILO ფიგურა", "PIJILO figurine", "Фигурка PIJILO"),
      t("შენი მინიატურა ფოტოდან. აირჩიე 15, 20 ან 25 სმ.", "A miniature you from a photo. Choose 15, 20 or 25 cm.", "Ваша миниатюра по фото высотой 15, 20 или 25 см.")),
    item("lithophane", "lithophane/preview", "lights", t("ფოტოსანათი", "Photo light", "Фотосветильник"),
      t("ფოტო, რომელიც შუქზე ჩნდება. შეარჩიე სფერო, რკალი ან ცილინდრი.", "Reveal your photo in the light. Choose a globe, arc or cylinder.", "Фото проявляется на свету. Выберите сферу, дугу или цилиндр."), "ლითოფანი ლიტოფანი ლამპა lamp литофания"),
    item("keychain", "maker/keychain", "words", t("სახელიანი ბრელოკი", "Name keychain", "Брелок с именем"),
      t("ჩაწერე სახელი, შეარჩიე შრიფტი და შეუხამე ორი ფერი.", "Type a name, pick a font and pair two colours.", "Введите имя, выберите шрифт и сочетание двух цветов."), "გასაღები წარწერა"),
    item("pet", "maker/pet-steps", "figures", t("შენი ოთხფეხა მეგობარი", "Pet figurine", "Фигурка питомца"),
      t("შენი ძაღლის ან კატის ხელით მოხატული ფიგურა ფოტოდან.", "A hand-painted miniature of your cat or dog from a photo.", "Фигурка вашей кошки или собаки по фото с ручной росписью."), "ცხოველი ძაღლი კატა ფიგურა"),
    item("dual-portrait", "print-lab/dual", "photos", t("ორი პორტრეტი", "Dual portrait", "Двойной портрет"),
      t("მარცხნიდან ერთი ფოტო ჩანს, მარჯვნიდან კი მეორე.", "One panel shows different photos from the left and right.", "Слева видна одна фотография, справа другая.")),
    item("relief-map", "maker/relief", "maps", t("რელიეფური რუკა", "Relief map", "Рельефная карта"),
      t("გააცოცხლე შენი მთები და ხეობები. დაამატე გული ან წარწერა.", "Bring mountains and valleys to life with a heart or inscription.", "Воссоздайте горы и долины. Добавьте сердце или надпись."), "საქართველო მთა"),
    item("two-names", "maker/duo", "words", t("ორი სახელი", "Two names", "Два имени"),
      t("წინიდან ერთი სახელი იკითხება, გვერდიდან კი მეორე.", "Read one name from the front and another from the side.", "Спереди читается одно имя, сбоку другое."), "წყვილი"),
    item("filament-painting", "print-lab/paint", "photos", t("ოთხფერიანი ნახატი", "Four-colour artwork", "Картина в четырёх цветах"),
      t("მოარგე ფერთა პალიტრა შენს ფოტოს და ნახე, როგორ იცვლება ნახატი.", "Try different palettes on your photo and preview the artwork.", "Подберите палитру для фото и посмотрите, как меняется картина.")),
    item("voice", "maker/voice", "words", t("ხმის ქანდაკება", "Voice sculpture", "Скульптура голоса"),
      t("შეინახე ხმის ტალღა და მოუსმინე ჩანაწერს QR კოდით.", "Turn a message into a sound wave and replay it with a QR code.", "Сохраните звуковую волну и слушайте запись по QR-коду."), "ჩანაწერი ხმა აუდიო"),
    item("bust", "bust/single", "figures", t("3D ბიუსტი", "3D bust", "3D-бюст"),
      t("ერთი ადამიანის ან წყვილის პორტრეტი სადგამზე, შენი წარწერით.", "A sculpted portrait of one person or a couple, with an inscription.", "Скульптурный портрет одного человека или пары с вашей надписью."), "ფოტო ფიგურა photo фото"),
    item("string-art", "string-art/sample", "photos", "String Art",
      t("შენი პორტრეტი ერთი უწყვეტი ძაფით. შეარჩიე ჩარჩო და ფერი.", "Your portrait in a single continuous thread. Pick a frame and colour.", "Портрет из одной непрерывной нити. Выберите рамку и цвет."), "ფოტო ძაფი photo фото"),
    item("string-art-print", "string-art/print-sample", "photos", "String Art 3D",
      t("ათასობით წვრილი ხაზით შექმნილი ერთიანი პორტრეტი, 25 სმ-მდე.", "Thousands of fine lines form a single portrait up to 25 cm wide.", "Тысячи тонких линий образуют единый портрет до 25 см."), "ფოტო ძაფი photo фото"),
    item("ornament", "maker/ornament", "words", t("ნაძვის ხის სათამაშო", "Tree ornament", "Ёлочная игрушка"),
      t("დაამატე სახელი და წელი. შეარჩიე გული, ნაძვი, ვარსკვლავი ან ბურთი.", "Add a name and year to a heart, tree, star or bauble.", "Украсьте сердце, ёлочку, звезду или шар именем и годом."), "საახალწლო ახალი წელი christmas"),
    item("ornament-photo", "maker/ornament-photo", "photos", t("სათამაშო ფოტოთი", "Photo ornament", "Украшение с фото"),
      t("დაკიდე საყვარელი ფოტო ნაძვის ხეზე და ნახე მისი გამოსახულება შუქზე.", "Hang a favourite photo on the tree and watch it glow in the light.", "Повесьте любимое фото на ёлку и посмотрите на него на просвет."), "საახალწლო ახალი წელი christmas ნაძვი"),
  ];
}
