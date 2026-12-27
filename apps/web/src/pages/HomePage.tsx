import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clientInputSchema, type Product, type QuoteCreateInput } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { useVenue } from '../hooks/useVenue';
import { useProducts } from '../hooks/useProducts';
import { useInstallationWorks } from '../hooks/useInstallationWorks';
import { useCreateQuote } from '../hooks/useCreateQuote';
import { usePromo } from '../hooks/usePromo';
import { TopBar, type HomeMode } from '../components/TopBar';
import { CompanyHeader } from '../components/CompanyHeader';
import { BottomBar, ResetIcon } from '../components/BottomBar';
import { TotalsBar } from '../components/TotalsBar';
import { SidePanel } from '../components/SidePanel';
import { ConfirmModal } from '../components/ConfirmModal';
import { PrintModal, type PrintFormat } from '../components/PrintModal';
import { ProductPicker } from '../components/ProductPicker';
import { ProductRow, type SelectedProduct } from '../components/ProductRow';
import { ProductPriceModal } from '../components/ProductPriceModal';
import { useUpdateProductPrice } from '../hooks/useUpdateProductPrice';
import { InstallationPanel, getWorkPrice, getWorkQty, type WorkOverride } from '../components/InstallationPanel';
import { ClientPanel } from '../components/ClientPanel';
import { QuoteDocument } from '../components/QuoteDocument';
import { DocumentPreview } from '../components/DocumentPreview';
import { PromoDocument } from '../components/PromoDocument';
import { PromoPanel } from '../components/PromoPanel';
import { ConstructorPanel } from '../components/ConstructorPanel';
import { useConstructor } from '../hooks/useConstructor';
import { decodeConditions, encodeConditions, type ProductKind } from '../lib/constructor';
import { BANNERS, VENUE_BANNER_ID, type BannerSelection } from '../lib/banners';
import { buildWorkSnapshots } from '../lib/quoteWorks';
import { COMPANY_INFO } from '../lib/companyInfo';
import type { QuoteDocumentData } from '../lib/quoteDocumentData';
import { buildQuoteFilename, buildQuotePdfBlob, buildQuotePngBlob, shareOrDownloadBlob } from '../lib/quoteExport';
import { ApiError } from '../lib/api';
import { loadQuoteDraft, saveQuoteDraft, clearQuoteDraft, isDraftEmpty, type QuoteDraft } from '../lib/quoteDraft';

type Overlay =
  | 'installation'
  | 'client'
  | 'print'
  | 'exit'
  | 'addProduct'
  | 'clientRequired'
  | 'promoProduct'
  | 'editPrice'
  | null;

const DEFAULT_DELIVERY_DAYS = 3;
const DEFAULT_WORK_DAYS = 7;
const GUARANTEE_EQUIPMENT_MONTHS = 36;
const GUARANTEE_INSTALLATION_MONTHS = 12;

export default function HomePage() {
  const { logout, manager } = useAuth();
  const { data: venue } = useVenue();
  const { data: products, isLoading: productsLoading } = useProducts();
  const { data: works, isLoading: worksLoading } = useInstallationWorks();
  const createQuote = useCreateQuote();
  const updateProductPrice = useUpdateProductPrice();
  const canEditPrice = manager?.role === 'ADMIN' || manager?.role === 'SUPER_ADMIN';
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // Ссылка вида ?area=30&f=wifi,ion (см. lib/constructor.ts) открывает уже
  // готовый подбор — читаем адрес один раз при монтировании, дальше им
  // управляет сам конструктор (эффект синхронизации ниже).
  const [initialConstructorConditions] = useState(() => decodeConditions(searchParams));
  const [initialConstructorCategory] = useState<ProductKind>(() => {
    const kind = searchParams.get('kind');
    return kind === 'heatPump' || kind === 'indoor' || kind === 'outdoor' ? kind : 'conditioner';
  });
  const [mode, setMode] = useState<HomeMode>(initialConstructorConditions ? 'constructor' : 'quote');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [items, setItems] = useState<SelectedProduct[]>([]);
  const [workOverrides, setWorkOverrides] = useState<Record<string, WorkOverride>>({});
  const [discountPercent, setDiscountPercent] = useState(0);
  const [prepaymentPercent, setPrepaymentPercent] = useState(0);
  const [deliveryDays, setDeliveryDays] = useState(DEFAULT_DELIVERY_DAYS);
  const [workDays, setWorkDays] = useState(DEFAULT_WORK_DAYS);
  const [bannerId, setBannerId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [printError, setPrintError] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [preparedFile, setPreparedFile] = useState<{ blob: Blob; filename: string; mimeType: string } | null>(null);
  const documentRef = useRef<HTMLDivElement>(null);

  // Вся логика/состояние режима «Акция» — в отдельном хуке (см.
  // hooks/usePromo.ts), preparedFile/printError/isPrinting/overlay остаются
  // общим состоянием тут — тот же PrintModal переиспользуется обоими режимами.
  const promo = usePromo({
    venue,
    onOpenPrint: () => {
      setPrintError(null);
      setPreparedFile(null);
      setOverlay('print');
    },
    onSubmitStart: () => {
      setPrintError(null);
      setIsPrinting(true);
    },
    onSubmitSuccess: setPreparedFile,
    onSubmitError: setPrintError,
    onSubmitSettled: () => setIsPrinting(false),
  });

  // Состояние вкладки «Конструктор» — тут, а не в панели: после «В КП» и
  // возврата обратно подбор не теряется (см. hooks/useConstructor.ts).
  const constructor = useConstructor(products, initialConstructorConditions ?? undefined, initialConstructorCategory);

  // Пока открыта вкладка «Конструктор», текущий подбор живёт и в адресной
  // строке (replace, не push — своя «Отменить» уже есть, дублировать её
  // историей браузера не нужно): так подбором можно поделиться ссылкой.
  useEffect(() => {
    if (mode !== 'constructor') return;
    const params = encodeConditions(constructor.conditions);
    if (constructor.category !== 'conditioner') params.set('kind', constructor.category);
    setSearchParams(params, { replace: true });
  }, [mode, constructor.conditions, constructor.category, setSearchParams]);

  // Восстановление черновика — один раз, когда есть и manager.id (чей это
  // черновик), и уже загруженный каталог (products нужен, чтобы сматчить
  // productId из черновика с актуальными Product — старый productId, которого
  // больше нет в каталоге, просто пропускается, а не роняет восстановление).
  // hasRestoredDraft — не React-состояние, а флаг «уже пробовали» (сравнение
  // важно для эффекта автосохранения ниже, см. его комментарий).
  const hasRestoredDraft = useRef(false);
  useEffect(() => {
    if (hasRestoredDraft.current || !manager?.id || !products) return;
    hasRestoredDraft.current = true;

    const draft = loadQuoteDraft(manager.id);
    if (!draft) return;

    const restoredItems: SelectedProduct[] = draft.items
      .map((di) => {
        const product = products.find((p) => p.id === di.productId);
        return product ? { product, qty: di.qty } : null;
      })
      .filter((i): i is SelectedProduct => i !== null);

    if (restoredItems.length > 0) setItems(restoredItems);
    setWorkOverrides(draft.workOverrides);
    setDiscountPercent(draft.discountPercent);
    setPrepaymentPercent(draft.prepaymentPercent);
    setDeliveryDays(draft.deliveryDays);
    setWorkDays(draft.workDays);
    setBannerId(draft.bannerId);
    setClientName(draft.clientName);
    setClientPhone(draft.clientPhone);
    setClientAddress(draft.clientAddress);
    setClientNotes(draft.clientNotes);
  }, [manager?.id, products]);

  // Автосохранение — с debounce (400мс от последнего изменения, не на
  // каждый символ), только после того, как восстановление уже
  // отработало (hasRestoredDraft.current): иначе первый рендер с пустыми
  // дефолтами тут же перезаписал бы уже сохранённый черновик пустым, ещё
  // до того, как каталог успел бы загрузиться и восстановление — сработать.
  useEffect(() => {
    if (!hasRestoredDraft.current || !manager?.id) return;
    const managerId = manager.id;
    const draft: QuoteDraft = {
      items: items.map((i) => ({ productId: i.product.id, qty: i.qty })),
      workOverrides,
      discountPercent,
      prepaymentPercent,
      deliveryDays,
      workDays,
      bannerId,
      clientName,
      clientPhone,
      clientAddress,
      clientNotes,
    };
    const timer = setTimeout(() => {
      if (isDraftEmpty(draft)) {
        clearQuoteDraft(managerId);
      } else {
        saveQuoteDraft(managerId, draft);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [
    manager?.id,
    items,
    workOverrides,
    discountPercent,
    prepaymentPercent,
    deliveryDays,
    workDays,
    bannerId,
    clientName,
    clientPhone,
    clientAddress,
    clientNotes,
  ]);

  const closeOverlay = () => {
    setOverlay(null);
    setPreparedFile(null);
  };

  // Смена режима экрана — сразу, без подтверждений (см. промт задачи) — заодно
  // закрывает любую открытую панель/модалку: «Монтаж»/«Заказчик» в других
  // режимах недоступны (см. TopBar), а открытая ранее модалка формата печати
  // относилась бы к уже неактуальному документу.
  const handleSelectMode = (next: HomeMode) => {
    setMode(next);
    closeOverlay();
    // Уходим из «Конструктора» — не оставляем в адресе его условия (иначе
    // обновление страницы в другом режиме снова открыло бы конструктор).
    if (next !== 'constructor') setSearchParams({}, { replace: true });
  };

  // "Сброс" чистит только данные заказчика (имя/телефон/адрес, скидка,
  // предоплата, сроки, баннер) — оборудование и монтаж, которые менеджер уже
  // настроил, сохраняются (см. PLAN.md, Этап 5).
  const handleReset = () => {
    setClientName('');
    setClientPhone('');
    setClientAddress('');
    setClientNotes('');
    setDiscountPercent(0);
    setPrepaymentPercent(0);
    setDeliveryDays(DEFAULT_DELIVERY_DAYS);
    setWorkDays(DEFAULT_WORK_DAYS);
    setBannerId(null);
  };

  const handleWorkQtyChange = (code: string, qty: number) => {
    setWorkOverrides((prev) => ({ ...prev, [code]: { ...prev[code], qty } }));
  };

  const handleWorkPriceChange = (code: string, price: number) => {
    setWorkOverrides((prev) => ({ ...prev, [code]: { ...prev[code], price } }));
  };

  // Формула итога — см. PLAN.md, "Дефолты монтажных работ": скидка бьёт только
  // по оборудованию, базовый монтаж считается автоматически (цена × кол-во
  // кондиционеров), выбранные работы — отдельным списком без скидки.
  const totals = useMemo(() => {
    const totalProductQty = items.reduce((sum, i) => sum + i.qty, 0);
    const productsSubtotal = items.reduce((sum, i) => sum + i.product.price * i.qty, 0);
    const discountedProducts = Math.floor(productsSubtotal * (1 - discountPercent / 100));

    const baseWork = works?.find((w) => w.isBase);
    const baseInstallTotal = baseWork ? getWorkPrice(baseWork, workOverrides) * totalProductQty : 0;
    const worksTotal = (works ?? [])
      .filter((w) => !w.isBase)
      .reduce((sum, w) => sum + getWorkPrice(w, workOverrides) * getWorkQty(w, workOverrides), 0);

    return {
      totalProductQty,
      productsSubtotal,
      discountedProducts,
      installationTotal: baseInstallTotal + worksTotal,
      total: discountedProducts + baseInstallTotal + worksTotal,
    };
  }, [items, works, workOverrides, discountPercent]);

  const handleAdd = (product: Product) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  // «В КП» из конструктора: модель попадает в КП, экран возвращается на КП —
  // менеджер сразу видит позицию и итог.
  const handleAddFromConstructor = (product: Product) => {
    handleAdd(product);
    handleSelectMode('quote');
  };

  const handleChangeQty = (productId: number, qty: number) => {
    setItems((prev) => prev.map((i) => (i.product.id === productId ? { ...i, qty } : i)));
  };

  const handleRemove = (productId: number) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const handleOpenEditPrice = (productId: number) => {
    setEditingProductId(productId);
    setOverlay('editPrice');
  };

  // items хранят копию Product (не ссылку на кэш каталога), поэтому после
  // сохранения новую цену нужно протянуть и в уже выбранные позиции — иначе
  // итог КП посчитался бы по старой.
  const handleSavePrice = async (productId: number, price: number) => {
    const updated = await updateProductPrice.mutateAsync({ productId, price });
    setItems((prev) => prev.map((i) => (i.product.id === productId ? { ...i, product: updated } : i)));
  };

  const editingItem = items.find((i) => i.product.id === editingProductId);

  const selectedBanner: BannerSelection | null =
    bannerId === VENUE_BANNER_ID && venue?.bannerUrl
      ? { kind: 'image', id: VENUE_BANNER_ID, label: 'Баннер заведения', imageUrl: venue.bannerUrl }
      : (BANNERS.find((b) => b.id === bannerId) ?? null);

  const workSnapshots = useMemo(
    () => buildWorkSnapshots(works, workOverrides, totals.totalProductQty),
    [works, workOverrides, totals.totalProductQty],
  );

  const documentData: QuoteDocumentData = useMemo(
    () => ({
      company: {
        name: venue?.name ?? COMPANY_INFO.name,
        site: COMPANY_INFO.site,
        phone: venue?.phone ?? COMPANY_INFO.phone,
        hours: COMPANY_INFO.hours,
        logoUrl: venue?.logoUrl ?? COMPANY_INFO.logoUrl,
      },
      client: { name: clientName, phone: clientPhone, address: clientAddress || undefined },
      items: items.map((i) => ({
        name: i.product.name,
        price: i.product.price,
        qty: i.qty,
        imageUrl: i.product.imageUrl,
        attributes: i.product.attributes,
      })),
      works: workSnapshots,
      discountPercent,
      prepaymentPercent,
      equipmentSubtotal: totals.productsSubtotal,
      discountedProducts: totals.discountedProducts,
      installationTotal: totals.installationTotal,
      total: totals.total,
      guaranteeEquipmentMonths: GUARANTEE_EQUIPMENT_MONTHS,
      guaranteeInstallationMonths: GUARANTEE_INSTALLATION_MONTHS,
      deliveryDays,
      workDays,
      banner: selectedBanner,
      date: new Date(),
    }),
    [venue, clientName, clientPhone, clientAddress, items, workSnapshots, discountPercent, prepaymentPercent, totals, deliveryDays, workDays, selectedBanner],
  );

  const clientValidation = clientInputSchema.safeParse({
    name: clientName,
    phone: clientPhone,
    address: clientAddress,
    notes: clientNotes,
  });

  const handlePrintClick = () => {
    setPrintError(null);
    setPreparedFile(null);
    setOverlay(clientValidation.success ? 'print' : 'clientRequired');
  };

  // Вызывается прямо из onClick кнопки «Отправить» — это свежий, только что
  // случившийся пользовательский жест, поэтому navigator.share() внутри
  // shareOrDownloadBlob не потеряет user activation (см. handleSelectFormat
  // ниже — там объяснено, почему это не делается сразу после сохранения КП).
  const handleConfirmShare = () => {
    if (!preparedFile) return;
    shareOrDownloadBlob(preparedFile.blob, preparedFile.filename, preparedFile.mimeType).catch((error) => {
      console.error('Не удалось отправить файл КП', error);
    });
    closeOverlay();
  };

  const handleSelectFormat = async (format: PrintFormat) => {
    if (!clientValidation.success || !works) return;

    const payload: QuoteCreateInput = {
      client: clientValidation.data,
      // imageUrl/attributes — снепшот на момент печати (см. quoteItemSchema
      // в packages/shared), без них история КП не смогла бы переcкачать
      // документ с фото и характеристиками, только с названием и ценой.
      items: items.map((i) => ({
        productId: i.product.id,
        name: i.product.name,
        price: i.product.price,
        qty: i.qty,
        imageUrl: i.product.imageUrl,
        attributes: i.product.attributes,
      })),
      works: workSnapshots,
      discount: discountPercent,
      prepayment: prepaymentPercent,
      guarantee: GUARANTEE_EQUIPMENT_MONTHS,
      delivery: deliveryDays,
      dayWorks: workDays,
      total: totals.total,
    };

    setPrintError(null);
    setIsPrinting(true);
    try {
      // mutateAsync и await — раньше был fire-and-forget mutate() без
      // обработки ошибки: при сбое сохранения КП всё равно скачивался
      // PNG/PDF и модалка закрывалась, будто всё прошло успешно, а записи
      // в базе не было вовсе. Теперь при ошибке (в т.ч. на самом экспорте
      // ниже) модалка остаётся открытой с сообщением — можно повторить.
      // Повтор после успешного сохранения, но упавшего экспорта, создаст
      // вторую запись Quote (дедупликации нет, см. Customer в schema.prisma) —
      // при данной частоте такого сбоя признано приемлемым компромиссом.
      await createQuote.mutateAsync(payload);
      // КП уже сохранено на сервере — черновику в localStorage больше
      // незачем существовать, дальнейшие правки (если менеджер продолжит
      // работу) относятся уже к новому, не начатому КП.
      if (manager?.id) clearQuoteDraft(manager.id);

      const filename = buildQuoteFilename(clientValidation.data.name, format);
      // Строим файл сейчас (нужен ещё смонтированный офскрин-узел QuoteDocument
      // для PNG, см. JSX ниже), но НЕ отправляем/скачиваем его тут же: между
      // исходным тапом по PNG/PDF и этим местом уже прошло сохранение КП по
      // сети — на Android это может съесть user activation, и navigator.share()
      // внутри тихо провалится в обычное скачивание вместо шер-шита с
      // Telegram/Viber. Поэтому реальная отправка — отдельным шагом по свежему
      // тапу на кнопку «Отправить» (см. handleConfirmShare).
      let blob: Blob;
      if (format === 'png') {
        if (!documentRef.current) throw new Error('Документ КП не найден для экспорта');
        blob = await buildQuotePngBlob(documentRef.current);
      } else {
        blob = await buildQuotePdfBlob(documentData);
      }

      setPreparedFile({ blob, filename, mimeType: format === 'png' ? 'image/png' : 'application/pdf' });
    } catch (err) {
      setPrintError(err instanceof ApiError ? err.message : 'Не удалось сохранить КП. Попробуйте ещё раз.');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <TopBar
        onOpenInstallation={() => setOverlay('installation')}
        onOpenClient={() => setOverlay('client')}
        mode={mode}
        onSelectMode={handleSelectMode}
        installationOpen={overlay === 'installation'}
        clientOpen={overlay === 'client'}
      />
      <CompanyHeader />

      <main className="flex flex-1 flex-col items-center gap-4 p-4">
        {mode === 'promo' ? (
          <PromoPanel
            promo={promo}
            products={products}
            productsLoading={productsLoading}
            onPickProduct={() => setOverlay('promoProduct')}
          />
        ) : mode === 'constructor' ? (
          <ConstructorPanel constructor={constructor} isLoading={productsLoading} onAddToQuote={handleAddFromConstructor} />
        ) : (
          <>
            {selectedBanner &&
              (selectedBanner.kind === 'image' ? (
                <img
                  src={selectedBanner.imageUrl}
                  alt="Баннер заведения"
                  className="w-full max-w-md rounded-lg"
                />
              ) : (
                <div
                  className={`flex h-14 w-full max-w-md items-center justify-center rounded-lg px-3 text-center text-sm font-medium text-white ${selectedBanner.className}`}
                >
                  {selectedBanner.headline}
                </div>
              ))}

            {items.length === 0 ? (
              <div className="flex h-64 w-full max-w-md items-center justify-center rounded-lg border-2 border-dashed border-gray-300 text-sm text-gray-500">
                Кондиционеры пока не выбраны
              </div>
            ) : (
              <ul className="w-full max-w-md space-y-2">
                {items.map((item) => (
                  <ProductRow
                    key={item.product.id}
                    item={item}
                    onChangeQty={(qty) => handleChangeQty(item.product.id, qty)}
                    onRemove={() => handleRemove(item.product.id)}
                    onEditPrice={canEditPrice ? () => handleOpenEditPrice(item.product.id) : undefined}
                  />
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={productsLoading || !products?.length}
              onClick={() => setOverlay('addProduct')}
              className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-50"
            >
              Добавить кондиционер
            </button>

            {items.length > 0 && (
              <div className="w-full max-w-md space-y-2 text-xs text-gray-500">
                <p>Гарантия на оборудование {GUARANTEE_EQUIPMENT_MONTHS} мес., на монтаж {GUARANTEE_INSTALLATION_MONTHS} мес.</p>
                <p>Срок поставки — {deliveryDays} раб. дн., срок работ — {workDays} дн.</p>
                <p>Доставка бесплатно со склада.</p>
              </div>
            )}
          </>
        )}
      </main>

      {/* Нижняя зона закреплена: на длинном КП и итог, и кнопка «Печать»
          раньше уезжали за нижний край вместе со страницей. */}
      <div className="sticky bottom-0 z-20 bg-white">
        {mode === 'quote' && items.length > 0 && (
          <TotalsBar
            discountPercent={discountPercent}
            discountedProducts={totals.discountedProducts}
            installationTotal={totals.installationTotal}
            prepaymentPercent={prepaymentPercent}
            total={totals.total}
          />
        )}

        <BottomBar
          // В режиме КП «Сброс» переехал в шапку панели «Заказчик» (см. ниже,
          // headerExtra) — тут остаётся только для «Акции», у которой панели
          // «Заказчик» нет.
          onReset={mode === 'promo' ? promo.reset : mode === 'constructor' ? constructor.reset : undefined}
          onPrint={mode === 'promo' ? promo.handlePrintClick : mode === 'quote' ? handlePrintClick : undefined}
          onExit={() => setOverlay('exit')}
        />
      </div>

      {/* Обе панели теперь всегда смонтированы (см. SidePanel.tsx — открытие/
          закрытие чисто на CSS, без условного размонтажа), поэтому здесь
          явно гасим их в режиме «Акция» — иначе поля ClientPanel (например
          «Имя заказчика») рендерились бы параллельно с одноимёнными полями
          промо-формы и ломали поиск по лейблу что в тестах, что для
          скринридера. Раньше эта защита была неявной: overlay не мог стать
          'installation'/'client' в «Акции» (кнопки-триггеры скрыты), а
          закрытая панель просто не рендерилась вовсе. */}
      {mode === 'quote' && (
        <>
          <SidePanel side="left" title="Монтаж" open={overlay === 'installation'} onClose={closeOverlay}>
            <InstallationPanel
              works={works}
              isLoading={worksLoading}
              workOverrides={workOverrides}
              onChangeQty={handleWorkQtyChange}
              onChangePrice={handleWorkPriceChange}
              totalProductQty={totals.totalProductQty}
            />
          </SidePanel>

          <SidePanel
            side="right"
            title="Заказчик"
            open={overlay === 'client'}
            onClose={closeOverlay}
            headerExtra={
              <button
                type="button"
                onClick={handleReset}
                aria-label="Сброс"
                title="Сброс"
                className="shrink-0 text-gray-500 hover:text-gray-700"
              >
                <ResetIcon />
              </button>
            }
          >
            <ClientPanel
              clientName={clientName}
              onChangeClientName={setClientName}
              clientPhone={clientPhone}
              onChangeClientPhone={setClientPhone}
              clientAddress={clientAddress}
              onChangeClientAddress={setClientAddress}
              clientNotes={clientNotes}
              onChangeClientNotes={setClientNotes}
              discountPercent={discountPercent}
              onChangeDiscount={setDiscountPercent}
              prepaymentPercent={prepaymentPercent}
              onChangePrepayment={setPrepaymentPercent}
              deliveryDays={deliveryDays}
              onChangeDeliveryDays={setDeliveryDays}
              workDays={workDays}
              onChangeWorkDays={setWorkDays}
              bannerId={bannerId}
              onChangeBanner={setBannerId}
              venueBannerUrl={venue?.bannerUrl}
            />
          </SidePanel>
        </>
      )}

      {overlay === 'print' && (
        <PrintModal
          onSelect={mode === 'promo' ? promo.handleSelectFormat : handleSelectFormat}
          onClose={closeOverlay}
          onConfirmShare={handleConfirmShare}
          ready={preparedFile !== null}
          error={printError}
          disabled={isPrinting}
          preview={
            mode === 'promo' ? (
              promo.documentData && (
                <DocumentPreview>
                  <PromoDocument ref={promo.documentRef} data={promo.documentData} />
                </DocumentPreview>
              )
            ) : (
              <DocumentPreview>
                <QuoteDocument ref={documentRef} data={documentData} />
              </DocumentPreview>
            )
          }
        />
      )}

      {overlay === 'clientRequired' && (
        <ConfirmModal
          title="Заполните данные заказчика"
          message="Перед печатью укажите имя и телефон заказчика в панели «Заказчик»."
          confirmLabel="Заполнить"
          onConfirm={() => setOverlay('client')}
          onCancel={closeOverlay}
        />
      )}

      {overlay === 'addProduct' && products && (
        <ProductPicker
          products={products}
          onAdd={handleAdd}
          onClose={closeOverlay}
          multiple
          onOpenConstructor={() => handleSelectMode('constructor')}
        />
      )}

      {overlay === 'promoProduct' && products && (
        <ProductPicker products={products} onAdd={promo.setProduct} onClose={closeOverlay} />
      )}

      {overlay === 'editPrice' && canEditPrice && editingItem && (
        <ProductPriceModal
          product={editingItem.product}
          onSave={(price) => handleSavePrice(editingItem.product.id, price)}
          onClose={closeOverlay}
        />
      )}

      {overlay === 'exit' && (
        <ConfirmModal
          title="Выйти из аккаунта?"
          message={
            mode === 'promo'
              ? 'Незаполненная акция не сохраняется черновиком — данные будут потеряны.'
              : mode === 'constructor'
                ? 'Условия подбора не сохраняются. Несохранённое КП останется черновиком в этом браузере.'
                : 'Несохранённое КП останется черновиком в этом браузере и будет ждать вас после следующего входа.'
          }
          confirmLabel="Выйти"
          onConfirm={() => void logout()}
          onCancel={closeOverlay}
        />
      )}

    </div>
  );
}
