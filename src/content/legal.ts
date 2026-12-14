import type { Localized } from "@/i18n/config";

/**
 * Legal and customer-information pages (/[locale]/info/<slug>).
 * Plain, honest wording. {tbilisi} and {regions} are replaced with the current delivery fees,
 * {preorderTitle} / {leadPolicy} with the label and delivery-time wording of products sold by individual order
 * (lib/market/stock-text.ts; depends on admin → Settings).
 * Have a lawyer review these texts before going live.
 */
export type LegalSlug = "terms" | "privacy" | "returns" | "delivery";
export const legalSlugs: LegalSlug[] = ["delivery", "returns", "terms", "privacy"];

type Section = { h: Localized; p: Localized[] };
type Page = { title: Localized; description: Localized; sections: Section[] };

export const legalPages: Record<LegalSlug, Page> = {
  delivery: {
    title: { ka: "მიწოდება", en: "Delivery", ru: "Доставка" },
    description: {
      ka: "მიწოდების ფასები და პირობები — თბილისი, საქართველოს რეგიონები და საზღვარგარეთ.",
      en: "Delivery prices and terms — Tbilisi, the regions of Georgia and abroad.",
      ru: "Стоимость и условия доставки — Тбилиси, регионы Грузии и за рубеж.",
    },
    sections: [
      {
        h: { ka: "ფასები", en: "Prices", ru: "Стоимость" },
        p: [
          { ka: "თბილისი — {tbilisi}.", en: "Tbilisi — {tbilisi}.", ru: "Тбилиси — {tbilisi}." },
          { ka: "საქართველოს რეგიონები — {regions}.", en: "Regions of Georgia — {regions}.", ru: "Регионы Грузии — {regions}." },
          { ka: "საზღვარგარეთ — ფასი და ვადა შეთანხმებით, ქვეყნის მიხედვით.", en: "Abroad — price and timing by agreement, depending on the country.", ru: "За рубеж — стоимость и сроки по договорённости, в зависимости от страны." },
        ],
      },
      {
        h: { ka: "ვადები", en: "Timing", ru: "Сроки" },
        p: [
          {
            ka: "მარკეტის პროდუქციას ვაგზავნით გადახდის დადასტურების შემდეგ; ზუსტ დროს შეკვეთის დადასტურებისას გეტყვით.",
            en: "Market products ship once the payment is confirmed; we tell you the exact timing when we confirm the order.",
            ru: "Товары маркета отправляем после подтверждения оплаты; точные сроки сообщим при подтверждении заказа.",
          },
          {
            ka: "მარკეტის პროდუქტები, რომლებიც მონიშნულია „{preorderTitle}“, სპეციალურად შენი შეკვეთისთვის ჩამოგვაქვს. {leadPolicy}",
            en: "Market products marked “{preorderTitle}” are brought in especially for your order. {leadPolicy}",
            ru: "Товары маркета с пометкой «{preorderTitle}» мы привозим специально под ваш заказ. {leadPolicy}",
          },
          {
            ka: "პერსონალური ფიგურა მზადდება ინდივიდუალურად — დამზადების ვადას დეტალების შეთანხმებისას გეტყვით.",
            en: "A personalized figurine is made individually — we agree on the production time together with the details.",
            ru: "Персональная фигурка изготавливается индивидуально — срок изготовления согласуем вместе с деталями.",
          },
        ],
      },
      {
        h: { ka: "როგორ ხდება", en: "How it works", ru: "Как это происходит" },
        p: [
          {
            ka: "მიწოდებამდე დაგიკავშირდებით მითითებულ ტელეფონზე. გთხოვ, შეკვეთისას სწორად მიუთითე მისამართი და ნომერი.",
            en: "We call the phone number you gave before delivery. Please enter your address and number carefully when ordering.",
            ru: "Перед доставкой мы позвоним по указанному номеру. Пожалуйста, внимательно укажите адрес и телефон при заказе.",
          },
          {
            ka: "ამანათის მიღებისას შეამოწმე შეფუთვა; დაზიანების შემთხვევაში მაშინვე შეგვატყობინე.",
            en: "Check the package when you receive it and tell us straight away if anything is damaged.",
            ru: "Проверьте упаковку при получении и сразу сообщите нам, если что-то повреждено.",
          },
        ],
      },
    ],
  },

  returns: {
    title: { ka: "დაბრუნება და თანხის ანაზღაურება", en: "Returns & refunds", ru: "Возврат и обмен" },
    description: {
      ka: "როგორ დავაბრუნო პროდუქტი და როდის ბრუნდება თანხა.",
      en: "How to return a product and when the money comes back.",
      ru: "Как вернуть товар и когда возвращаются деньги.",
    },
    sections: [
      {
        h: { ka: "მარკეტის პროდუქცია — 14 დღე", en: "Market products — 14 days", ru: "Товары маркета — 14 дней" },
        p: [
          {
            ka: "საქართველოს კანონმდებლობის შესაბამისად, ონლაინ შეძენილ პროდუქტზე შეგიძლია უარი თქვა მიღებიდან 14 კალენდარული დღის განმავლობაში, მიზეზის მითითების გარეშე.",
            en: "Under Georgian law you can withdraw from an online purchase within 14 calendar days of receiving it, without giving a reason.",
            ru: "По законодательству Грузии от товара, купленного онлайн, можно отказаться в течение 14 календарных дней с момента получения без объяснения причин.",
          },
          {
            ka: "შეგვატყობინე Facebook-ზე, Instagram-ზე ან ტელეფონით და დააბრუნე პროდუქტი 7 დღეში — იმავე მდგომარეობაში, როგორშიც მიიღე.",
            en: "Tell us via Facebook, Instagram or phone and send the product back within 7 days, in the condition you received it.",
            ru: "Сообщите нам в Facebook, Instagram или по телефону и верните товар в течение 7 дней в том состоянии, в котором вы его получили.",
          },
          {
            ka: "თანხას, მიწოდების ღირებულების ჩათვლით, დაგიბრუნებთ 14 დღის განმავლობაში — იმავე ბარათზე, რომლითაც გადაიხადე.",
            en: "We refund the amount, including the delivery fee, within 14 days — to the same card you paid with.",
            ru: "Деньги, включая стоимость доставки, вернём в течение 14 дней — на ту же карту, которой вы платили.",
          },
        ],
      },
      {
        h: { ka: "პერსონალური ფიგურა", en: "Personalized figurines", ru: "Персональные фигурки" },
        p: [
          {
            ka: "ფიგურა მზადდება ინდივიდუალურად, შენი ფოტოებისა და სურვილების მიხედვით, ამიტომ კანონმდებლობის შესაბამისად მისი დაბრუნება შეუძლებელია, გარდა წუნის შემთხვევისა.",
            en: "A figurine is made individually from your photos and wishes, so in line with the law it cannot be returned unless it is defective.",
            ru: "Фигурка изготавливается индивидуально по вашим фото и пожеланиям, поэтому в соответствии с законодательством возврату не подлежит, кроме случаев брака.",
          },
          {
            ka: "სანამ დავამზადებთ, დეტალებს ერთად ვათანხმებთ — ასე საბოლოო შედეგი ზუსტად შენს მოლოდინს შეესაბამება.",
            en: "We agree on every detail with you before production, so the result matches what you expect.",
            ru: "Перед изготовлением мы согласуем с вами все детали, чтобы результат совпал с ожиданиями.",
          },
        ],
      },
      {
        h: { ka: "წუნი ან დაზიანება", en: "Defects or damage", ru: "Брак или повреждение" },
        p: [
          {
            ka: "თუ პროდუქტი დაზიანებული ან წუნდებული მოვიდა, მოგვწერე ფოტოთი — შეგიცვლით ან სრულად დაგიბრუნებთ თანხას.",
            en: "If a product arrives damaged or defective, message us with a photo — we will replace it or refund you in full.",
            ru: "Если товар пришёл повреждённым или с браком, напишите нам с фото — заменим его или полностью вернём деньги.",
          },
        ],
      },
    ],
  },

  terms: {
    title: { ka: "წესები და პირობები", en: "Terms & conditions", ru: "Условия использования" },
    description: {
      ka: "PIJILO-ს ვებსაიტით სარგებლობისა და შეძენის პირობები.",
      en: "Terms for using the PIJILO website and buying from it.",
      ru: "Условия пользования сайтом PIJILO и покупок на нём.",
    },
    sections: [
      {
        h: { ka: "ვინ ვართ", en: "Who we are", ru: "Кто мы" },
        p: [
          {
            ka: "PIJILO (პიჭილო) ქმნის პერსონალურ 3D ფიგურებს ფოტოებიდან და ყიდის Vallejo-ს საღებავებსა და ხელსაწყოებს. ჩვენი საქმიანობა საქართველოშია.",
            en: "PIJILO creates personalized 3D figurines from photos and sells Vallejo paints and tools. We operate in Georgia.",
            ru: "PIJILO создаёт персональные 3D-фигурки по фотографиям и продаёт краски и инструменты Vallejo. Мы работаем в Грузии.",
          },
        ],
      },
      {
        h: { ka: "ფასები და გადახდა", en: "Prices & payment", ru: "Цены и оплата" },
        p: [
          {
            ka: "ფასები მითითებულია ლარში (₾). მიწოდების ღირებულება ჩანს შეკვეთის გაფორმებისას და ემატება ცალკე.",
            en: "Prices are in Georgian lari (₾). The delivery fee is shown at checkout and added separately.",
            ru: "Цены указаны в лари (₾). Стоимость доставки видна при оформлении и добавляется отдельно.",
          },
          {
            ka: "მარკეტში გადახდა ხდება ბარათით, Flitt-ის დაცულ გვერდზე. ბარათის მონაცემებს ჩვენ ვერ ვხედავთ და არ ვინახავთ.",
            en: "Market purchases are paid by card on Flitt's secure page. We never see or store your card details.",
            ru: "Покупки в маркете оплачиваются картой на защищённой странице Flitt. Мы не видим и не храним данные карты.",
          },
          {
            ka: "პერსონალური ფიგურის შეკვეთა დასტურდება მას შემდეგ, რაც დეტალებსა და ფასს ერთად შევათანხმებთ.",
            en: "A personalized figurine order is confirmed once we have agreed on the details and the price together.",
            ru: "Заказ персональной фигурки подтверждается после согласования деталей и цены.",
          },
        ],
      },
      {
        h: { ka: "პროდუქტის ინფორმაცია", en: "Product information", ru: "Информация о товарах" },
        p: [
          {
            ka: "ვცდილობთ, ფოტოები და ფერები მაქსიმალურად ზუსტი იყოს, თუმცა ეკრანზე ფერი შეიძლება ოდნავ განსხვავდებოდეს. ზოგიერთი სურათი საილუსტრაციოა და ასეც არის მონიშნული.",
            en: "We aim for accurate photos and colors, but colors can look slightly different on screen. Some images are illustrations and are marked as such.",
            ru: "Мы стараемся, чтобы фото и цвета были максимально точными, но на экране цвет может немного отличаться. Некоторые изображения иллюстративные и отмечены соответственно.",
          },
        ],
      },
      {
        h: { ka: "მიწოდება და დაბრუნება", en: "Delivery & returns", ru: "Доставка и возврат" },
        p: [
          {
            ka: "მიწოდებისა და დაბრუნების პირობები აღწერილია შესაბამის გვერდებზე და წარმოადგენს ამ წესების ნაწილს.",
            en: "Delivery and return terms are described on their own pages and form part of these terms.",
            ru: "Условия доставки и возврата описаны на отдельных страницах и являются частью этих условий.",
          },
        ],
      },
      {
        h: { ka: "კონტაქტი", en: "Contact", ru: "Контакты" },
        p: [
          {
            ka: "კითხვების შემთხვევაში მოგვწერე Facebook-ზე ან Instagram-ზე — სიამოვნებით დაგეხმარებით.",
            en: "If you have any questions, message us on Facebook or Instagram — we are happy to help.",
            ru: "Если остались вопросы, напишите нам в Facebook или Instagram — с удовольствием поможем.",
          },
        ],
      },
    ],
  },

  privacy: {
    title: { ka: "კონფიდენციალურობის პოლიტიკა", en: "Privacy policy", ru: "Политика конфиденциальности" },
    description: {
      ka: "რა მონაცემებს ვაგროვებთ, რისთვის და როგორ ვიცავთ მათ.",
      en: "What data we collect, why, and how we protect it.",
      ru: "Какие данные мы собираем, зачем и как их защищаем.",
    },
    sections: [
      {
        h: { ka: "რას ვაგროვებთ", en: "What we collect", ru: "Что мы собираем" },
        p: [
          {
            ka: "შეკვეთისას: სახელს, ტელეფონს, ელფოსტას (თუ მიუთითებ), მიწოდების მისამართს და შეკვეთის დეტალებს. ფიგურის შეკვეთისას — შენ მიერ გამოგზავნილ ფოტოებს.",
            en: "When you order: your name, phone, email (if given), delivery address and order details. For figurines — the photos you send.",
            ru: "При заказе: имя, телефон, e-mail (если указан), адрес доставки и детали заказа. Для фигурок — присланные вами фото.",
          },
        ],
      },
      {
        h: { ka: "რისთვის ვიყენებთ", en: "How we use it", ru: "Как мы их используем" },
        p: [
          {
            ka: "მხოლოდ შეკვეთის შესასრულებლად, მიწოდებისთვის და შენთან დასაკავშირებლად. ფოტოებს ვიყენებთ მხოლოდ შენი ფიგურის დასამზადებლად — არსად ვაქვეყნებთ შენი თანხმობის გარეშე.",
            en: "Only to fulfil and deliver your order and to contact you. Photos are used only to make your figurine — never published without your consent.",
            ru: "Только для выполнения и доставки заказа и связи с вами. Фото используются только для изготовления вашей фигурки и не публикуются без вашего согласия.",
          },
          {
            ka: "მონაცემებს არ ვყიდით და არ გადავცემთ მესამე პირებს, გარდა შეკვეთისთვის აუცილებელი შემთხვევებისა: ბარათით გადახდას ამუშავებს Flitt, ამანათს — კურიერი.",
            en: "We never sell your data or pass it on, except where an order needs it: card payments are processed by Flitt, parcels by the courier.",
            ru: "Мы не продаём и не передаём данные третьим лицам, кроме случаев, необходимых для заказа: оплату картой обрабатывает Flitt, посылку — курьер.",
          },
        ],
      },
      {
        h: { ka: "PIJILO ფიგურები, Pop და 3D ბიუსტები", en: "PIJILO figurines, Pop and 3D busts", ru: "Фигурки PIJILO, Pop и 3D-бюсты" },
        p: [
          {
            ka: "ლითოფანის ესკიზი შენს ბრაუზერში იქმნება. შეკვეთისას ფოტოს, დამუშავებულ გამოსახულებას და პარამეტრებს ვიღებთ დასაბეჭდად. ფოტო, ესკიზი და შეკვეთის მონაცემები სახელოსნოს Telegram-ითაც ეგზავნება.",
            en: "The lithophane preview is created in your browser. When you order, we receive the photo, processed image and settings for production. The studio also receives the photo, preview and order details via Telegram.",
            ru: "Эскиз литофании создаётся в вашем браузере. При заказе мы получаем фото, обработанное изображение и настройки для печати. Мастерская также получает фото, эскиз и данные заказа через Telegram.",
          },
          {
            ka: "ატვირთე ფოტოები მხოლოდ გამოსახული ადამიანების ნებართვით. ავტომატური გენერაციის არჩევისას ფოტოებს და დიზაინის მითითებებს ვუგზავნით OpenAI-ს. თუ პიჭილოს სხვა ზომის ესკიზსაც მოითხოვ, OpenAI-ს პირველ მზა ესკიზსაც ვუგზავნით. მხოლოდ ბიუსტის ხედების დამტკიცების შემდეგ Tripo-ს ვუგზავნით გენერირებულ სურათებს. ხელით დამუშავების არჩევისას ამ სერვისებს მონაცემებს არ ვუგზავნით.",
            en: "Upload photos with permission from everyone shown. For automatic generation we send your photos and design instructions to OpenAI. If you request another figurine size, we also send the first available preview to OpenAI. For busts only, we send generated images to Tripo after you approve the views. Manual requests skip both services.",
            ru: "Загружайте фото с разрешения всех изображённых людей. При автоматической генерации мы передаём фото и пожелания по дизайну в OpenAI. Если вы запросите другой размер фигурки, мы также передадим в OpenAI первый готовый эскиз. Только для бюстов после вашего одобрения ракурсов мы отправляем полученные изображения в Tripo. При ручной обработке данные этим сервисам не передаются.",
          },
          {
            ka: "შეკვეთის დადასტურების შემდეგ საკონტაქტო მონაცემები, ფოტოები და ესკიზი შეიძლება გაიგზავნოს სახელოსნოს დახურულ Telegram ჩატში.",
            en: "After you submit an order, your contact information, photos and preview may be sent to the studio’s private Telegram chat.",
            ru: "После оформления заказа контактные данные, фото и эскиз могут быть переданы в закрытый Telegram-чат мастерской.",
          },
          {
            ka: "აუცილებელი ქუქი-ფაილი 24 საათით გაძლევს წვდომას შენს პროექტზე. 24 საათზე ძველ შეუკვეთავ მონახაზებს სერვერი პერიოდულად შლის. შეკვეთის ფაილებს სახელოსნო ინახავს დახურულად.",
            en: "An essential cookie gives you access to your project for 24 hours. Our server periodically clears unsubmitted drafts older than 24 hours. The studio stores order files privately.",
            ru: "Необходимый cookie даёт доступ к проекту на 24 часа. Сервер периодически удаляет неоформленные черновики старше 24 часов. Файлы заказов хранятся в закрытом доступе.",
          },
        ],
      },
      {
        h: { ka: "ქუქი-ფაილები", en: "Cookies", ru: "Cookies" },
        p: [
          {
            ka: "ვიყენებთ მხოლოდ აუცილებელ მონაცემებს შენს ბრაუზერში — კალათის, პროექტისა და არჩეული ენის შესანახად. სარეკლამო თვალთვალს არ ვიყენებთ.",
            en: "We only store what the site needs in your browser — your cart, project and chosen language. We do not use advertising trackers.",
            ru: "Мы храним в браузере только необходимое — корзину, проект и выбранный язык. Рекламные трекеры не используются.",
          },
          {
            ka: "მარკეტის ასორტიმენტის გასაუმჯობესებლად ანონიმურად ვითვლით, რომელ პროდუქტს ათვალიერებენ, რას ამატებენ კალათაში და რას ეძებენ — მხოლოდ ჯამურ რიცხვებს, ქუქი-ფაილების, IP მისამართისა და პირადი მონაცემების გარეშე. ბრაუზერში „Do Not Track“ ჩართვის შემთხვევაში არაფერი ითვლება.",
            en: "To improve the market's range we anonymously count which products are viewed, added to the cart and searched for — totals only, without cookies, IP addresses or personal data. Nothing is counted if your browser sends “Do Not Track”.",
            ru: "Чтобы улучшать ассортимент маркета, мы анонимно считаем, какие товары просматривают, добавляют в корзину и ищут, — только общие числа, без cookies, IP-адресов и личных данных. Если браузер передаёт «Do Not Track», ничего не учитывается.",
          },
        ],
      },
      {
        h: { ka: "შენი უფლებები", en: "Your rights", ru: "Ваши права" },
        p: [
          {
            ka: "ნებისმიერ დროს შეგიძლია მოითხოვო შენი მონაცემების ნახვა, შესწორება ან წაშლა — მოგვწერე და დაგეხმარებით.",
            en: "You can ask to see, correct or delete your data at any time — just message us.",
            ru: "Вы в любой момент можете запросить просмотр, исправление или удаление своих данных — просто напишите нам.",
          },
        ],
      },
    ],
  },
};
