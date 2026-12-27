import { useMemo, useRef, useState } from 'react';
import { clientInputSchema, type Product, type PromoCreateInput, type PromoDiscountType } from '@zenair/shared';
import { useCreatePromo } from './useCreatePromo';
import { COMPANY_INFO } from '../lib/companyInfo';
import type { PromoDocumentData } from '../lib/promoDocumentData';
import { DEFAULT_COLOR_THEME_ID, getPromoTemplate } from '../lib/promoTemplates';
import { buildPromoFilename, buildPromoPdfBlob, buildQuotePngBlob } from '../lib/quoteExport';
import { ApiError } from '../lib/api';
import type { PrintFormat } from '../components/PrintModal';

interface VenueLike {
  name?: string;
  phone?: string;
  logoUrl?: string | null;
}

interface PreparedFile {
  blob: Blob;
  filename: string;
  mimeType: string;
}

interface UsePromoOptions {
  venue: VenueLike | undefined;
  // Открытие/закрытие модалки формата печати и preparedFile/printError/
  // isPrinting остаются общим состоянием HomePage (тот же PrintModal
  // переиспользуется режимом КП) — хук наружу отдаёт только события, а не
  // владеет этим состоянием сам.
  onOpenPrint: () => void;
  onSubmitStart: () => void;
  onSubmitSuccess: (file: PreparedFile) => void;
  onSubmitError: (message: string) => void;
  onSubmitSettled: () => void;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

// Вся логика/состояние режима «Акция» — вынесено из HomePage.tsx (см.
// PROGRESS.md, редизайн «Акции» с готовыми шаблонами), которое иначе
// разрослось бы ещё больше поверх уже больших ~780 строк. Аналог того, что
// InstallationPanel/ClientPanel делают для режима КП, только тут ещё и
// состояние вынесено в хук, а не только форма — полей больше (3 шаблона).
export function usePromo({ venue, onOpenPrint, onSubmitStart, onSubmitSuccess, onSubmitError, onSubmitSettled }: UsePromoOptions) {
  const createPromo = useCreatePromo();
  const documentRef = useRef<HTMLDivElement>(null);

  const [discountType, setDiscountType] = useState<PromoDiscountType | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [title, setTitle] = useState('');
  const [discountPercent, setDiscountPercentRaw] = useState(0);
  const [bundlePayCount, setBundlePayCount] = useState(2);
  const [bundleFreeCount, setBundleFreeCount] = useState(1);
  const [fixedPrice, setFixedPrice] = useState(0);
  const [badgeText, setBadgeText] = useState('');
  const [colorTheme, setColorTheme] = useState(DEFAULT_COLOR_THEME_ID);
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');

  const setDiscountPercent = (value: number) => setDiscountPercentRaw(clampPercent(value));

  const reset = () => {
    setDiscountType(null);
    setProduct(null);
    setTitle('');
    setDiscountPercentRaw(0);
    setBundlePayCount(2);
    setBundleFreeCount(1);
    setFixedPrice(0);
    setBadgeText('');
    setColorTheme(DEFAULT_COLOR_THEME_ID);
    setHeroImageUrl('');
    setDescription('');
    setPromoCode('');
    setClientName('');
    setClientPhone('');
  };

  const template = discountType ? getPromoTemplate(discountType) : null;
  const effectiveBadgeText = badgeText.trim() || template?.defaultBadgeText || '';

  const unitPrice = product ? Math.floor(product.price) : 0;

  // Та же формула округления (Math.floor), что и у Quote/прежней версии
  // Акции. Для BUNDLE priceOriginal — цена всех N+M единиц по прайсу,
  // priceDiscounted — сколько реально платит клиент (N × цена единицы); тот
  // же смысл «зачёркнутая цена / цена со скидкой», что у остальных шаблонов.
  const { priceOriginal, priceDiscounted } = useMemo(() => {
    if (!product || !discountType) return { priceOriginal: 0, priceDiscounted: 0 };
    if (discountType === 'PERCENT') {
      return { priceOriginal: unitPrice, priceDiscounted: Math.floor(unitPrice * (1 - discountPercent / 100)) };
    }
    if (discountType === 'BUNDLE') {
      return { priceOriginal: unitPrice * (bundlePayCount + bundleFreeCount), priceDiscounted: unitPrice * bundlePayCount };
    }
    return { priceOriginal: unitPrice, priceDiscounted: fixedPrice };
  }, [product, discountType, unitPrice, discountPercent, bundlePayCount, bundleFreeCount, fixedPrice]);

  const clientValidation = clientInputSchema.safeParse({ name: clientName, phone: clientPhone });

  const canPrint =
    product !== null &&
    discountType !== null &&
    title.trim().length > 0 &&
    clientValidation.success &&
    (discountType === 'PERCENT'
      ? discountPercent > 0
      : discountType === 'BUNDLE'
        ? bundlePayCount > 0 && bundleFreeCount > 0
        : fixedPrice > 0);

  const documentData: PromoDocumentData | null = useMemo(() => {
    if (!product || !discountType) return null;
    return {
      company: {
        name: venue?.name ?? COMPANY_INFO.name,
        site: COMPANY_INFO.site,
        phone: venue?.phone ?? COMPANY_INFO.phone,
        hours: COMPANY_INFO.hours,
        logoUrl: venue?.logoUrl ?? COMPANY_INFO.logoUrl,
      },
      client: { name: clientName, phone: clientPhone },
      product: { name: product.name, imageUrl: product.imageUrl, attributes: product.attributes },
      title,
      discountType,
      discountPercent: discountType === 'PERCENT' ? discountPercent : undefined,
      bundlePayCount: discountType === 'BUNDLE' ? bundlePayCount : undefined,
      bundleFreeCount: discountType === 'BUNDLE' ? bundleFreeCount : undefined,
      badgeText: effectiveBadgeText,
      colorTheme,
      heroImageUrl: heroImageUrl || undefined,
      description: description || undefined,
      promoCode: promoCode || undefined,
      priceOriginal,
      priceDiscounted,
      date: new Date(),
    };
  }, [
    venue,
    product,
    discountType,
    clientName,
    clientPhone,
    title,
    discountPercent,
    bundlePayCount,
    bundleFreeCount,
    effectiveBadgeText,
    colorTheme,
    heroImageUrl,
    description,
    promoCode,
    priceOriginal,
    priceDiscounted,
  ]);

  const handlePrintClick = () => {
    if (!canPrint) return;
    onOpenPrint();
  };

  // Та же async-осторожность, что и в handleSelectFormat режима КП: сначала
  // сохраняем акцию на сервере (await), потом строим файл, а отправку/шаринг
  // делает отдельным шагом сам HomePage по свежему тапу «Отправить»
  // (preparedFile не знает, откуда он взялся).
  const handleSelectFormat = async (format: PrintFormat) => {
    if (!clientValidation.success || !product || !discountType || !documentData) return;

    const basePayload = {
      client: clientValidation.data,
      productId: product.id,
      product: { name: product.name, imageUrl: product.imageUrl, price: product.price, attributes: product.attributes },
      title,
      priceDiscounted,
      badgeText: effectiveBadgeText,
      colorTheme,
      heroImageUrl: heroImageUrl || undefined,
      description: description || undefined,
      promoCode: promoCode || undefined,
    };

    const payload: PromoCreateInput =
      discountType === 'PERCENT'
        ? { ...basePayload, discountType, discountPercent }
        : discountType === 'BUNDLE'
          ? { ...basePayload, discountType, bundlePayCount, bundleFreeCount }
          : { ...basePayload, discountType };

    onSubmitStart();
    try {
      await createPromo.mutateAsync(payload);

      const filename = buildPromoFilename(clientValidation.data.name, format);
      let blob: Blob;
      if (format === 'png') {
        if (!documentRef.current) throw new Error('Документ акции не найден для экспорта');
        blob = await buildQuotePngBlob(documentRef.current);
      } else {
        blob = await buildPromoPdfBlob(documentData);
      }

      onSubmitSuccess({ blob, filename, mimeType: format === 'png' ? 'image/png' : 'application/pdf' });
    } catch (err) {
      onSubmitError(err instanceof ApiError ? err.message : 'Не удалось сохранить акцию. Попробуйте ещё раз.');
    } finally {
      onSubmitSettled();
    }
  };

  return {
    documentRef,
    template,
    discountType,
    setDiscountType,
    product,
    setProduct,
    title,
    setTitle,
    discountPercent,
    setDiscountPercent,
    bundlePayCount,
    setBundlePayCount,
    bundleFreeCount,
    setBundleFreeCount,
    fixedPrice,
    setFixedPrice,
    badgeText,
    setBadgeText,
    colorTheme,
    setColorTheme,
    heroImageUrl,
    setHeroImageUrl,
    description,
    setDescription,
    promoCode,
    setPromoCode,
    clientName,
    setClientName,
    clientPhone,
    setClientPhone,
    priceOriginal,
    priceDiscounted,
    canPrint,
    documentData,
    reset,
    handlePrintClick,
    handleSelectFormat,
  };
}

export type UsePromoReturn = ReturnType<typeof usePromo>;
