import { z } from 'zod';

/**
 * Общая схема ответа /health. Заглушка Этапа 0 — показывает, что одна и та же
 * Zod-схема доступна и на бэке (валидирует ответ), и на фронте (типизирует данные).
 * На Этапе 1 сюда придут схемы логина/регистрации.
 */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/**
 * Схемы Этапа 1 «Авторизация». Общие для RHF-формы логина на фронте (валидация
 * под полем) и для Express-роута на бэке (одна и та же проверка в двух местах).
 */
export const PASSWORD_MIN_LENGTH = 8;
// bcrypt учитывает только первые 72 байта пароля — всё, что длиннее, молча
// обрезается при хэшировании, поэтому ограничиваем ввод этим же пределом.
export const PASSWORD_MAX_LENGTH = 72;

// Только латиница, цифры и стандартные для email-адреса символы — без кириллицы
// и прочих алфавитов, чтобы не плодить визуально похожие (омоглиф) адреса.
const EMAIL_LATIN_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

// Единственный логин без email — учётка супер-админа, создаётся отдельным
// сид-скриптом (см. apps/api/scripts/seed-admin.ts), в публичную регистрацию
// не попадает и обычным правилам email-валидации не подчиняется.
export const ADMIN_LOGIN = 'admin';

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'Введите email')
    .refine((value) => value === ADMIN_LOGIN || EMAIL_LATIN_REGEX.test(value), 'Некорректный email'),
  password: z.string().min(1, 'Введите пароль').max(PASSWORD_MAX_LENGTH, `Максимум ${PASSWORD_MAX_LENGTH} символов`),
});

export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Роли Этапа 11. Иерархия CLIENT < INSTALLER < MANAGER < ADMIN < SUPER_ADMIN
 * (см. PLAN.md, «Этап 11»; INSTALLER добавлена для apps/installer, см.
 * ARCHITECTURE.md — «Модель Job»). CLIENT здесь — внутренний рядовой
 * сотрудник заведения, не путать с моделью Customer (заказчик, которому
 * выдаётся КП).
 */
export const roleSchema = z.enum(['CLIENT', 'INSTALLER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN']);

export type Role = z.infer<typeof roleSchema>;

// Единый источник правды для иерархии ролей — используется и бэком
// (auth/middleware.ts, requireRole), и фронтом (RequireRole route guard),
// чтобы не дублировать ранжирование в двух местах.
export const ROLE_RANK: Record<Role, number> = { CLIENT: 0, INSTALLER: 1, MANAGER: 2, ADMIN: 3, SUPER_ADMIN: 4 };

// Определена здесь (а не рядом с остальными схемами Этапа 11.3 ниже), потому
// что managerSchema уже на неё ссылается (Manager.venue) — единственный
// источник правды для заведения нужен до, а не после первого использования.
export const venueSchema = z.object({
  id: z.number(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  // Баннер заведения для КП — необязательный, один на заведение (как
  // logoUrl), см. apps/web/src/lib/banners.ts: рядом с тремя готовыми
  // пресетами (цветной фон + текст) добавляется как ещё один вариант
  // выбора «Свой баннер заведения» (картинка), не заменяет их.
  bannerUrl: z.string().nullable(),
  phone: z.string(),
  address: z.string().nullable(),
});

export type Venue = z.infer<typeof venueSchema>;

// Данные ZenAir как компании — используются и на фронте (шапка/футер
// печатного КП, см. apps/web/src/lib/companyInfo.ts), и на бэке (снепшот
// venueName/venuePhone в Quote, см. apps/api/src/quotes/router.ts) как
// фоллбэк для ADMIN/SUPER_ADMIN — у них нет своего Venue (см. ARCHITECTURE.md,
// видят всё через служебную часть), но печатать/сохранять КП им иногда всё
// же нужно (например, для проверки). Один источник правды, чтобы название/
// телефон не разъехались между фронтом и бэком.
export const DEFAULT_COMPANY = {
  name: 'ZenAir',
  phone: '+375 (29) 855-55-96',
};

export const managerSchema = z.object({
  id: z.number(),
  email: z.string(),
  name: z.string().nullable(),
  role: roleSchema,
  venue: venueSchema.nullable(),
});

export type Manager = z.infer<typeof managerSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  manager: managerSchema,
});

export type AuthResponse = z.infer<typeof authResponseSchema>;

/**
 * Схемы apps/terminal «Терминал» (см. ARCHITECTURE.md). Привязка устройства
 * к заведению — однократный обычный логин MANAGER (terminal-bind), дальше
 * сотрудники входят по PIN, выбрав себя из списка (pin-candidates), а не
 * набрав код "вслепую" — PIN не обязан быть уникальным даже в рамках
 * заведения, проверяется только против хеша конкретно выбранного человека.
 */
export const PIN_LENGTH = 4;
const PIN_REGEX = new RegExp(`^\\d{${PIN_LENGTH}}$`);

export const pinSetSchema = z.object({
  pin: z.string().regex(PIN_REGEX, `PIN — ${PIN_LENGTH} цифры`),
});

export type PinSetInput = z.infer<typeof pinSetSchema>;

export const pinLoginSchema = z.object({
  managerId: z.number(),
  pin: z.string().regex(PIN_REGEX, `PIN — ${PIN_LENGTH} цифры`),
});

export type PinLoginInput = z.infer<typeof pinLoginSchema>;

// Список для экрана выбора «кто вы» на терминале — только те, у кого PIN
// вообще задан (самообслуживание, см. PATCH /api/auth/pin), остальные в
// списке не показываются, им нечем войти по PIN.
export const pinCandidateSchema = z.object({
  id: z.number(),
  name: z.string().nullable(),
  email: z.string(),
});

export type PinCandidate = z.infer<typeof pinCandidateSchema>;

export const pinCandidateListResponseSchema = z.array(pinCandidateSchema);

// terminal-bind принимает email/пароль — та же форма, что loginSchema,
// отдельной схемы под запрос не заводим.
export const terminalBindResponseSchema = z.object({
  venueId: z.number(),
  venueName: z.string(),
});

export type TerminalBindResponse = z.infer<typeof terminalBindResponseSchema>;

/**
 * Схемы Этапа 3 «Выбор кондиционера». attributes — то, что видно в карточке/КП
 * (см. таблицу атрибутов WooCommerce в PLAN.md), в фильтрах на бэке не участвует.
 */
export const productAttributesSchema = z.object({
  area: z.string().optional(),
  noiseInner: z.string().optional(),
  inverter: z.boolean().optional(),
  minTemp: z.string().optional(),
  wifi: z.boolean().optional(),
  classEnergy: z.string().optional(),
  typeSystem: z.string().optional(),
  // Категории WooCommerce помогают отличать тепловые насосы от обычных сплит-систем.
  categories: z.array(z.string()).optional(),
  powerKw: z.string().optional(),
  powerKwHeat: z.string().optional(),
  consumptionCoolKw: z.string().optional(),
  consumptionHeatKw: z.string().optional(),
  productUrl: z.string().url().optional(),
  // Модель «под заказ»: в WooCommerce нет цены и/или стоит тег «Предзаказ».
  // Лежит тут, а не отдельной колонкой Product, — attributes уже Json, так
  // флаг не требует миграции БД (а на проде миграции проходят тяжело).
  preorder: z.boolean().optional(),
  // Ключи плиток «Конструктора» (ion, selfclean, uv…), чьи функции есть у
  // модели; Wi-Fi/инвертор сюда не входят — их дают флаги wifi/inverter выше.
  // Проставляет синк (products/sync.ts, карта — featureFamilies.json).
  features: z.array(z.string()).optional(),
  // Логотип бренда (термин верхнего уровня product_brand в WooCommerce, поле
  // image) — как на сайте показывается вместо серии над названием модели в
  // «Конструкторе». Лежит тут же, а не отдельной таблицей Brand, по той же
  // причине, что и preorder — без миграции. Нет логотипа у бренда: ключа нет.
  brandLogoUrl: z.string().optional(),
});

export type ProductAttributes = z.infer<typeof productAttributesSchema>;

export const productSchema = z.object({
  id: z.number(),
  wcId: z.number().nullable(),
  sku: z.string().nullable(),
  name: z.string(),
  brand: z.string(),
  series: z.string().nullable(),
  price: z.number(),
  imageUrl: z.string().nullable(),
  attributes: productAttributesSchema,
  active: z.boolean(),
});

export type Product = z.infer<typeof productSchema>;

export const productListResponseSchema = z.array(productSchema);

// Правка цены кондиционера из окна в КП (ADMIN/SUPER_ADMIN) — меняется только
// цена конкретной строки Product (то есть меню одного заведения).
export const productPriceUpdateSchema = z.object({
  // zod v4: invalid_type_error упразднён, единый параметр error (строка или функция).
  price: z.number({ error: 'Введите цену' }).min(0, 'Цена не может быть отрицательной'),
});

export type ProductPriceUpdateInput = z.infer<typeof productPriceUpdateSchema>;

/**
 * Схемы Этапа 4 «Стоимость и монтаж». Справочник работ синкается не из
 * WooCommerce, а заводится сид-скриптом (см. PLAN.md — "Дефолты монтажных
 * работ"). isBase — строка "Монтаж оборудования", её количество на фронте
 * не редактируется вручную, а равно сумме количеств добавленных кондиционеров.
 */
export const installationWorkSchema = z.object({
  id: z.number(),
  code: z.string(),
  title: z.string(),
  defaultPrice: z.number(),
  isBase: z.boolean(),
  sortOrder: z.number(),
});

export type InstallationWork = z.infer<typeof installationWorkSchema>;

export const installationWorkListResponseSchema = z.array(installationWorkSchema);

// Редактирование справочника из ПУ (Этап 11.6, служебная часть, см.
// ARCHITECTURE.md) — code задаётся один раз при создании и дальше не
// меняется (внутренний идентификатор, фронт на него не смотрит —
// см. quoteWorks.ts, там ключ isBase). isBase через ПУ не выставляется:
// новые работы всегда isBase: false, единственная базовая строка заведена
// сидом и не редактируется/не удаляется через этот CRUD.
export const installationWorkCreateSchema = z.object({
  code: z.string().min(1, 'Введите код'),
  title: z.string().min(1, 'Введите название'),
  defaultPrice: z.number().min(0, 'Цена не может быть отрицательной'),
  sortOrder: z.number().int('Порядок — целое число'),
});

export type InstallationWorkCreateInput = z.infer<typeof installationWorkCreateSchema>;

export type InstallationWorkCreateFormValues = z.input<typeof installationWorkCreateSchema>;

export const installationWorkUpdateSchema = z.object({
  title: z.string().min(1, 'Введите название').optional(),
  defaultPrice: z.number().min(0, 'Цена не может быть отрицательной').optional(),
  sortOrder: z.number().int('Порядок — целое число').optional(),
});

export type InstallationWorkUpdateInput = z.infer<typeof installationWorkUpdateSchema>;

export type InstallationWorkUpdateFormValues = z.input<typeof installationWorkUpdateSchema>;

/**
 * Схемы Этапа 6 «Данные клиента». clientInputSchema — общая для формы в
 * ClientPanel (проверка перед печатью) и для тела POST /quotes на бэке.
 * items/works в quoteCreateSchema — снепшот (см. комментарий у модели Quote
 * в schema.prisma), а не id товаров/работ.
 */
export const clientInputSchema = z.object({
  name: z.string().min(1, 'Введите имя заказчика').max(200),
  phone: z.string().min(5, 'Введите телефон').max(30),
  address: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  // Внутренняя заметка сотрудника — не печатается в самом КП (см. Customer
  // в schema.prisma), видна только в apps/web.
  notes: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
});

export type ClientInput = z.infer<typeof clientInputSchema>;

// imageUrl/attributes — опциональны по двум причинам: старые КП (созданные
// до Этапа 11.10) их не присылали, и без них снепшот всё равно валиден,
// просто история для них отрендерится без фото/характеристик (см.
// QuoteDetailPage.tsx). Для новых КП HomePage.tsx передаёт оба поля — иначе
// повторное скачивание из истории теряло бы фото и бейджи характеристик,
// которые раньше на печати брались из живого Product, а не из снепшота.
export const quoteItemSchema = z.object({
  productId: z.number(),
  name: z.string(),
  price: z.number(),
  qty: z.number(),
  imageUrl: z.string().nullable().optional(),
  attributes: productAttributesSchema.optional(),
});

// isBase опционален по той же причине (старые КП его не присылали — до
// Этапа 11.10 quoteWorkSchema не объявлял это поле вовсе, и Zod молча
// вырезал isBase из тела запроса при parse, см. PROGRESS.md). Без него в
// истории пропадает только подпись "Монтаж за единицу x{qty}" — на суммы
// не влияет, qty в снепшоте уже посчитан правильно.
export const quoteWorkSchema = z.object({
  code: z.string(),
  title: z.string(),
  price: z.number(),
  qty: z.number(),
  isBase: z.boolean().optional(),
});

export const quoteCreateSchema = z.object({
  client: clientInputSchema,
  items: z.array(quoteItemSchema).min(1, 'Добавьте хотя бы один кондиционер'),
  works: z.array(quoteWorkSchema),
  discount: z.number().min(0).max(100),
  prepayment: z.number().min(0).max(100),
  guarantee: z.number().int().min(0),
  delivery: z.number().int().min(0),
  dayWorks: z.number().int().min(0),
  total: z.number(),
});

export type QuoteCreateInput = z.infer<typeof quoteCreateSchema>;

/**
 * Судьба выданного КП (см. QuoteStatus в schema.prisma): SENT — ссылку ещё
 * не открывали, VIEWED ставит сама публичная страница, ACCEPTED — клиент
 * нажал «Принимаю» или менеджер отметил за него, DECLINED отмечает только
 * менеджер и всегда с причиной.
 */
/**
 * Ключ склейки клиентов: только цифры, последние 9 — «+375 (29) 123-45-67»,
 * «80291234567» и «291234567» дают один и тот же ключ, то есть одного
 * человека. Коротким номерам (меньше 9 цифр) остаётся то, что есть.
 */
export function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.slice(-9);
}

export const quoteStatusSchema = z.enum(['SENT', 'VIEWED', 'ACCEPTED', 'DECLINED']);

export type QuoteStatus = z.infer<typeof quoteStatusSchema>;

// Отметка решения менеджером: отказ обязан нести причину — без неё воронка
// показывает «отвалилось N КП» и ничего не объясняет.
export const quoteDecisionSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ACCEPTED') }),
  z.object({
    status: z.literal('DECLINED'),
    declineReason: z.string().trim().min(1, 'Укажите причину отказа').max(190, 'Максимум 190 символов'),
  }),
]);

export type QuoteDecisionInput = z.infer<typeof quoteDecisionSchema>;

export const quoteSchema = z.object({
  id: z.number(),
  clientId: z.number(),
  total: z.number(),
  createdAt: z.string(),
  // Токен публичной ссылки — возвращается сразу при создании, чтобы менеджер
  // мог поделиться ссылкой, не заходя в историю (см. Quote в schema.prisma).
  publicToken: z.string().nullable(),
});

export type Quote = z.infer<typeof quoteSchema>;

// История КП (Этап 11.9) — документы заведения, видит любой авторизованный
// сотрудник заведения (см. ARCHITECTURE.md), не только тот, кто создавал.
// Quote не хранит venueId напрямую (только снепшот названия на момент
// печати) — скоуп на бэке через текущий venueId автора (см. quotes/router.ts).
// clientName/clientPhone/managerName/managerEmail — присоединяются из
// Customer/Manager, отдельно от снепшота venueName/... в самой модели Quote.
export const quoteHistoryItemSchema = z.object({
  id: z.number(),
  clientName: z.string(),
  clientPhone: z.string(),
  total: z.number(),
  createdAt: z.string(),
  managerName: z.string().nullable(),
  managerEmail: z.string(),
  status: quoteStatusSchema,
});

export type QuoteHistoryItem = z.infer<typeof quoteHistoryItemSchema>;

export const quoteHistoryListResponseSchema = z.array(quoteHistoryItemSchema);

// Полный снепшот одного КП (Этап 11.10) — для просмотра/повторного скачивания
// из истории. items/works переиспользуют quoteItemSchema/quoteWorkSchema
// (то же, чем валидируется тело POST /quotes) — читаем то же, что писали.
export const quoteDetailSchema = z.object({
  id: z.number(),
  createdAt: z.string(),
  client: z.object({ name: z.string(), phone: z.string(), address: z.string().nullable(), notes: z.string().nullable() }),
  items: z.array(quoteItemSchema),
  works: z.array(quoteWorkSchema),
  discount: z.number(),
  prepayment: z.number(),
  guarantee: z.number(),
  delivery: z.number(),
  dayWorks: z.number(),
  total: z.number(),
  venueName: z.string(),
  venueLogoUrl: z.string().nullable(),
  venuePhone: z.string(),
  venueAddress: z.string().nullable(),
  managerName: z.string().nullable(),
  managerEmail: z.string(),
  // Токен публичной ссылки — чтобы из истории можно было скопировать
  // ссылку на КП для заказчика (см. Quote.publicToken).
  publicToken: z.string().nullable(),
  // Ссылка на карточку клиента: у него могут быть и другие обращения.
  clientId: z.number(),
  status: quoteStatusSchema,
  viewedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  declineReason: z.string().nullable(),
});

export type QuoteDetail = z.infer<typeof quoteDetailSchema>;

/**
 * Карточка клиента: человек и все его КП в этом заведении. Клиенты
 * склеиваются по нормализованному телефону (см. normalizePhoneKey), поэтому
 * повторные обращения собираются в одну историю.
 */
export const customerQuoteSchema = z.object({
  id: z.number(),
  total: z.number(),
  createdAt: z.string(),
  status: quoteStatusSchema,
  managerName: z.string().nullable(),
});

export const customerCardSchema = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  address: z.string().nullable(),
  notes: z.string().nullable(),
  quotes: z.array(customerQuoteSchema),
});

export type CustomerCard = z.infer<typeof customerCardSchema>;

/**
 * То же КП, но для публичной страницы `/q/:token` — её открывает заказчик,
 * без авторизации. Сознательно уже, чем quoteDetailSchema: внутренняя
 * заметка о клиенте (`client.notes`) и email менеджера наружу не уходят.
 */
export const publicQuoteSchema = z.object({
  id: z.number(),
  createdAt: z.string(),
  client: z.object({ name: z.string(), phone: z.string(), address: z.string().nullable() }),
  items: z.array(quoteItemSchema),
  works: z.array(quoteWorkSchema),
  discount: z.number(),
  prepayment: z.number(),
  guarantee: z.number(),
  delivery: z.number(),
  dayWorks: z.number(),
  total: z.number(),
  venueName: z.string(),
  venueLogoUrl: z.string().nullable(),
  venuePhone: z.string(),
  venueAddress: z.string().nullable(),
  managerName: z.string().nullable(),
  // Чтобы страница знала, показывать ли кнопку «Принимаю» или уже
  // подтверждение (повторное согласие ничего не меняет).
  status: quoteStatusSchema,
});

export type PublicQuote = z.infer<typeof publicQuoteSchema>;

/**
 * Схемы apps/installer «Модель Job» (см. ARCHITECTURE.md). Job создаётся
 * менеджером на уже напечатанном КП с сразу выбранным монтажником — нет
 * отдельного статуса "неназначено". Данные по клиенту/технике не дублируются,
 * читаются через Quote (см. jobDetailSchema).
 */
export const jobStatusSchema = z.enum(['ASSIGNED', 'EN_ROUTE', 'ON_SITE', 'DONE', 'CANCELLED']);

export type JobStatus = z.infer<typeof jobStatusSchema>;

// Разрешённые переходы конечного автомата — единый источник правды для
// бэка (jobs/router.ts, валидирует PATCH .../status) и фронта (apps/installer,
// какие кнопки показывать при текущем статусе). CANCELLED достижим из любого
// не финального статуса (менеджер может отменить в любой момент до DONE);
// из DONE/CANCELLED переходов нет — это финальные статусы.
export const JOB_STATUS_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  ASSIGNED: ['EN_ROUTE', 'CANCELLED'],
  EN_ROUTE: ['ON_SITE', 'CANCELLED'],
  ON_SITE: ['DONE', 'CANCELLED'],
  DONE: [],
  CANCELLED: [],
};

// Создание — менеджер уже на напечатанном КП выбирает монтажника. quoteId
// приходит из уже сохранённого Quote (не создаём Quote и Job одним запросом).
export const jobCreateSchema = z.object({
  quoteId: z.number(),
  installerId: z.number(),
  scheduledAt: z.string().optional(),
  notes: optionalTrimmed(),
});

export type JobCreateInput = z.infer<typeof jobCreateSchema>;

// photoUrl — необязательное фото подтверждения монтажа, естественно идёт
// вместе со сменой статуса на DONE (та же кнопка «Завершить»), но не
// обязателен и не привязан жёстко к конкретному статусу — не блокируем
// монтажника, если фото сделать не вышло/не нужно.
export const jobStatusUpdateSchema = z.object({
  status: jobStatusSchema,
  photoUrl: z.string().optional(),
});

export type JobStatusUpdateInput = z.infer<typeof jobStatusUpdateSchema>;

// Правка заметки/запланированного времени — форма во всплывающем окне
// (apps/terminal, MANAGER+) всегда шлёт оба поля целиком, поэтому пустая
// строка тут — явная очистка (null), а не «оставить как есть» (undefined,
// как в optionalTrimmed): нет отдельного шага «удалить заметку», просто
// стереть текст и сохранить.
export const jobUpdateSchema = z.object({
  notes: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : null)),
  scheduledAt: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : null)),
});

export type JobUpdateInput = z.infer<typeof jobUpdateSchema>;

// Список для «Создать заявку на монтаж» на КП (apps/web) — монтажники
// текущего заведения менеджера, кого можно назначить.
export const installerOptionSchema = z.object({
  id: z.number(),
  name: z.string().nullable(),
  email: z.string(),
});

export type InstallerOption = z.infer<typeof installerOptionSchema>;

export const installerOptionListResponseSchema = z.array(installerOptionSchema);

// Список Job — для apps/installer (только свои) и диспетчерской доски
// apps/terminal (все Job заведения, см. jobs/router.ts, GET /api/jobs
// ветвится по роли). installerName/installerEmail нужны только доске —
// installer видит там всегда себя, но поле не убираем ради одной схемы
// на оба потребителя вместо двух почти одинаковых.
export const jobListItemSchema = z.object({
  id: z.number(),
  status: jobStatusSchema,
  scheduledAt: z.string().nullable(),
  createdAt: z.string(),
  clientName: z.string(),
  clientPhone: z.string(),
  clientAddress: z.string().nullable(),
  installerName: z.string().nullable(),
  installerEmail: z.string(),
});

export type JobListItem = z.infer<typeof jobListItemSchema>;

export const jobListResponseSchema = z.array(jobListItemSchema);

// Список с бэка отдаётся по createdAt desc (см. jobs/router.ts) — удобно
// для «что появилось только что», но не для «куда ехать дальше». Сортируем
// на клиенте (apps/installer и apps/terminal, тот же приём, что подсветка
// просроченных) по срочности: незавершённые с ближайшим scheduledAt —
// наверх, без даты — после них, завершённые/отменённые — в самый низ.
// Array.prototype.sort стабилен в современных движках — порядок внутри
// каждой группы, где сравнение ничего не решает (сами завершённые между
// собой), не трогается.
function jobUrgencyGroup(job: JobListItem): 0 | 1 {
  return job.status === 'DONE' || job.status === 'CANCELLED' ? 1 : 0;
}

export function sortJobsByUrgency(jobs: JobListItem[]): JobListItem[] {
  return [...jobs].sort((a, b) => {
    const groupDiff = jobUrgencyGroup(a) - jobUrgencyGroup(b);
    if (groupDiff !== 0) return groupDiff;
    if (jobUrgencyGroup(a) === 1) return 0;
    const aTime = a.scheduledAt ? new Date(a.scheduledAt).getTime() : Infinity;
    const bTime = b.scheduledAt ? new Date(b.scheduledAt).getTime() : Infinity;
    return aTime - bTime;
  });
}

// Полный снепшот одной Job — для всплывающего окна с деталями (apps/terminal
// и apps/installer, клик по карточке). items/works/total читаются через Quote
// (см. заготовку выше "читаются через Quote", GET /api/jobs/:id), не
// дублируются в Job — тот же приём, что и quoteDetailSchema для истории КП.
// notes/scheduledAt/updatedAt тут впервые доходят до фронта — раньше
// jobListItemSchema их не отдавал, хотя в базе (Job.notes/scheduledAt) они
// уже были.
export const jobDetailSchema = z.object({
  id: z.number(),
  status: jobStatusSchema,
  scheduledAt: z.string().nullable(),
  notes: z.string().nullable(),
  photoUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  client: z.object({ name: z.string(), phone: z.string(), address: z.string().nullable() }),
  installer: z.object({ name: z.string().nullable(), email: z.string() }),
  items: z.array(quoteItemSchema),
  works: z.array(quoteWorkSchema),
  total: z.number(),
});

export type JobDetail = z.infer<typeof jobDetailSchema>;

/**
 * Аналитика (apps/pu, «Аналитика» — общая для ADMIN+ и своя для MANAGER,
 * см. GET /api/analytics). Одна схема на оба потребителя — бэк уже решает,
 * что считать (все заведения или один venueId), фронту не нужно две формы
 * ответа (тот же приём, что у jobListItemSchema).
 */
export const analyticsTopEntrySchema = z.object({
  label: z.string(),
  count: z.number(),
  total: z.number().optional(),
});

export type AnalyticsTopEntry = z.infer<typeof analyticsTopEntrySchema>;

export const analyticsDailyPointSchema = z.object({
  date: z.string(),
  quoteCount: z.number(),
  quoteTotal: z.number(),
});

export type AnalyticsDailyPoint = z.infer<typeof analyticsDailyPointSchema>;

export const analyticsJobStatusCountsSchema = z.object({
  ASSIGNED: z.number(),
  EN_ROUTE: z.number(),
  ON_SITE: z.number(),
  DONE: z.number(),
  CANCELLED: z.number(),
});

// topVenues — пусто в venue-scoped ответе (MANAGER, ADMIN с конкретным
// ?venueId=): сравнивать заведение само с собой бессмысленно, заполняется
// только в общем виде (ADMIN+ без venueId в запросе).
export const analyticsResponseSchema = z.object({
  periodDays: z.number(),
  quotes: z.object({
    count: z.number(),
    total: z.number(),
    averageCheck: z.number(),
    daily: z.array(analyticsDailyPointSchema),
  }),
  jobs: z.object({
    byStatus: analyticsJobStatusCountsSchema,
    overdueCount: z.number(),
    cancelledRate: z.number(),
  }),
  conversion: z.object({
    quoteCount: z.number(),
    jobCount: z.number(),
    rate: z.number(),
  }),
  topManagers: z.array(analyticsTopEntrySchema),
  topInstallers: z.array(analyticsTopEntrySchema),
  topProducts: z.array(analyticsTopEntrySchema),
  topVenues: z.array(analyticsTopEntrySchema),
});

export type AnalyticsResponse = z.infer<typeof analyticsResponseSchema>;

/**
 * Схемы Этапа 11.3 «ПУ» — заведения (Venue) и пользователи (Manager) в
 * административной панели. Регистрации нет (см. Этап 11.1) — пароль новому
 * пользователю придумывает и вводит ADMIN/SUPER_ADMIN при создании и
 * сообщает человеку напрямую (в мессенджере/голосом), в приложении нет
 * отправки email/SMS.
 */
export const venueListResponseSchema = z.array(venueSchema);

// Пустая строка из незаполненного поля формы значит «не указано», а не ошибку
// валидации (тот же приём, что clientInputSchema.address).
function optionalTrimmed() {
  return z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined));
}

export const venueCreateSchema = z.object({
  name: z.string().min(1, 'Введите название'),
  phone: z.string().min(1, 'Введите телефон'),
  address: optionalTrimmed(),
  logoUrl: optionalTrimmed(),
  bannerUrl: optionalTrimmed(),
  // Если задан — новый каталог копируется из этого заведения (bulk-copy
  // Product с новым venueId, см. PLAN.md); иначе заведение стартует с
  // пустым меню.
  templateVenueId: z.number().optional(),
});

export type VenueCreateInput = z.infer<typeof venueCreateSchema>;

// zod v4: у схем с optional-полями разошлись input и output типы. Формам RHF
// нужна input-сторона (useForm<TFieldValues>), результат handleSubmit после
// валидации — output-сторона (см. useForm<..., ..., ...> на страницах форм).
export type VenueCreateFormValues = z.input<typeof venueCreateSchema>;

export const venueUpdateSchema = z.object({
  name: z.string().min(1, 'Введите название').optional(),
  phone: z.string().min(1, 'Введите телефон').optional(),
  address: optionalTrimmed(),
  logoUrl: optionalTrimmed(),
  bannerUrl: optionalTrimmed(),
});

export type VenueUpdateInput = z.infer<typeof venueUpdateSchema>;

export type VenueUpdateFormValues = z.input<typeof venueUpdateSchema>;

// Ответ POST /api/images/upload (см. apps/api/src/images/router.ts) — просто
// url загруженного файла, дальше он идёт как обычная строка в logoUrl через
// venueUpdateSchema/venueCreateSchema, отдельного поля-файла в этих схемах нет.
export const imageUploadResponseSchema = z.object({
  url: z.string(),
});

export type ImageUploadResponse = z.infer<typeof imageUploadResponseSchema>;

// Три статуса пользователя в ПУ (см. apps/pu/UsersPage.tsx) — вычисляется
// бэком из active/deletedAt (см. Manager в schema.prisma), сам по себе
// deletedAt по сети наружу не отдаётся.
export const userStatusSchema = z.enum(['ACTIVE', 'DISABLED', 'DELETED']);

export type UserStatus = z.infer<typeof userStatusSchema>;

export const adminUserSchema = z.object({
  id: z.number(),
  email: z.string(),
  name: z.string().nullable(),
  role: roleSchema,
  venueId: z.number().nullable(),
  active: z.boolean(),
  status: userStatusSchema,
});

export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserListResponseSchema = z.array(adminUserSchema);

export const adminUserCreateSchema = z
  .object({
    email: z
      .string()
      .min(1, 'Введите email')
      .email('Некорректный email')
      .regex(EMAIL_LATIN_REGEX, 'Email должен содержать @ и только латинские буквы'),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Минимум ${PASSWORD_MIN_LENGTH} символов`)
      .max(PASSWORD_MAX_LENGTH, `Максимум ${PASSWORD_MAX_LENGTH} символов`),
    name: optionalTrimmed(),
    role: roleSchema,
    venueId: z.number().optional(),
  })
  .refine((data) => data.role === 'ADMIN' || data.role === 'SUPER_ADMIN' || data.venueId !== undefined, {
    message: 'Выберите заведение',
    path: ['venueId'],
  });

export type AdminUserCreateInput = z.infer<typeof adminUserCreateSchema>;

export type AdminUserCreateFormValues = z.input<typeof adminUserCreateSchema>;

// Самообслуживание сотрудников заведения (Этап 11.5, см. ARCHITECTURE.md —
// Часть с управлением заведением) — в отличие от adminUserCreateSchema нет
// полей role/venueId: роль всегда CLIENT, заведение всегда своё, бэк берёт
// их сам из req.manager, а не из тела запроса.
export const venueUserCreateSchema = z.object({
  email: z
    .string()
    .min(1, 'Введите email')
    .email('Некорректный email')
    .regex(EMAIL_LATIN_REGEX, 'Email должен содержать @ и только латинские буквы'),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Минимум ${PASSWORD_MIN_LENGTH} символов`)
    .max(PASSWORD_MAX_LENGTH, `Максимум ${PASSWORD_MAX_LENGTH} символов`),
  name: optionalTrimmed(),
});

export type VenueUserCreateInput = z.infer<typeof venueUserCreateSchema>;

export type VenueUserCreateFormValues = z.input<typeof venueUserCreateSchema>;

export const roleUpdateSchema = z.object({
  role: roleSchema,
});

export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;

export const activeUpdateSchema = z.object({
  active: z.boolean(),
});

export type ActiveUpdateInput = z.infer<typeof activeUpdateSchema>;

export const statusUpdateSchema = z.object({
  status: userStatusSchema,
});

export type StatusUpdateInput = z.infer<typeof statusUpdateSchema>;

/**
 * Web Push (см. ARCHITECTURE.md — «Push-уведомления»): apps/installer
 * (новая назначенная Job) и apps/terminal (новая Job в заведении, для
 * диспетчера). endpoint/keys — ровно то, что отдаёт браузерный
 * PushManager.subscribe() (PushSubscriptionJSON), пересылаем как есть.
 */
export const vapidPublicKeyResponseSchema = z.object({
  publicKey: z.string(),
});

export type VapidPublicKeyResponse = z.infer<typeof vapidPublicKeyResponseSchema>;

export const pushSubscribeSchema = z.object({
  endpoint: z.string(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

export type PushSubscribeInput = z.infer<typeof pushSubscribeSchema>;

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string(),
});

/**
 * Аудит-лог чувствительных изменений (apps/pu, «Логи» — общий для ADMIN+ и
 * свой для заведения, см. GET /api/audit-logs). Та же схема одной ручки на
 * обе аудитории, что у аналитики — venueId пуст у кросс-заведенческих
 * действий (например, правка общего справочника InstallationWork).
 */
export const auditLogChangeSchema = z.object({
  from: z.unknown(),
  to: z.unknown(),
});

export const auditLogEntrySchema = z.object({
  id: z.number(),
  actorName: z.string().nullable(),
  actorEmail: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.number(),
  venueId: z.number().nullable(),
  changes: z.record(z.string(), auditLogChangeSchema),
  createdAt: z.string(),
});

export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;

export const auditLogListResponseSchema = z.array(auditLogEntrySchema);

/**
 * Акция — альтернативный режим экрана HomePage (не КП, тогл в TopBar) для
 * одного товара со скидкой, привязана к клиенту (как Quote). Заменяет
 * прежнюю версию «Акции» (публичная страница с купоном WooCommerce, см.
 * PROGRESS.md за 2026-08-10) — старый вариант не задеплоен, удалён целиком.
 */

// Снепшот товара на момент создания акции (тот же принцип, что items/works
// в Quote) — цена в каталоге может измениться, а уже выданный клиенту
// документ должен показывать то, что было обещано.
export const promoProductSnapshotSchema = z.object({
  name: z.string(),
  imageUrl: z.string().nullable(),
  price: z.number(),
  // Опционально — как и в snapshot-товарах Quote (см. quoteItemSchema): нужно
  // только для строки характеристик на баннере (PromoDocument), а не для
  // расчётов, поэтому отсутствие не должно валить старые сохранённые акции.
  attributes: productAttributesSchema.optional(),
});

export type PromoProductSnapshot = z.infer<typeof promoProductSnapshotSchema>;

// Три готовых шаблона баннера акции — см. schema.prisma (enum
// PromoDiscountType) и apps/web/src/lib/promoTemplates.ts (визуальные
// пресеты). Не свободный конструктор: набор шаблонов фиксирован.
export const promoDiscountTypeSchema = z.enum(['PERCENT', 'BUNDLE', 'FIXED_PRICE']);

export type PromoDiscountType = z.infer<typeof promoDiscountTypeSchema>;

// client — тот же clientInputSchema, что и у Quote (имя/телефон обязательны,
// адрес/заметка опциональны). priceDiscounted считается на фронте той же
// формулой (Math.floor), что discountedProducts в Quote (см.
// Promo.priceDiscounted в schema.prisma — колонка Int) — бэк доверяет
// присланному значению, как и total в quoteCreateSchema. colorTheme — id
// одной из пресетных цветовых схем, сами темы описаны только на фронте
// (как BANNERS для КП), поэтому тут просто строка, а не отдельный тип.
const promoCreateBaseSchema = z.object({
  client: clientInputSchema,
  productId: z.number(),
  product: promoProductSnapshotSchema,
  title: z.string().min(1, 'Введите название акции').max(200),
  priceDiscounted: z.number().int().nonnegative(),
  badgeText: z.string().max(40).optional(),
  colorTheme: z.string().optional(),
  // Своя фоновая фотография баннера — url с /api/images/upload (см.
  // Promo.heroImageUrl в schema.prisma). Пусто — баннер на цветном фоне.
  heroImageUrl: z.string().optional(),
  description: z.string().max(200).optional(),
  // Просто текст на баннере, без проверки/применения где-либо в системе.
  promoCode: z.string().max(60).optional(),
});

export const promoCreateSchema = z.discriminatedUnion('discountType', [
  promoCreateBaseSchema.extend({
    discountType: z.literal('PERCENT'),
    discountPercent: z.number().int().min(1, 'Скидка должна быть больше 0').max(100),
  }),
  promoCreateBaseSchema.extend({
    discountType: z.literal('BUNDLE'),
    bundlePayCount: z.number().int().min(1, 'Укажите, сколько единиц оплачивается'),
    bundleFreeCount: z.number().int().min(1, 'Укажите, сколько единиц в подарок'),
  }),
  promoCreateBaseSchema.extend({
    discountType: z.literal('FIXED_PRICE'),
  }),
]);

export type PromoCreateInput = z.infer<typeof promoCreateSchema>;

export const promoSchema = z.object({
  id: z.number(),
  clientId: z.number(),
  createdAt: z.string(),
});

export type Promo = z.infer<typeof promoSchema>;
